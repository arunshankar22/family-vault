import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type JWK } from 'jose';
import sodiumLib from 'libsodium-wrappers-sumo';
import { VaultCrypto, type Layer, type Sodium } from '@familyvault/crypto';
import { AppModule } from '../src/app.module.js';
import type { ProviderKeys } from '../src/auth/social.js';
import type { AppConfig } from '../src/config.js';
import { MemoryBlobStorage, PostgresBlobStorage } from '../src/store/blob-storage.js';
import { MemoryStore } from '../src/store/memory.store.js';
import { PostgresStore } from '../src/store/postgres.store.js';
import type { Store } from '../src/store/store.js';

// Runs against PostgreSQL when TEST_DATABASE_URL is set (CI), otherwise the in-memory adapter.
const DB_URL = process.env.TEST_DATABASE_URL;
const FAST = { opsLimit: 1, memLimit: 8 * 1024 * 1024 };
const RUN = randomUUID().slice(0, 6);
const GOOGLE_WEB = 'web-client.apps.googleusercontent.com';
const APPLE_AUD = 'com.familyvault.prototype';
const MS_APP = '11111111-2222-3333-4444-555555555555';
const TENANT = '9188040d-6c67-4c5b-b112-36a304b66dad'; // personal Microsoft accounts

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
  social: { google: [GOOGLE_WEB], apple: [APPLE_AUD], microsoft: [MS_APP] },
};

let app: INestApplication;
let store: Store;
let vc: VaultCrypto;
let now = new Date('2027-03-01T00:00:00Z');
// Each provider's signing key, standing in for Google's, Apple's and Microsoft's published keys.
const signers: Record<string, { privateKey: Awaited<ReturnType<typeof generateKeyPair>>["privateKey"]; jwk: JWK }> = {};

async function idToken(provider: 'google' | 'apple' | 'microsoft', claims: Record<string, unknown>, opts: { aud?: string; iss?: string; exp?: number; signer?: string } = {}) {
  const s = signers[opts.signer ?? provider];
  const iss = opts.iss ?? (provider === 'google' ? 'https://accounts.google.com' : provider === 'apple' ? 'https://appleid.apple.com' : `https://login.microsoftonline.com/${TENANT}/v2.0`);
  const aud = opts.aud ?? (provider === 'google' ? GOOGLE_WEB : provider === 'apple' ? APPLE_AUD : MS_APP);
  const t = Math.floor(Date.now() / 1000);
  return new SignJWT({ ...claims, ...(provider === 'microsoft' ? { tid: TENANT } : {}) })
    .setProtectedHeader({ alg: 'RS256', kid: provider })
    .setIssuer(iss)
    .setAudience(aud)
    .setIssuedAt(t)
    .setExpirationTime(opts.exp ?? t + 600)
    .sign(s.privateKey);
}

const http = () => request(app.getHttpServer());
const api = (t: string) => ({
  get: (url: string) => http().get(url).set('Authorization', `Bearer ${t}`),
  post: (url: string) => http().post(url).set('Authorization', `Bearer ${t}`),
  put: (url: string) => http().put(url).set('Authorization', `Bearer ${t}`),
  delete: (url: string) => http().delete(url).set('Authorization', `Bearer ${t}`),
});

