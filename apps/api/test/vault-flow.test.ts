import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import sodiumLib from 'libsodium-wrappers-sumo';
import { VaultCrypto, type AccountKeys, type Layer, type Sodium } from '@familyvault/crypto';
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
  inviteTtlHours: 168,
  maxFileBytes: 1024 * 1024,
};

let app: INestApplication;
let vc: VaultCrypto;
let now = new Date('2026-12-12T00:00:00Z');
const notifier = new LogNotifier();
let store: Store;

async function token(subject: string, admin = false): Promise<string> {
  const res = await request(app.getHttpServer())
    .post('/dev/token')
    .send({ subject, admin, accessCode: 'family-test-2026', adminCode: admin ? 'staff-only-code-0123456789' : undefined })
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
    await request(app.getHttpServer()).get('/health').expect(200, { status: 'ok' });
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
          wrappedKey: vc.wrapKeyForRecipient(layerKeys.get(l as Layer)!, keeper.bundle.publicKey),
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
    const pk = list.body[0].publicKey;
    expect(pk).toBe(nominee.bundle.publicKey);

    // Sending layer 3 to a nominee only allowed 1 and 2 is refused.
    const wrap = (l: Layer) => ({ layer: l, wrappedKey: vc.wrapKeyForRecipient(layerKeys.get(l)!, pk) });
    await api(keeperT).put(`/v1/vaults/${vaultId}/nominees/${nomineeId}/grants`).send({ grants: [wrap(1), wrap(3)] }).expect(409);
    const ready = await api(keeperT)
      .put(`/v1/vaults/${vaultId}/nominees/${nomineeId}/grants`)
      .send({ grants: [wrap(1), wrap(2)] })
      .expect(200);
    expect(ready.body.status).toBe('ready');
  });

  it('before an emergency, the nominee gets no keys and no items', async () => {
    expect((await api(nomineeT).get(`/v1/vaults/${vaultId}/key-grants`).expect(200)).body).toEqual([]);
    expect((await api(nomineeT).get(`/v1/vaults/${vaultId}/items`).expect(200)).body).toEqual([]);
    await api(nomineeT).put(`/v1/vaults/${vaultId}/items/${randomUUID()}`).send({
      layer: 1,
      item: vc.encryptItem({}, layerKeys.get(1)!, { vaultId, itemId: 'x', layer: 1 }),
    }).expect(403);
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
    const r = await api(nomineeT).post(`/v1/vaults/${vaultId}/emergency-requests`).send({ reason: 'death' }).expect(201);
    expect(new Date(r.body.waitUntil).getTime() - now.getTime()).toBe(72 * 3_600_000);
    await api(nomineeT).post(`/v1/vaults/${vaultId}/emergency-requests`).send({ reason: 'death' }).expect(409);

    const pending = await api(adminT).get('/v1/admin/emergency-requests').expect(200);
    expect(pending.body.map((x: any) => x.id)).toContain(r.body.id);
    await api(adminT).post(`/v1/admin/emergency-requests/${r.body.id}/decision`).send({ decision: 'verified' }).expect(200);

    // Verified, but still inside the waiting period.
    expect((await api(nomineeT).get(`/v1/vaults/${vaultId}/key-grants`).expect(200)).body).toEqual([]);

    now = new Date(now.getTime() + 73 * 3_600_000);
    const grants = (await api(nomineeT).get(`/v1/vaults/${vaultId}/key-grants`).expect(200)).body;
    expect(grants.map((g: any) => g.layer)).toEqual([1, 2]);

    const items = (await api(nomineeT).get(`/v1/vaults/${vaultId}/items`).expect(200)).body;
    expect(items.map((i: any) => i.id)).toEqual([item1]); // layer 3 stays hidden

    const layer1 = vc.unwrapKeyFromSender(grants[0].wrappedKey, nominee.publicKey, nominee.privateKey);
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
