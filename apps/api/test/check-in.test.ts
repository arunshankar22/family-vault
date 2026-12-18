import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import sodiumLib from 'libsodium-wrappers-sumo';
import { VaultCrypto, type Layer, type Sodium } from '@familyvault/crypto';
import { AppModule } from '../src/app.module.js';
import type { AppConfig } from '../src/config.js';
import { LogNotifier } from '../src/domain/notifier.js';
import { PushNotifier, type PushMessage } from '../src/domain/push-notifier.js';
import { VaultService } from '../src/domain/vault.service.js';
import { MemoryBlobStorage, PostgresBlobStorage } from '../src/store/blob-storage.js';
import { MemoryStore } from '../src/store/memory.store.js';
import { PostgresStore } from '../src/store/postgres.store.js';
import type { Store } from '../src/store/store.js';

// Runs against PostgreSQL when TEST_DATABASE_URL is set (CI), otherwise the in-memory adapter.
const DB_URL = process.env.TEST_DATABASE_URL;
const FAST = { opsLimit: 1, memLimit: 8 * 1024 * 1024 };
const H = 3_600_000;
const config: AppConfig = {
  port: 0,
  databaseUrl: null,
  storageDir: '/tmp/unused',
  auth: { mode: 'dev', secret: 'x'.repeat(32), issuer: 'test', audience: 'test-api', testAccessCode: null, adminAccessCode: null },
  blobStore: 'disk',
  emergency: { waitHours: 168, waitHoursDeath: 72 },
  checkIn: { minHours: 24, sweepSeconds: 0 },
  inviteTtlHours: 168,
  activityRetentionDays: 90,
  maxFileBytes: 1024 * 1024,
  verifierPublicKey: null,
  s3: null,
};
const RUN = randomUUID().slice(0, 6);

let app: INestApplication;
let vc: VaultCrypto;
let svc: VaultService;
let store: Store;
let now = new Date('2027-01-01T00:00:00Z');
const notifier = new LogNotifier();
const pushed: PushMessage[] = [];
const GONE = 'ExponentPushToken[gone-phone-000000]';
const fakeSend = async (msgs: PushMessage[]) => {
  pushed.push(...msgs);
  return msgs.map((m) => (m.to === GONE ? { status: 'error' as const, details: { error: 'DeviceNotRegistered' } } : { status: 'ok' as const, id: `id-${m.to}` }));
};
// Google refuses phones whose token contains "nofcm" (as when the Firebase key is missing in Expo).
const fakeReceipts = async (ids: string[]) =>
  Object.fromEntries(ids.map((id) => [id, id.includes('nofcm') ? { status: 'error' as const, message: 'no FCM key', details: { error: 'InvalidCredentials' } } : { status: 'ok' as const }]));

const token = async (subject: string, admin = false) =>
  (await request(app.getHttpServer()).post('/dev/token').send({ subject: `${subject}-${RUN}`, admin }).expect(200)).body.accessToken as string;
const api = (t: string) => ({
  get: (url: string) => request(app.getHttpServer()).get(url).set('Authorization', `Bearer ${t}`),
  post: (url: string) => request(app.getHttpServer()).post(url).set('Authorization', `Bearer ${t}`),
  put: (url: string) => request(app.getHttpServer()).put(url).set('Authorization', `Bearer ${t}`),
});
const later = (hours: number) => {
  now = new Date(now.getTime() + hours * H);
};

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
        notifier: new PushNotifier(notifier, store, fakeSend, fakeReceipts, 0),
        clock: () => now,
      }),
    ],
  }).compile();
  app = mod.createNestApplication({ logger: false });
  await app.init();
  svc = app.get(VaultService);
});
afterAll(async () => {
  await app?.close();
  if (store instanceof PostgresStore) await store.close();
});

