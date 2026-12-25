import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import sodiumLib from 'libsodium-wrappers-sumo';
import { VaultCrypto, isPostQuantumWrap, type AccountKeyBundle, type AccountKeys, type Layer, type RecipientKeys, type Sodium } from '@familyvault/crypto';
import { AppModule } from '../src/app.module.js';
import type { AppConfig } from '../src/config.js';
import { LogNotifier } from '../src/domain/notifier.js';
import { MemoryBlobStorage, PostgresBlobStorage } from '../src/store/blob-storage.js';
import { MemoryStore } from '../src/store/memory.store.js';
import { PostgresStore } from '../src/store/postgres.store.js';
import type { Store } from '../src/store/store.js';

// Runs against PostgreSQL when TEST_DATABASE_URL is set (CI), otherwise the in-memory adapter.
const DB_URL = process.env.TEST_DATABASE_URL;

const FAST = { opsLimit: 1, memLimit: 8 * 1024 * 1024 };
const config: AppConfig = {
  port: 0,
  databaseUrl: null,
  storageDir: '/tmp/unused',
  auth: {
    mode: 'dev',
    secret: 'x'.repeat(32),
    issuer: 'test',
    audience: 'test-api',
    testAccessCode: 'family-test-2026',
    adminAccessCode: 'staff-only-code-0123456789',
  },
  blobStore: 'disk',
  emergency: { waitHours: 168, waitHoursDeath: 72 },
  checkIn: { minHours: 24, sweepSeconds: 0 },
  inviteTtlHours: 168,
  activityRetentionDays: 90,
  maxFileBytes: 1024 * 1024,
  verifierPublicKey: null, // set in beforeAll
  s3: null,
};
// Subjects get a per-run suffix so a reused test database never collides.
const RUN = randomUUID().slice(0, 6);
let team: { publicKey: string; privateKey: string };

let app: INestApplication;
let vc: VaultCrypto;
let now = new Date('2026-12-12T00:00:00Z');
const notifier = new LogNotifier();
let store: Store;

async function token(subject: string, admin = false): Promise<string> {
  const res = await request(app.getHttpServer())
    .post('/dev/token')
    .send({ subject: `${subject}-${RUN}`, admin, accessCode: 'family-test-2026', adminCode: admin ? 'staff-only-code-0123456789' : undefined })
    .expect(200);
  return res.body.accessToken;
}
const api = (t: string) => ({
  get: (url: string) => request(app.getHttpServer()).get(url).set('Authorization', `Bearer ${t}`),
  post: (url: string) => request(app.getHttpServer()).post(url).set('Authorization', `Bearer ${t}`),
  put: (url: string) => request(app.getHttpServer()).put(url).set('Authorization', `Bearer ${t}`),
  del: (url: string) => request(app.getHttpServer()).delete(url).set('Authorization', `Bearer ${t}`),
});

beforeAll(async () => {
  await sodiumLib.ready;
  vc = new VaultCrypto(sodiumLib as unknown as Sodium);
  team = vc.createServiceKeyPair();
  config.verifierPublicKey = team.publicKey;
  store = DB_URL ? await PostgresStore.connect(DB_URL) : new MemoryStore();
  const mod = await Test.createTestingModule({
    imports: [
      AppModule.create({
        config,
        store,
        blobs: store instanceof PostgresStore ? new PostgresBlobStorage(store.poolForAdapters!) : new MemoryBlobStorage(),
        notifier,
        clock: () => now,
      }),
    ],
  }).compile();
  app = mod.createNestApplication({ logger: false });
  await app.init();
});
afterAll(async () => {
  await app?.close();
  if (store instanceof PostgresStore) await store.close();
});

describe('auth and contract validation', () => {
  it('test sign-in needs the access code, and staff tokens need the admin code', async () => {
    const post = (body: object) => request(app.getHttpServer()).post('/dev/token').send(body);
    await post({ subject: 'x-user' }).expect(403);
    await post({ subject: 'x-user', accessCode: 'wrong-code-here' }).expect(403);
    await post({ subject: 'x-user', accessCode: 'family-test-2026', admin: true }).expect(403);
    await post({ subject: 'x-user', accessCode: 'family-test-2026', admin: true, adminCode: 'nope' }).expect(403);
    await post({ subject: 'x-user', accessCode: '  family-test-2026 ' }).expect(200);
    await post({ subject: 'xy', accessCode: 'family-test-2026' }).expect(400);
  });

  it('health check is public', async () => {
    await request(app.getHttpServer()).get('/health').expect(200, { status: 'ok', storage: 'disk' });
  });

  it('rejects missing and forged tokens', async () => {
    await request(app.getHttpServer()).get('/v1/me').expect(401);
    await request(app.getHttpServer()).get('/v1/me').set('Authorization', 'Bearer abc.def.ghi').expect(401);
  });

  it('enforces scopes', async () => {
    const t = await token('someone');
    await api(t).get('/v1/admin/emergency-requests').expect(403);
  });

  it('rejects bodies that do not match the OpenAPI contract', async () => {
    const t = await token('validator');
    const res = await api(t).put('/v1/me/keys').send({ version: 1, publicKey: 'not base64!' }).expect(400);
    expect(res.body.message).toMatch(/Invalid request/);
  });
});