beforeAll(async () => {
  await sodiumLib.ready;
  vc = new VaultCrypto(sodiumLib as unknown as Sodium);
  for (const p of ['google', 'apple', 'microsoft', 'impostor']) {
    const { privateKey, publicKey } = await generateKeyPair('RS256');
    signers[p] = { privateKey, jwk: { ...(await exportJWK(publicKey)), kid: p === 'impostor' ? 'google' : p, alg: 'RS256' } };
  }
  const keys: ProviderKeys = {
    google: createLocalJWKSet({ keys: [signers.google.jwk] }),
    apple: createLocalJWKSet({ keys: [signers.apple.jwk] }),
    microsoft: createLocalJWKSet({ keys: [signers.microsoft.jwk] }),
  };
  store = DB_URL ? await PostgresStore.connect(DB_URL) : new MemoryStore();
  const mod = await Test.createTestingModule({
    imports: [
      AppModule.create({
        config,
        store,
        blobs: store instanceof PostgresStore ? new PostgresBlobStorage(store.poolForAdapters!) : new MemoryBlobStorage(),
        clock: () => now,
        socialKeys: keys,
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

/** A sign-in request as our app sends it: with a nonce the token carries. */
const body = async (provider: 'google' | 'apple' | 'microsoft', claims: Record<string, unknown>) => ({
  provider,
  idToken: await idToken(provider, { ...claims, nonce: 'test-nonce' }),
  nonce: 'test-nonce',
});

describe(`sign in with Google, Apple and Microsoft (${DB_URL ? 'postgres' : 'memory'})`, () => {
  it('lists the providers this server accepts', async () => {
    expect((await http().get('/public/auth/providers').expect(200)).body).toEqual({
      providers: ['google', 'apple', 'microsoft'],
      accessCodeRequired: false,
      testSignIn: true,
    });
  });

  it('signs in with each provider and the session works on the API', async () => {
    for (const provider of ['google', 'apple', 'microsoft'] as const) {
      const sub = `${provider}-user-${RUN}`;
      const res = await http().post('/public/auth/sign-in').send(await body(provider, { sub })).expect(200);
      expect(res.body).toMatchObject({ tokenType: 'Bearer', expiresIn: 900 });
      const me = (await api(res.body.accessToken).get('/v1/me').expect(200)).body;
      // Signing in again finds the same account.
      const again = await http().post('/public/auth/sign-in').send(await body(provider, { sub })).expect(200);
      expect((await api(again.body.accessToken).get('/v1/me').expect(200)).body.userId).toBe(me.userId);
    }
  });

  it('the same provider id at two providers is two different accounts', async () => {
    const g = (await http().post('/public/auth/sign-in').send(await body('google', { sub: `same-${RUN}` }))).body;
    const a = (await http().post('/public/auth/sign-in').send(await body('apple', { sub: `same-${RUN}` }))).body;
    const gm = (await api(g.accessToken).get('/v1/me')).body.userId;
    const am = (await api(a.accessToken).get('/v1/me')).body.userId;
    expect(gm).not.toBe(am);
  });

  it('refuses tokens signed by someone else, for another app, from the wrong issuer, expired, or with the wrong nonce', async () => {
    const sub = `bad-${RUN}`;
    const tries = [
      { provider: 'google', idToken: await idToken('google', { sub }, { signer: 'impostor' }) },
      { provider: 'google', idToken: await idToken('google', { sub }, { aud: 'someone-elses-app' }) },
      { provider: 'apple', idToken: await idToken('apple', { sub }, { iss: 'https://evil.example' }) },
      { provider: 'microsoft', idToken: await idToken('microsoft', { sub }, { iss: 'https://login.microsoftonline.com/00000000-0000-0000-0000-000000000000/v2.0' }) },
      { provider: 'google', idToken: await idToken('google', { sub }, { exp: Math.floor(Date.now() / 1000) - 3600 }) },
      { provider: 'apple', idToken: await idToken('apple', { sub, nonce: 'abc' }), nonce: 'xyz' },
      { provider: 'apple', idToken: await idToken('apple', { sub, nonce: 'abc' }) },
    ];
    for (const t of tries) await http().post('/public/auth/sign-in').send(t).expect(401);
    await http().post('/public/auth/sign-in').send({ provider: 'facebook', idToken: 'x' }).expect(400);
  });

  it('accepts a matching nonce, raw or hashed as Apple recommends', async () => {
    const { createHash } = await import('node:crypto');
    const raw = `nonce-${RUN}`;
    const hashed = createHash('sha256').update(raw).digest('hex');
    await http().post('/public/auth/sign-in').send({ provider: 'apple', idToken: await idToken('apple', { sub: `n-${RUN}`, nonce: hashed }), nonce: raw }).expect(200);
    await http().post('/public/auth/sign-in').send({ provider: 'microsoft', idToken: await idToken('microsoft', { sub: `n-${RUN}`, nonce: raw }), nonce: raw }).expect(200);
  });

  it('a refresh token works once, and sign-out ends it', async () => {
    const s = (await http().post('/public/auth/sign-in').send(await body('google', { sub: `r-${RUN}` }))).body;
    const next = (await http().post('/public/auth/refresh').send({ refreshToken: s.refreshToken }).expect(200)).body;
    await api(next.accessToken).get('/v1/me').expect(200);
    await http().post('/public/auth/refresh').send({ refreshToken: s.refreshToken }).expect(401);
    await http().post('/public/auth/sign-out').send({ refreshToken: next.refreshToken }).expect(204);
    await http().post('/public/auth/refresh').send({ refreshToken: next.refreshToken }).expect(401);
  });

  it('refresh tokens expire after 30 days', async () => {
    const s = (await http().post('/public/auth/sign-in').send(await body('google', { sub: `e-${RUN}` }))).body;
    now = new Date(now.getTime() + 31 * 86_400_000);
    await http().post('/public/auth/refresh').send({ refreshToken: s.refreshToken }).expect(401);
  });
});

describe(`several sign-in methods on one account (${DB_URL ? 'postgres' : 'memory'})`, () => {
  const as = async (provider: 'google' | 'apple' | 'microsoft', sub: string) =>
    (await http().post('/public/auth/sign-in').send(await body(provider, { sub: `${sub}-${RUN}` })).expect(200)).body.accessToken as string;
  const userId = async (t: string) => (await api(t).get('/v1/me').expect(200)).body.userId as string;

  it("accepts Google's own nonce when the app sent none, but not for Apple", async () => {
    await http().post('/public/auth/sign-in').send({ provider: 'google', idToken: await idToken('google', { sub: `gn-${RUN}`, nonce: 'from-google-sdk' }) }).expect(200);
    await http().post('/public/auth/sign-in').send({ provider: 'apple', idToken: await idToken('apple', { sub: `an-${RUN}`, nonce: 'x' }) }).expect(401);
  });

  it('links Google to an Apple account, then either one opens it', async () => {
    const appleT = await as('apple', 'linker');
    await api(appleT).put('/v1/me/keys').send(vc.createAccountKeys('linker passphrase', FAST).bundle).expect(204);
    const me = await userId(appleT);
    const list = (await api(appleT).post('/v1/me/sign-in-methods').send(await body('google', { sub: `linker-g-${RUN}` })).expect(201)).body;
    expect(list.map((m: { provider: string; main: boolean }) => [m.provider, m.main])).toEqual([
      ['apple', true],
      ['google', false],
    ]);
    expect(await userId(await as('google', 'linker-g'))).toBe(me);

    // The main one cannot be removed; the linked one can, and then Google is a separate account again.
    await api(appleT).delete('/v1/me/sign-in-methods/apple').expect(409);
    await api(appleT).delete('/v1/me/sign-in-methods/google').expect(204);
    expect(await userId(await as('google', 'linker-g'))).not.toBe(me);
  });

  it("won't link a sign-in that already has its own set-up account", async () => {
    const g = await as('google', 'taken');
    await api(g).put('/v1/me/keys').send(vc.createAccountKeys('taken passphrase', FAST).bundle).expect(204);
    const a = await as('apple', 'wants-taken');
    await api(a).post('/v1/me/sign-in-methods').send(await body('google', { sub: `taken-${RUN}` })).expect(409);
    // An account that never finished setup can be linked over.
    await as('microsoft', 'abandoned');
    await api(a).post('/v1/me/sign-in-methods').send(await body('microsoft', { sub: `abandoned-${RUN}` })).expect(201);
    expect(await userId(await as('microsoft', 'abandoned'))).toBe(await userId(a));
  });
});

describe(`handing a child's vault over at 18 (${DB_URL ? 'postgres' : 'memory'})`, () => {
  const layerKeys = new Map<Layer, Uint8Array>();
  let guardianT: string, childT: string, otherT: string, vaultId: string, code: string;
  const child = () => vc.createAccountKeys('child passphrase here', FAST);
  let childKeys: ReturnType<typeof child>;
  const signInAs = async (provider: 'google' | 'apple' | 'microsoft', sub: string) =>
    (await http().post('/public/auth/sign-in').send(await body(provider, { sub: `${sub}-${RUN}` })).expect(200)).body.accessToken as string;

  it('a guardian keeps a vault for their child', async () => {
    guardianT = await signInAs('google', 'guardian');
    const g = vc.createAccountKeys('guardian passphrase', FAST);
    await api(guardianT).put('/v1/me/keys').send(g.bundle).expect(204);
    for (const l of [1, 2, 3] as Layer[]) layerKeys.set(l, vc.generateLayerKey());
    const v = (
      await api(guardianT)
        .post('/v1/vaults')
        .send({
          kind: 'child',
          encryptedName: vc.encryptItem({ name: 'Anika' }, layerKeys.get(1)!, { vaultId: 'name', itemId: 'n', layer: 1 }),
          ownerGrants: [1, 2, 3].map((l) => ({ layer: l, wrappedKey: vc.wrapKeyForRecipient(layerKeys.get(l as Layer)!, vc.recipientKeys(g.bundle)) })),
        })
        .expect(201)
    ).body;
    expect(v).toMatchObject({ kind: 'child', role: 'owner' });
    vaultId = v.id;
    const item = vc.encryptItem({ title: 'Education fund' }, layerKeys.get(2)!, { vaultId, itemId: 'fund', layer: 2 });
    await api(guardianT).put(`/v1/vaults/${vaultId}/items/${randomUUID()}`).send({ layer: 2, item }).expect(200);
  });

  it("only a child's vault can be handed over", async () => {
    const g2 = await signInAs('apple', 'adult');
    const k = vc.createAccountKeys('adult passphrase', FAST);
    await api(g2).put('/v1/me/keys').send(k.bundle).expect(204);
    const own = (
      await api(g2)
        .post('/v1/vaults')
        .send({
          encryptedName: vc.encryptItem({ name: 'mine' }, layerKeys.get(1)!, { vaultId: 'name', itemId: 'n', layer: 1 }),
          ownerGrants: [1, 2, 3].map((l) => ({ layer: l, wrappedKey: vc.wrapKeyForRecipient(layerKeys.get(l as Layer)!, vc.recipientKeys(k.bundle)) })),
        })
        .expect(201)
    ).body;
    expect(own.kind).toBe('own');
    await api(g2).post(`/v1/vaults/${own.id}/handover`).expect(409);
  });

  it('the guardian gets a one-time code; nobody else can start or see it', async () => {
    otherT = await signInAs('microsoft', 'stranger');
    await api(otherT).put('/v1/me/keys').send(vc.createAccountKeys('stranger passphrase', FAST).bundle).expect(204);
    await api(otherT).post(`/v1/vaults/${vaultId}/handover`).expect(404); // does not reveal the vault
    const first = (await api(guardianT).post(`/v1/vaults/${vaultId}/handover`).expect(201)).body;
    // Starting again replaces the old code.
    const inv = (await api(guardianT).post(`/v1/vaults/${vaultId}/handover`).expect(201)).body;
    expect(inv.handover).toMatchObject({ status: 'invited', child: null });
    code = inv.inviteCode;
    childT = await signInAs('microsoft', 'anika');
    childKeys = child();
    await api(childT).post(`/v1/handovers/${first.inviteCode}/accept`).expect(412); // keys first
    await api(childT).put('/v1/me/keys').send(childKeys.bundle).expect(204);
    await api(childT).post(`/v1/handovers/${first.inviteCode}/accept`).expect(404); // replaced
    await api(otherT).get(`/v1/vaults/${vaultId}/handover`).expect(404);
  });

  it('the guardian cannot accept their own code, and the guardian cannot complete before the child accepts', async () => {
    await api(guardianT).post(`/v1/handovers/${code}/accept`).expect(409);
    await api(guardianT).post(`/v1/vaults/${vaultId}/handover/complete`).send({ ownerGrants: [] }).expect(400);
    const grants = [1, 2, 3].map((l) => ({ layer: l, wrappedKey: vc.wrapKeyForRecipient(layerKeys.get(l as Layer)!, vc.recipientKeys(childKeys.bundle)) }));
    await api(guardianT).post(`/v1/vaults/${vaultId}/handover/complete`).send({ ownerGrants: grants }).expect(409);
  });

  it('the child accepts with their own account and sees it waiting', async () => {
    const h = (await api(childT).post(`/v1/handovers/${code}/accept`).expect(200)).body;
    expect(h).toMatchObject({ vaultId, status: 'accepted' });
    await api(otherT).post(`/v1/handovers/${code}/accept`).expect(409); // used
    expect((await api(childT).get('/v1/handovers').expect(200)).body.map((x: any) => x.status)).toEqual(['accepted']);
    // The guardian's phone gets the child's public keys to wrap the vault keys to.
    const seen = (await api(guardianT).get(`/v1/vaults/${vaultId}/handover`).expect(200)).body.handover;
    expect(seen.child.keys.publicKey).toBe(childKeys.bundle.publicKey);
    // The child cannot read anything yet.
    await api(childT).get(`/v1/vaults/${vaultId}/items`).expect(404);
  });

  it('the guardian completes it: the child owns the vault and can decrypt it; the guardian is out', async () => {
    const grants = [1, 2, 3].map((l) => ({ layer: l, wrappedKey: vc.wrapKeyForRecipient(layerKeys.get(l as Layer)!, vc.recipientKeys(childKeys.bundle)) }));
    const v = (await api(guardianT).post(`/v1/vaults/${vaultId}/handover/complete`).send({ ownerGrants: grants }).expect(200)).body;
    expect(v).toMatchObject({ id: vaultId, kind: 'own' });
    const me = (await api(childT).get('/v1/me').expect(200)).body;
    expect(me.ownedVaults.map((x: any) => x.id)).toContain(vaultId);
    const myGrants = (await api(childT).get(`/v1/vaults/${vaultId}/key-grants`).expect(200)).body;
    const l2 = vc.unwrapKeyFromSender(myGrants.find((g: any) => g.layer === 2).wrappedKey, childKeys);
    const items = (await api(childT).get(`/v1/vaults/${vaultId}/items`).expect(200)).body;
    expect(vc.decryptItem(items[0].item, l2, { vaultId, itemId: 'fund', layer: 2 })).toEqual({ title: 'Education fund' });
    await api(guardianT).get(`/v1/vaults/${vaultId}/items`).expect(404);
    await api(guardianT).get(`/v1/vaults/${vaultId}/key-grants`).expect(404);
    expect((await api(childT).get('/v1/handovers').expect(200)).body.map((x: any) => x.status)).toEqual(['completed']);
    // A finished handover cannot be repeated, even by the new owner (it is not a child's vault any more).
    await api(childT).post(`/v1/vaults/${vaultId}/handover`).expect(409);
  });
});