describe(`inactivity check-in (${DB_URL ? 'postgres' : 'memory'})`, () => {
  let keeperT: string, priyaT: string, ravT: string, adminT: string;
  let vaultId: string, priyaId: string, ravId: string;
  const layerKeys = new Map<Layer, Uint8Array>();

  /** A Keeper with two ready nominees: Priya (layers 1-2) and Rav (layer 1). */
  it('sets up a Keeper with two ready nominees', async () => {
    keeperT = await token('ci-keeper');
    const keeper = vc.createAccountKeys('keeper passphrase here', FAST);
    await api(keeperT).put('/v1/me/keys').send(keeper.bundle).expect(204);
    for (const l of [1, 2, 3] as Layer[]) layerKeys.set(l, vc.generateLayerKey());
    vaultId = (
      await api(keeperT)
        .post('/v1/vaults')
        .send({
          encryptedName: vc.encryptItem({ name: 'v' }, layerKeys.get(1)!, { vaultId: 'name', itemId: 'n', layer: 1 }),
          ownerGrants: [1, 2, 3].map((l) => ({ layer: l, wrappedKey: vc.wrapKeyForRecipient(layerKeys.get(l as Layer)!, vc.recipientKeys(keeper.bundle)) })),
        })
        .expect(201)
    ).body.id;

    const addNominee = async (name: string, layers: Layer[]) => {
      const inv = await api(keeperT)
        .post(`/v1/vaults/${vaultId}/nominees`)
        .send({ layers, encryptedLabel: vc.encryptItem({ name }, layerKeys.get(1)!, { vaultId, itemId: 'label', layer: 1 }) })
        .expect(201);
      const t = await token(`ci-${name}`);
      const acc = vc.createAccountKeys(`${name} passphrase here`, FAST);
      await api(t).put('/v1/me/keys').send(acc.bundle).expect(204);
      await api(t).post(`/v1/invites/${inv.body.inviteCode}/accept`).expect(200);
      const grants = layers.map((l) => ({ layer: l, wrappedKey: vc.wrapKeyForRecipient(layerKeys.get(l)!, vc.recipientKeys(acc.bundle)) }));
      await api(keeperT).put(`/v1/vaults/${vaultId}/nominees/${inv.body.nominee.id}/grants`).send({ grants }).expect(200);
      return { t, id: inv.body.nominee.id as string };
    };
    ({ t: priyaT, id: priyaId } = await addNominee('priya', [1, 2]));
    ({ t: ravT, id: ravId } = await addNominee('rav', [1]));
  });

  it('phones register for push alerts; a token belongs to one account at a time', async () => {
    const tok = (n: string) => `ExponentPushToken[${n}-${RUN}-000000]`;
    await api(priyaT).put('/v1/me/push-token').send({ token: 'not-a-token', active: true }).expect(400);
    await api(ravT).put('/v1/me/push-token').send({ token: tok('priya'), active: true }).expect(204);
    // Same phone, now signed in as Priya: the token moves to her.
    await api(priyaT).put('/v1/me/push-token').send({ token: tok('priya'), active: true }).expect(204);
    await api(priyaT).put('/v1/me/push-token').send({ token: GONE, active: true }).expect(204);
    await api(ravT).put('/v1/me/push-token').send({ token: tok('rav'), active: true }).expect(204);
    await api(keeperT).put('/v1/me/push-token').send({ token: tok('keeper'), active: true }).expect(204);
    // Someone else cannot remove Priya's token.
    await api(ravT).put('/v1/me/push-token').send({ token: tok('priya'), active: false }).expect(204);
    expect(await store.listPushTokens((await api(priyaT).get('/v1/me').expect(200)).body.userId)).toContain(tok('priya'));
  });

  it('a test alert reports what Apple or Google said for each phone', async () => {
    const lone = await token('ci-lone');
    expect((await api(lone).post('/v1/me/push-test').expect(200)).body).toEqual({ phones: 0, results: [] });
    await api(lone).put('/v1/me/push-token').send({ token: `ExponentPushToken[nofcm-${RUN}-0000]`, active: true }).expect(204);
    await api(lone).put('/v1/me/push-token').send({ token: `ExponentPushToken[fine-${RUN}-00000]`, active: true }).expect(204);
    const r = (await api(lone).post('/v1/me/push-test').expect(200)).body;
    expect(r.phones).toBe(2);
    expect(r.results).toEqual(
      expect.arrayContaining([{ status: 'error', error: 'InvalidCredentials', message: 'no FCM key' }, { status: 'delivered-to-provider' }]),
    );
  });

  it('is off until the Keeper turns it on, and only the Keeper can see or change it', async () => {
    const off = (await api(keeperT).get(`/v1/vaults/${vaultId}/check-in`).expect(200)).body;
    expect(off).toMatchObject({ enabled: false, state: 'off', minHours: 24, defaultWaitHours: 168 });
    await api(priyaT).get(`/v1/vaults/${vaultId}/check-in`).expect(403);
    await api(priyaT).put(`/v1/vaults/${vaultId}/check-in`).send({ enabled: true, intervalHours: 24, graceHours: 24 }).expect(403);
    // Shorter than this server allows.
    await api(keeperT).put(`/v1/vaults/${vaultId}/check-in`).send({ enabled: true, intervalHours: 2, graceHours: 24 }).expect(400);
    // Not in the contract.
    await api(keeperT).put(`/v1/vaults/${vaultId}/check-in`).send({ enabled: true, intervalHours: 48 }).expect(400);
  });

  it('the Keeper gives each nominee their own waiting period', async () => {
    const n = (await api(keeperT).put(`/v1/vaults/${vaultId}/nominees/${priyaId}/waiting-period`).send({ waitHours: 72 }).expect(200)).body;
    expect(n.waitHours).toBe(72);
    await api(keeperT).put(`/v1/vaults/${vaultId}/nominees/${ravId}/waiting-period`).send({ waitHours: 1 }).expect(400);
    await api(keeperT).put(`/v1/vaults/${vaultId}/nominees/${ravId}/waiting-period`).send({ waitHours: 9999 }).expect(400);
    await api(priyaT).put(`/v1/vaults/${vaultId}/nominees/${priyaId}/waiting-period`).send({ waitHours: 24 }).expect(403);
    const list = (await api(keeperT).get(`/v1/vaults/${vaultId}/nominees`).expect(200)).body;
    expect(list.find((x: any) => x.id === ravId).waitHours).toBeNull();
  });

  it('a nominee asking for access uses their own waiting period', async () => {
    const r = (await api(priyaT).post(`/v1/vaults/${vaultId}/emergency-requests`).send({ reason: 'hospital' }).expect(201)).body;
    expect(new Date(r.waitUntil).getTime() - now.getTime()).toBe(72 * H);
    await api(keeperT).post(`/v1/emergency-requests/${r.id}/cancel`).expect(200);
  });

  it('on time: nothing happens', async () => {
    const on = (await api(keeperT).put(`/v1/vaults/${vaultId}/check-in`).send({ enabled: true, intervalHours: 48, graceHours: 24 }).expect(200)).body;
    expect(on).toMatchObject({ enabled: true, state: 'ok', lastCheckInAt: now.toISOString() });
    expect(new Date(on.dueAt).getTime() - now.getTime()).toBe(48 * H);
    expect(new Date(on.alertAt).getTime() - now.getTime()).toBe(72 * H);
    later(47);
    expect(await svc.sweepCheckIns()).toEqual({ reminded: 0, alerted: 0 });
  });

  it('missed: the Keeper is reminded first, once, and family is not told yet', async () => {
    later(2); // 49h
    const before = notifier.sent.length;
    const pushedBefore = pushed.length;
    expect(await svc.sweepCheckIns()).toEqual({ reminded: 1, alerted: 0 });
    expect(notifier.sent.slice(before)).toEqual([expect.objectContaining({ type: 'checkInMissed', vaultId })]);
    expect(await svc.sweepCheckIns()).toEqual({ reminded: 0, alerted: 0 });
    expect(pushed.slice(pushedBefore).map((m) => m.title)).toEqual(['Please check in']);
    expect(pushed.slice(pushedBefore)[0].to).toContain('keeper');
    expect((await api(keeperT).get(`/v1/vaults/${vaultId}/check-in`).expect(200)).body.state).toBe('due');
    expect((await api(priyaT).get(`/v1/vaults/${vaultId}/emergency-requests`).expect(200)).body.filter((r: any) => r.status === 'waiting')).toEqual([]);
  });

  it("checking in during the reminders resets the clock", async () => {
    const c = (await api(keeperT).post(`/v1/vaults/${vaultId}/check-in`).expect(200)).body;
    expect(c).toMatchObject({ state: 'ok', lastCheckInAt: now.toISOString() });
    later(30);
    expect(await svc.sweepCheckIns()).toEqual({ reminded: 0, alerted: 0 });
  });

  it('after the grace period, every ready nominee gets a request with their own waiting period', async () => {
    later(48); // 78h since the check-in: past due (48h) and grace (24h)
    const before = notifier.sent.length;
    expect(await svc.sweepCheckIns()).toEqual({ reminded: 0, alerted: 1 });
    const sent = notifier.sent.slice(before).map((x) => x.type);
    expect(sent.filter((t) => t === 'inactivityAlert')).toHaveLength(2);
    expect(sent.filter((t) => t === 'emergencyRequested')).toHaveLength(2);
    // Phones get generic alerts: nominees that someone has not checked in, the Keeper that access started.
    const toNominees = pushed.filter((m) => m.title === 'A family member has not checked in').map((m) => m.to);
    expect(toNominees).toEqual(expect.arrayContaining([`ExponentPushToken[priya-${RUN}-000000]`, `ExponentPushToken[rav-${RUN}-000000]`]));
    expect(pushed.some((m) => m.to === `ExponentPushToken[keeper-${RUN}-000000]` && m.title === 'Emergency access has started')).toBe(true);
    expect(pushed.map((m) => m.title + ' ' + m.body).join(' ')).not.toMatch(/priya|rav|\d{4}/i);
    // A phone that uninstalled the app is forgotten.
    const priyaUser = (await api(priyaT).get('/v1/me').expect(200)).body.userId;
    expect(await store.listPushTokens(priyaUser)).not.toContain(GONE);
    expect(await svc.sweepCheckIns()).toEqual({ reminded: 0, alerted: 0 }); // only once per cycle

    const all = (await api(keeperT).get(`/v1/vaults/${vaultId}/emergency-requests`).expect(200)).body.filter((r: any) => r.status === 'waiting');
    expect(all).toHaveLength(2);
    const priya = all.find((r: any) => r.nomineeId === priyaId);
    const rav = all.find((r: any) => r.nomineeId === ravId);
    expect(priya).toMatchObject({ reason: 'inactivity', verification: 'pending', proofFileId: null });
    expect(new Date(priya.waitUntil).getTime() - now.getTime()).toBe(72 * H);
    expect(new Date(rav.waitUntil).getTime() - now.getTime()).toBe(168 * H);
    expect((await api(keeperT).get(`/v1/vaults/${vaultId}/check-in`).expect(200)).body.state).toBe('alerted');
    // Each nominee sees only their own.
    expect((await api(ravT).get(`/v1/vaults/${vaultId}/emergency-requests`).expect(200)).body.filter((r: any) => r.status === 'waiting')).toHaveLength(1);
  });

  it('the waiting period alone does not release layer 2: proof still has to be verified', async () => {
    later(73);
    expect((await api(priyaT).get(`/v1/vaults/${vaultId}/key-grants`).expect(200)).body.map((g: any) => g.layer)).toEqual([1]);
  });

  it("checking in cancels the requests a missed check-in started", async () => {
    const c = (await api(keeperT).post(`/v1/vaults/${vaultId}/check-in`).expect(200)).body;
    expect(c.state).toBe('ok');
    const reqs = (await api(keeperT).get(`/v1/vaults/${vaultId}/emergency-requests`).expect(200)).body.filter((r: any) => r.reason === 'inactivity');
    expect(reqs.map((r: any) => r.status)).toEqual(['cancelled', 'cancelled']);
  });

  it('a nominee can add proof to an inactivity request; release still needs our check and the wait', async () => {
    later(100); // 100h > 72h: missed and past grace
    await svc.sweepCheckIns();
    const mine = (await api(priyaT).get(`/v1/vaults/${vaultId}/emergency-requests`).expect(200)).body.find((r: any) => r.status === 'waiting');
    expect(mine.reason).toBe('inactivity');

    adminT = await token('ci-staff', true);
    const team = vc.createServiceKeyPair();
    config.verifierPublicKey = team.publicKey;
    const proofId = randomUUID();
    await api(priyaT)
      .post(`/v1/vaults/${vaultId}/proofs`)
      .send({ id: proofId, ...vc.encryptProof(sodiumLib.randombytes_buf(100), team.publicKey, proofId) })
      .expect(201);
    await api(ravT).post(`/v1/emergency-requests/${mine.id}/proof`).send({ proofFileId: proofId }).expect(404);
    await api(priyaT).post(`/v1/emergency-requests/${mine.id}/proof`).send({ proofFileId: randomUUID() }).expect(400);
    const withProof = (await api(priyaT).post(`/v1/emergency-requests/${mine.id}/proof`).send({ proofFileId: proofId }).expect(200)).body;
    expect(withProof.proofFileId).toBe(proofId);
    await api(adminT).post(`/v1/admin/emergency-requests/${mine.id}/decision`).send({ decision: 'verified' }).expect(200);
    expect((await api(priyaT).get(`/v1/vaults/${vaultId}/key-grants`).expect(200)).body.map((g: any) => g.layer)).toEqual([1]);
    later(73);
    expect((await api(priyaT).get(`/v1/vaults/${vaultId}/key-grants`).expect(200)).body.map((g: any) => g.layer)).toEqual([1, 2]);
    // Released requests are not undone by a late check-in.
    await api(keeperT).post(`/v1/vaults/${vaultId}/check-in`).expect(200);
    expect((await api(priyaT).get(`/v1/vaults/${vaultId}/key-grants`).expect(200)).body.map((g: any) => g.layer)).toEqual([1, 2]);
  });

  it('turning it off stops alerts', async () => {
    await api(keeperT).put(`/v1/vaults/${vaultId}/check-in`).send({ enabled: false, intervalHours: 48, graceHours: 24 }).expect(200);
    later(500);
    expect(await svc.sweepCheckIns()).toEqual({ reminded: 0, alerted: 0 });
  });
});