describe(`Keeper to Successor emergency flow (${DB_URL ? 'postgres' : 'memory'})`, () => {
  let keeperT: string, nomineeT: string, adminT: string;
  let keeper: AccountKeys, nominee: AccountKeys;
  const layerKeys = new Map<Layer, Uint8Array>();
  let vaultId: string;
  let nomineeId: string;
  const item1 = randomUUID();
  const item3 = randomUUID();

  it('Keeper registers keys and creates a vault holding only ciphertext', async () => {
    keeperT = await token('keeper');
    keeper = vc.createAccountKeys('keeper family passphrase', FAST);
    await api(keeperT).put('/v1/me/keys').send(keeper.bundle).expect(204);

    for (const l of [1, 2, 3] as Layer[]) layerKeys.set(l, vc.generateLayerKey());
    const tempId = randomUUID();
    const res = await api(keeperT)
      .post('/v1/vaults')
      .send({
        encryptedName: vc.encryptItem({ name: 'Shankar family' }, layerKeys.get(1)!, { vaultId: 'name', itemId: tempId, layer: 1 }),
        ownerGrants: [1, 2, 3].map((l) => ({
          layer: l,
          wrappedKey: vc.wrapKeyForRecipient(layerKeys.get(l as Layer)!, vc.recipientKeys(keeper.bundle)),
        })),
      })
      .expect(201);
    vaultId = res.body.id;
    expect(res.body.role).toBe('owner');

    const put = (id: string, layer: Layer, content: object) =>
      api(keeperT)
        .put(`/v1/vaults/${vaultId}/items/${id}`)
        .send({ layer, item: vc.encryptItem(content, layerKeys.get(layer)!, { vaultId, itemId: id, layer }) })
        .expect(200);
    await put(item1, 1, { category: 'insurance', title: 'NRMA Home', note: 'Call NRMA first' });
    await put(item3, 3, { category: 'banking', title: 'CommBank transfer', steps: ['Send death certificate'] });

    const items = await api(keeperT).get(`/v1/vaults/${vaultId}/items`).expect(200);
    expect(items.body).toHaveLength(2);
    expect(JSON.stringify(items.body)).not.toMatch(/NRMA|insurance|CommBank/);
  });

  it('nominee accepts an invite while the Keeper is well; Keeper device shares layer 1 and 2 keys', async () => {
    const label = vc.encryptItem({ name: 'Priya' }, layerKeys.get(1)!, { vaultId, itemId: 'label', layer: 1 });
    const inv = await api(keeperT).post(`/v1/vaults/${vaultId}/nominees`).send({ layers: [1, 2], encryptedLabel: label }).expect(201);
    nomineeId = inv.body.nominee.id;
    expect(inv.body.nominee.status).toBe('invited');

    nomineeT = await token('nominee');
    await api(nomineeT).post(`/v1/invites/${inv.body.inviteCode}/accept`).expect(412); // keys first
    nominee = vc.createAccountKeys('nominee family passphrase', FAST);
    await api(nomineeT).put('/v1/me/keys').send(nominee.bundle).expect(204);
    const acc = await api(nomineeT).post(`/v1/invites/${inv.body.inviteCode}/accept`).expect(200);
    expect(acc.body).toMatchObject({ status: 'accepted', accessReleased: false });
    await api(nomineeT).post(`/v1/invites/${inv.body.inviteCode}/accept`).expect(409);

    const list = await api(keeperT).get(`/v1/vaults/${vaultId}/nominees`).expect(200);
    const pk: RecipientKeys = { publicKey: list.body[0].publicKey, pqPublicKey: list.body[0].pqPublicKey };
    expect(pk).toEqual(vc.recipientKeys(nominee.bundle));
    expect(list.body[0].needsKeyRefresh).toBe(false);

    // Sending layer 3 to a nominee only allowed 1 and 2 is refused.
    const wrap = (l: Layer) => ({ layer: l, wrappedKey: vc.wrapKeyForRecipient(layerKeys.get(l)!, pk) });
    await api(keeperT).put(`/v1/vaults/${vaultId}/nominees/${nomineeId}/grants`).send({ grants: [wrap(1), wrap(3)] }).expect(409);
    const ready = await api(keeperT)
      .put(`/v1/vaults/${vaultId}/nominees/${nomineeId}/grants`)
      .send({ grants: [wrap(1), wrap(2)] })
      .expect(200);
    expect(ready.body.status).toBe('ready');
  });

  it('before an emergency, the nominee sees Layer 1 (what and where) only', async () => {
    const grants = (await api(nomineeT).get(`/v1/vaults/${vaultId}/key-grants`).expect(200)).body;
    expect(grants.map((g: any) => g.layer)).toEqual([1]);
    const items = (await api(nomineeT).get(`/v1/vaults/${vaultId}/items`).expect(200)).body;
    expect(items.map((i: any) => i.id)).toEqual([item1]);
    const layer1 = vc.unwrapKeyFromSender(grants[0].wrappedKey, nominee);
    expect(vc.decryptItem<any>(items[0].item, layer1, { vaultId, itemId: item1, layer: 1 }).title).toBe('NRMA Home');
    await api(nomineeT).put(`/v1/vaults/${vaultId}/items/${randomUUID()}`).send({
      layer: 1,
      item: vc.encryptItem({}, layerKeys.get(1)!, { vaultId, itemId: 'x', layer: 1 }),
    }).expect(403);
  });

  it('a "shared now" file is readable only while a record the nominee can open uses it', async () => {
    const fileId = randomUUID();
    const itemId = randomUUID();
    const later = randomUUID();
    const file = vc.encryptFile(new Uint8Array([1, 2, 3]), layerKeys.get(1)!, { vaultId, itemId, layer: 1, fileId });
    await api(keeperT).post(`/v1/vaults/${vaultId}/files`).send({ id: fileId, layer: 1, file }).expect(201);
    const url = `/v1/vaults/${vaultId}/files/${fileId}`;
    await api(nomineeT).get(url).expect(404); // not attached to anything yet
    const body = (id: string, layer: Layer) => ({ layer, item: vc.encryptItem({ title: 'Bank' }, layerKeys.get(layer)!, { vaultId, itemId: id, layer }) });
    await api(keeperT).put(`/v1/vaults/${vaultId}/items/${itemId}`).send({ ...body(itemId, 1), fileIds: [fileId] }).expect(200);
    await api(nomineeT).get(url).expect(200);
    await api(nomineeT).get(`${url}/download-link`).expect(200);
    // The Keeper moves the record to "after an emergency": a new record in layer 2, and the old one goes.
    await api(keeperT).put(`/v1/vaults/${vaultId}/items/${later}`).send(body(later, 2)).expect(200);
    await api(keeperT).del(`/v1/vaults/${vaultId}/items/${itemId}`).expect(204);
    await api(nomineeT).get(url).expect(404);
    await api(nomineeT).get(`${url}/download-link`).expect(404);
    await api(keeperT).get(url).expect(200);
    expect((await api(nomineeT).get(`/v1/vaults/${vaultId}/items`).expect(200)).body.map((i: any) => i.id)).not.toContain(later);
    await api(keeperT).del(`/v1/vaults/${vaultId}/items/${later}`).expect(204);
  });

  it('the Keeper changes what a nominee may open, with the keys in the same call', async () => {
    const url = `/v1/vaults/${vaultId}/nominees/${nomineeId}/access`;
    const wrap = (l: Layer) => ({ layer: l, wrappedKey: vc.wrapKeyForRecipient(layerKeys.get(l)!, vc.recipientKeys(nominee.bundle)) });
    await api(nomineeT).put(url).send({ layers: [1, 2, 3], grants: [wrap(1), wrap(2), wrap(3)] }).expect(403);
    await api(keeperT).put(url).send({ layers: [1, 2, 3], grants: [wrap(1), wrap(2)] }).expect(409);
    await api(keeperT).put(url).send({ layers: [], grants: [] }).expect(400);
    const more = await api(keeperT).put(url).send({ layers: [1, 2, 3], grants: [wrap(1), wrap(2), wrap(3)] }).expect(200);
    expect(more.body).toMatchObject({ status: 'ready', layers: [1, 2, 3] });
    // Still only the shared layer before an emergency.
    expect((await api(nomineeT).get(`/v1/vaults/${vaultId}/key-grants`).expect(200)).body.map((g: any) => g.layer)).toEqual([1]);
    const less = await api(keeperT).put(url).send({ layers: [1, 2], grants: [wrap(1), wrap(2)] }).expect(200);
    expect(less.body.layers).toEqual([1, 2]);

    // Before the invite is used there is nobody to wrap keys for.
    const label = vc.encryptItem({ name: 'Rav' }, layerKeys.get(1)!, { vaultId, itemId: 'label', layer: 1 });
    const inv = (await api(keeperT).post(`/v1/vaults/${vaultId}/nominees`).send({ layers: [1, 2], encryptedLabel: label }).expect(201)).body.nominee;
    const other = `/v1/vaults/${vaultId}/nominees/${inv.id}`;
    await api(keeperT).put(`${other}/access`).send({ layers: [1], grants: [wrap(1)] }).expect(409);
    const waiting = await api(keeperT).put(`${other}/access`).send({ layers: [1, 2, 3], grants: [] }).expect(200);
    expect(waiting.body).toMatchObject({ status: 'invited', layers: [1, 2, 3] });
    await api(keeperT).del(other).expect(204);
  });

  it('the Keeper can cancel a request during the waiting period', async () => {
    const r = await api(nomineeT).post(`/v1/vaults/${vaultId}/emergency-requests`).send({ reason: 'hospital' }).expect(201);
    expect(notifier.sent.at(-1)).toMatchObject({ type: 'emergencyRequested', requestId: r.body.id });
    await api(nomineeT).post(`/v1/emergency-requests/${r.body.id}/cancel`).expect(403);
    const c = await api(keeperT).post(`/v1/emergency-requests/${r.body.id}/cancel`).expect(200);
    expect(c.body.status).toBe('cancelled');
  });

  it('releases only after proof is verified AND the waiting period ends', async () => {
    adminT = await token('staff', true);
    // Proof goes to the verification team only, encrypted on the phone.
    const proofId = randomUUID();
    const proofBytes = sodiumLib.randombytes_buf(500);
    const verifier = (await api(nomineeT).get('/v1/verifier-key').expect(200)).body.publicKey;
    expect(verifier).toBe(team.publicKey);
    await api(nomineeT)
      .post(`/v1/vaults/${vaultId}/proofs`)
      .send({ id: proofId, ...vc.encryptProof(proofBytes, verifier, proofId) })
      .expect(201);
    await api(keeperT)
      .post(`/v1/vaults/${vaultId}/proofs`)
      .send({ id: randomUUID(), ...vc.encryptProof(proofBytes, verifier, 'x') })
      .expect(403);
    await api(nomineeT).post(`/v1/vaults/${vaultId}/emergency-requests`).send({ reason: 'death', proofFileId: randomUUID() }).expect(400);
    const r = await api(nomineeT)
      .post(`/v1/vaults/${vaultId}/emergency-requests`)
      .send({ reason: 'death', proofFileId: proofId })
      .expect(201);
    await api(nomineeT).get(`/v1/admin/emergency-requests/${r.body.id}/proof`).expect(403);
    const proof = (await api(adminT).get(`/v1/admin/emergency-requests/${r.body.id}/proof`).expect(200)).body;
    expect(
      vc.decryptProof(proof, team, proofId),
    ).toEqual(proofBytes);
    expect(new Date(r.body.waitUntil).getTime() - now.getTime()).toBe(72 * 3_600_000);
    await api(nomineeT).post(`/v1/vaults/${vaultId}/emergency-requests`).send({ reason: 'death' }).expect(409);

    const pending = await api(adminT).get('/v1/admin/emergency-requests').expect(200);
    expect(pending.body.map((x: any) => x.id)).toContain(r.body.id);
    await api(adminT).post(`/v1/admin/emergency-requests/${r.body.id}/decision`).send({ decision: 'verified' }).expect(200);

    // Verified, but still inside the waiting period: still Layer 1 only.
    expect((await api(nomineeT).get(`/v1/vaults/${vaultId}/key-grants`).expect(200)).body.map((g: any) => g.layer)).toEqual([1]);

    now = new Date(now.getTime() + 73 * 3_600_000);
    const grants = (await api(nomineeT).get(`/v1/vaults/${vaultId}/key-grants`).expect(200)).body;
    expect(grants.map((g: any) => g.layer)).toEqual([1, 2]);

    const items = (await api(nomineeT).get(`/v1/vaults/${vaultId}/items`).expect(200)).body;
    expect(items.map((i: any) => i.id)).toEqual([item1]); // layer 3 stays hidden

    const layer1 = vc.unwrapKeyFromSender(grants[0].wrappedKey, nominee);
    const plain = vc.decryptItem<any>(items[0].item, layer1, { vaultId, itemId: item1, layer: 1 });
    expect(plain.title).toBe('NRMA Home');

    const me = (await api(nomineeT).get('/v1/me').expect(200)).body;
    expect(me.nominations[0]).toMatchObject({ vaultId, accessReleased: true });

    // A released request can no longer be cancelled.
    await api(keeperT).post(`/v1/emergency-requests/${r.body.id}/cancel`).expect(409);
  });

  it('strangers cannot see the vault exists', async () => {
    const t = await token('stranger');
    await api(t).get(`/v1/vaults/${vaultId}`).expect(404);
    await api(t).get(`/v1/vaults/${vaultId}/items`).expect(404);
  });

  it('removing a nominee deletes their key grants', async () => {
    await api(keeperT).del(`/v1/vaults/${vaultId}/nominees/${nomineeId}`).expect(204);
    await api(nomineeT).get(`/v1/vaults/${vaultId}/key-grants`).expect(404);
  });

  it('stores and returns encrypted files', async () => {
    const fileId = randomUUID();
    const bytes = sodiumLib.randombytes_buf(2000);
    const ctx = { vaultId, itemId: item1, layer: 1 as Layer, fileId };
    await api(keeperT)
      .post(`/v1/vaults/${vaultId}/files`)
      .send({ id: fileId, layer: 1, file: vc.encryptFile(bytes, layerKeys.get(1)!, ctx) })
      .expect(201);
    const got = await api(keeperT).get(`/v1/vaults/${vaultId}/files/${fileId}`).expect(200);
    expect(vc.decryptFile(got.body.file, layerKeys.get(1)!, ctx)).toEqual(bytes);
  });
});

describe(`Two-way sharing and outside-family links (${DB_URL ? 'postgres' : 'memory'})`, () => {
  let keeperT: string, nomineeT: string, strangerT: string;
  let keeper: AccountKeys, nominee: AccountKeys, stranger: AccountKeys;
  let keeperVault: string, nomineeVault: string;
  const kKeys = new Map<Layer, Uint8Array>();
  const nKeys = new Map<Layer, Uint8Array>();
  const itemId = randomUUID();
  const fileId = randomUUID();
  const fileBytes = new Uint8Array([1, 2, 3, 4, 5]);

  async function setUp(name: string, keys: Map<Layer, Uint8Array>) {
    const t = await token(name);
    const acc = vc.createAccountKeys(`${name} long passphrase`, FAST);
    await api(t).put('/v1/me/keys').send(acc.bundle).expect(204);
    for (const l of [1, 2, 3] as Layer[]) keys.set(l, vc.generateLayerKey());
    const v = await api(t)
      .post('/v1/vaults')
      .send({
        encryptedName: vc.encryptItem({ name }, keys.get(1)!, { vaultId: 'vault', itemId: 'vault-name', layer: 1 }),
        ownerGrants: [1, 2, 3].map((l) => ({ layer: l, wrappedKey: vc.wrapKeyForRecipient(keys.get(l as Layer)!, vc.recipientKeys(acc.bundle)) })),
      })
      .expect(201);
    return { t, acc, vaultId: v.body.id as string };
  }

  it('sets up a Keeper and a nominee, each with their own vault', async () => {
    ({ t: keeperT, acc: keeper, vaultId: keeperVault } = await setUp('share-keeper', kKeys));
    ({ t: nomineeT, acc: nominee, vaultId: nomineeVault } = await setUp('share-nominee', nKeys));
    ({ t: strangerT, acc: stranger } = await setUp('share-stranger', new Map()));
    const label = vc.encryptItem({ name: 'Priya' }, kKeys.get(1)!, { vaultId: keeperVault, itemId: 'label', layer: 1 });
    const inv = await api(keeperT).post(`/v1/vaults/${keeperVault}/nominees`).send({ layers: [1], encryptedLabel: label }).expect(201);
    await api(nomineeT).post(`/v1/invites/${inv.body.inviteCode}/accept`).expect(200);

    const kc = (await api(keeperT).get('/v1/contacts').expect(200)).body;
    expect(kc).toEqual([expect.objectContaining({ userId: expect.any(String), relation: 'my-nominee', publicKey: nominee.bundle.publicKey })]);
    const nc = (await api(nomineeT).get('/v1/contacts').expect(200)).body;
    expect(nc).toEqual([expect.objectContaining({ relation: 'my-keeper', publicKey: keeper.bundle.publicKey })]);
  });

  it('the nominee shares a Layer 2 record and its file with the Keeper, and only that record', async () => {
    const ctx = { vaultId: nomineeVault, itemId, layer: 2 as Layer };
    const fctx = { ...ctx, fileId };
    const file = vc.encryptFile(fileBytes, nKeys.get(2)!, fctx);
    await api(nomineeT).post(`/v1/vaults/${nomineeVault}/files`).send({ id: fileId, layer: 2, file }).expect(201);
    const item = vc.encryptItem({ title: 'My super login' }, nKeys.get(2)!, ctx);
    await api(nomineeT).put(`/v1/vaults/${nomineeVault}/items/${itemId}`).send({ layer: 2, item, fileIds: [fileId] }).expect(200);
    await api(nomineeT).put(`/v1/vaults/${nomineeVault}/items/${randomUUID()}`).send({
      layer: 2,
      item: vc.encryptItem({ title: 'not shared' }, nKeys.get(2)!, { ...ctx, itemId: 'other' }),
    }).expect(200);

    const keeperUserId = (await api(keeperT).get('/v1/me').expect(200)).body.userId;
    const strangerUserId = (await api(strangerT).get('/v1/me').expect(200)).body.userId;
    const grant = (userId: string, pk: RecipientKeys) => ({
      recipientUserId: userId,
      wrappedItemKey: vc.wrapKeyForRecipient(vc.openItemKey(item, nKeys.get(2)!, ctx), pk),
      fileKeys: [{ fileId, wrappedKey: vc.wrapKeyForRecipient(vc.openFileKey(file, nKeys.get(2)!, fctx), pk) }],
    });
    // Only linked people, and every attached file needs a key.
    await api(nomineeT).put(`/v1/vaults/${nomineeVault}/items/${itemId}/shares`).send({ shares: [grant(strangerUserId, vc.recipientKeys(stranger.bundle))] }).expect(403);
    await api(nomineeT)
      .put(`/v1/vaults/${nomineeVault}/items/${itemId}/shares`)
      .send({ shares: [{ ...grant(keeperUserId, vc.recipientKeys(keeper.bundle)), fileKeys: [] }] })
      .expect(400);
    const shared = await api(nomineeT)
      .put(`/v1/vaults/${nomineeVault}/items/${itemId}/shares`)
      .send({ shares: [grant(keeperUserId, vc.recipientKeys(keeper.bundle))] })
      .expect(200);
    expect(shared.body.sharedWith).toEqual([keeperUserId]);
    await api(keeperT).put(`/v1/vaults/${nomineeVault}/items/${itemId}/shares`).send({ shares: [] }).expect(404);

    const list = (await api(keeperT).get('/v1/shared-with-me').expect(200)).body;
    expect(list).toHaveLength(1);
    const k = vc.unwrapKeyFromSender(list[0].wrappedItemKey, keeper);
    expect(vc.decryptItemWithKey<any>(list[0].item.item, k, ctx).title).toBe('My super login');
    const f = (await api(keeperT).get(`/v1/vaults/${nomineeVault}/shared-files/${fileId}`).expect(200)).body;
    const fk = vc.unwrapKeyFromSender(list[0].fileKeys[0].wrappedKey, keeper);
    expect(vc.decryptFileWithKey(f.file, fk, fctx)).toEqual(fileBytes);

    // The Keeper still cannot see the nominee's vault itself, and strangers get nothing.
    await api(keeperT).get(`/v1/vaults/${nomineeVault}/items`).expect(404);
    await api(strangerT).get(`/v1/vaults/${nomineeVault}/shared-files/${fileId}`).expect(404);
    expect((await api(strangerT).get('/v1/shared-with-me').expect(200)).body).toEqual([]);

    // Saving the record again without shares stops the share (it has a new key now).
    await api(nomineeT).put(`/v1/vaults/${nomineeVault}/items/${itemId}`).send({ layer: 2, item, fileIds: [fileId] }).expect(200);
    expect((await api(keeperT).get('/v1/shared-with-me').expect(200)).body).toEqual([]);
  });

  it('links: sealed package, opens publicly until revoked or expired', async () => {
    const ctx = { vaultId: keeperVault, itemId: randomUUID(), layer: 1 as Layer };
    await api(keeperT)
      .put(`/v1/vaults/${keeperVault}/items/${ctx.itemId}`)
      .send({ layer: 1, item: vc.encryptItem({ title: 'NRMA Home' }, kKeys.get(1)!, ctx) })
      .expect(200);
    const linkKey = vc.generateLinkKey();
    const mk = (id: string, days = 7) => ({
      id,
      itemId: ctx.itemId,
      encryptedLabel: vc.encryptItem({ name: 'Sarah Chen' }, kKeys.get(1)!, { ...ctx, itemId: `link-${id}` }),
      package: vc.encryptLinkPackage({ title: 'NRMA Home' }, linkKey, id),
      expiresInDays: days,
    });
    const id = randomUUID();
    await api(nomineeT).post(`/v1/vaults/${keeperVault}/links`).send(mk(id)).expect(403);
    await api(keeperT).post(`/v1/vaults/${keeperVault}/links`).send(mk(id, 90)).expect(400);
    const created = await api(keeperT).post(`/v1/vaults/${keeperVault}/links`).send(mk(id)).expect(201);
    expect(JSON.stringify(created.body)).not.toMatch(/NRMA|Sarah/);

    const opened = await request(app.getHttpServer()).get(`/public/links/${id}`).expect(200);
    expect(vc.decryptLinkPackage(opened.body.package, linkKey, id)).toEqual({ title: 'NRMA Home' });
    const page = await request(app.getHttpServer()).get(`/s/${id}`).expect(200);
    expect(page.headers['content-security-policy']).toMatch(/default-src 'none'/);
    expect(page.headers['referrer-policy']).toBe('no-referrer');
    await request(app.getHttpServer()).get('/s/assets/viewer.js').expect(200);

    const links = (await api(keeperT).get(`/v1/vaults/${keeperVault}/links`).expect(200)).body;
    expect(links[0]).toMatchObject({ id, openCount: 1, revokedAt: null });
    await api(keeperT).del(`/v1/vaults/${keeperVault}/links/${id}`).expect(204);
    await request(app.getHttpServer()).get(`/public/links/${id}`).expect(404);

    const id2 = randomUUID();
    await api(keeperT).post(`/v1/vaults/${keeperVault}/links`).send(mk(id2, 1)).expect(201);
    now = new Date(now.getTime() + 25 * 3_600_000);
    await request(app.getHttpServer()).get(`/public/links/${id2}`).expect(404);
  });

  it('removing the nominee ends sharing both ways', async () => {
    const nominees = (await api(keeperT).get(`/v1/vaults/${keeperVault}/nominees`).expect(200)).body;
    await api(keeperT).del(`/v1/vaults/${keeperVault}/nominees/${nominees[0].id}`).expect(204);
    expect((await api(keeperT).get('/v1/contacts').expect(200)).body).toEqual([]);
    expect((await api(nomineeT).get('/v1/contacts').expect(200)).body).toEqual([]);
  });
});

describe(`post-quantum upgrade of an early test account (${DB_URL ? 'postgres' : 'memory'})`, () => {
  const PASS = 'an early tester passphrase';
  let keeperT: string, oldT: string;
  let keeper: AccountKeys;
  let old: { bundle: AccountKeyBundle; publicKey: Uint8Array; privateKey: Uint8Array; pqSeed: null };
  let keeperVault: string, oldVault: string, nomineeId: string;
  const kKeys = new Map<Layer, Uint8Array>();
  const oKeys = new Map<Layer, Uint8Array>();
  const itemId = randomUUID();

  it('an early (version 1) account is a nominee and gets the older kind of wrapped keys', async () => {
    keeperT = await token('pq-keeper');
    keeper = vc.createAccountKeys('pq keeper passphrase', FAST);
    await api(keeperT).put('/v1/me/keys').send(keeper.bundle).expect(204);
    for (const l of [1, 2, 3] as Layer[]) kKeys.set(l, vc.generateLayerKey());
    keeperVault = (
      await api(keeperT)
        .post('/v1/vaults')
        .send({
          encryptedName: vc.encryptItem({ name: 'k' }, kKeys.get(1)!, { vaultId: 'vault', itemId: 'vault-name', layer: 1 }),
          ownerGrants: [1, 2, 3].map((l) => ({ layer: l, wrappedKey: vc.wrapKeyForRecipient(kKeys.get(l as Layer)!, vc.recipientKeys(keeper.bundle)) })),
        })
        .expect(201)
    ).body.id;

    oldT = await token('pq-early');
    const made = vc.createAccountKeys(PASS, FAST);
    const { pq: _pq, ...v1 } = made.bundle;
    old = { bundle: { ...v1, version: 1 }, publicKey: made.publicKey, privateKey: made.privateKey, pqSeed: null };
    await api(oldT).put('/v1/me/keys').send(old.bundle).expect(204);
    // Their own vault, with layer keys wrapped the older way.
    for (const l of [1, 2, 3] as Layer[]) oKeys.set(l, vc.generateLayerKey());
    oldVault = (
      await api(oldT)
        .post('/v1/vaults')
        .send({
          encryptedName: vc.encryptItem({ name: 'o' }, oKeys.get(1)!, { vaultId: 'vault', itemId: 'vault-name', layer: 1 }),
          ownerGrants: [1, 2, 3].map((l) => ({ layer: l, wrappedKey: vc.wrapKeyForRecipient(oKeys.get(l as Layer)!, vc.recipientKeys(old.bundle)) })),
        })
        .expect(201)
    ).body.id;

    const label = vc.encryptItem({ name: 'E' }, kKeys.get(1)!, { vaultId: keeperVault, itemId: 'label', layer: 1 });
    const inv = await api(keeperT).post(`/v1/vaults/${keeperVault}/nominees`).send({ layers: [1], encryptedLabel: label }).expect(201);
    nomineeId = inv.body.nominee.id;
    await api(oldT).post(`/v1/invites/${inv.body.inviteCode}/accept`).expect(200);
    const n = (await api(keeperT).get(`/v1/vaults/${keeperVault}/nominees`).expect(200)).body[0];
    expect(n.pqPublicKey).toBeNull();
    const wrapped = vc.wrapKeyForRecipient(kKeys.get(1)!, { publicKey: n.publicKey, pqPublicKey: n.pqPublicKey });
    expect(isPostQuantumWrap(wrapped)).toBe(false);
    await api(keeperT).put(`/v1/vaults/${keeperVault}/nominees/${nomineeId}/grants`).send({ grants: [{ layer: 1, wrappedKey: wrapped }] }).expect(200);

    // The Keeper shares a record with them, also the older way.
    const ctx = { vaultId: keeperVault, itemId, layer: 2 as Layer };
    const item = vc.encryptItem({ title: 'Super login' }, kKeys.get(2)!, ctx);
    const oldUserId = (await api(oldT).get('/v1/me').expect(200)).body.userId;
    await api(keeperT)
      .put(`/v1/vaults/${keeperVault}/items/${itemId}`)
      .send({
        layer: 2,
        item,
        shares: [{ recipientUserId: oldUserId, wrappedItemKey: vc.wrapKeyForRecipient(vc.openItemKey(item, kKeys.get(2)!, ctx), old.bundle.publicKey), fileKeys: [] }],
      })
      .expect(200);
    const items = (await api(keeperT).get(`/v1/vaults/${keeperVault}/items`).expect(200)).body;
    expect(items[0].sharesNeedRefresh).toBe(false);
  });

  it('the server takes the upgraded bundle, but refuses removing or swapping the post-quantum key', async () => {
    const unlocked = vc.unlockWithPassphrase(PASS, old.bundle);
    const up = vc.upgradeToPostQuantum(unlocked, old.bundle, PASS);
    await api(oldT).put('/v1/me/keys').send(up.bundle).expect(204);
    await api(oldT).put('/v1/me/keys').send(old.bundle).expect(409);
    const other = vc.createAccountKeys('some other passphrase', FAST);
    await api(oldT).put('/v1/me/keys').send({ ...up.bundle, pq: other.bundle.pq }).expect(409);
    old = { ...old, bundle: up.bundle };
    (old as any).pqSeed = up.pqSeed;
  });

  it('the Keeper sees which keys to re-wrap, and re-wraps them with the hybrid', async () => {
    let n = (await api(keeperT).get(`/v1/vaults/${keeperVault}/nominees`).expect(200)).body[0];
    expect(n).toMatchObject({ needsKeyRefresh: true, pqPublicKey: old.bundle.pq!.publicKey });
    const to: RecipientKeys = { publicKey: n.publicKey, pqPublicKey: n.pqPublicKey };
    await api(keeperT)
      .put(`/v1/vaults/${keeperVault}/nominees/${nomineeId}/grants`)
      .send({ grants: [{ layer: 1, wrappedKey: vc.wrapKeyForRecipient(kKeys.get(1)!, to) }] })
      .expect(200);
    n = (await api(keeperT).get(`/v1/vaults/${keeperVault}/nominees`).expect(200)).body[0];
    expect(n.needsKeyRefresh).toBe(false);
    const g = (await api(oldT).get(`/v1/vaults/${keeperVault}/key-grants`).expect(200)).body[0];
    expect(isPostQuantumWrap(g.wrappedKey)).toBe(true);
    expect(vc.unwrapKeyFromSender(g.wrappedKey, old as any)).toEqual(kKeys.get(1));

    // Record shares too.
    let items = (await api(keeperT).get(`/v1/vaults/${keeperVault}/items`).expect(200)).body;
    expect(items[0].sharesNeedRefresh).toBe(true);
    const ctx = { vaultId: keeperVault, itemId, layer: 2 as Layer };
    const key = vc.openItemKey(items[0].item, kKeys.get(2)!, ctx);
    await api(keeperT)
      .put(`/v1/vaults/${keeperVault}/items/${itemId}/shares`)
      .send({ shares: [{ recipientUserId: items[0].sharedWith[0], wrappedItemKey: vc.wrapKeyForRecipient(key, to), fileKeys: [] }] })
      .expect(200);
    items = (await api(keeperT).get(`/v1/vaults/${keeperVault}/items`).expect(200)).body;
    expect(items[0].sharesNeedRefresh).toBe(false);
  });

  it('the upgraded account re-wraps its own layer keys', async () => {
    const send = (layers: Layer[]) =>
      api(oldT)
        .put(`/v1/vaults/${oldVault}/key-grants`)
        .send({ grants: layers.map((l) => ({ layer: l, wrappedKey: vc.wrapKeyForRecipient(oKeys.get(l)!, vc.recipientKeys(old.bundle)) })) });
    await send([1, 2]).expect(409);
    await api(keeperT).put(`/v1/vaults/${oldVault}/key-grants`).send({ grants: [] }).expect(404);
    await send([1, 2, 3]).expect(204);
    const grants = (await api(oldT).get(`/v1/vaults/${oldVault}/key-grants`).expect(200)).body;
    expect(grants).toHaveLength(3);
    for (const g of grants) {
      expect(isPostQuantumWrap(g.wrappedKey)).toBe(true);
      expect(vc.unwrapKeyFromSender(g.wrappedKey, old as any)).toEqual(oKeys.get(g.layer));
    }
  });
});
