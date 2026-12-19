import 'reflect-metadata';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import S3rver from 's3rver';
import sodiumLib from 'libsodium-wrappers-sumo';
import { VaultCrypto, type Layer, type Sodium } from '@familyvault/crypto';
import { AppModule } from '../src/app.module.js';
import type { AppConfig } from '../src/config.js';
import { LogNotifier } from '../src/domain/notifier.js';
import { FallbackBlobStorage, MemoryBlobStorage, S3BlobStorage } from '../src/store/blob-storage.js';
import { MemoryStore } from '../src/store/memory.store.js';

// A local S3-compatible server stands in for AWS S3 / R2 / Tigris.
const FAST = { opsLimit: 1, memLimit: 8 * 1024 * 1024 };
const BUCKET = 'familyvault-test';
const config: AppConfig = {
  port: 0,
  databaseUrl: null,
  storageDir: '/tmp/unused',
  auth: { mode: 'dev', secret: 'x'.repeat(32), issuer: 'test', audience: 'test-api', testAccessCode: null, adminAccessCode: null },
  blobStore: 's3',
  s3: null,
  emergency: { waitHours: 168, waitHoursDeath: 72 },
  checkIn: { minHours: 24, sweepSeconds: 0 },
  inviteTtlHours: 168,
  activityRetentionDays: 90,
  maxFileBytes: 64 * 1024,
  verifierPublicKey: null,
};

let s3server: any;
let app: INestApplication;
let vc: VaultCrypto;
const legacy = new MemoryBlobStorage();
const memStore = new MemoryStore();

const token = async (subject: string) =>
  (await request(app.getHttpServer()).post('/dev/token').send({ subject }).expect(200)).body.accessToken as string;
const api = (t: string) => ({
  get: (url: string) => request(app.getHttpServer()).get(url).set('Authorization', `Bearer ${t}`),
  post: (url: string) => request(app.getHttpServer()).post(url).set('Authorization', `Bearer ${t}`),
  put: (url: string) => request(app.getHttpServer()).put(url).set('Authorization', `Bearer ${t}`),
});

beforeAll(async () => {
  await sodiumLib.ready;
  vc = new VaultCrypto(sodiumLib as unknown as Sodium);
  s3server = new S3rver({
    port: 0,
    address: '127.0.0.1',
    silent: true,
    directory: mkdtempSync(join(tmpdir(), 's3rver-')),
    resetOnClose: true,
    configureBuckets: [{ name: BUCKET, configs: [] }],
  });
  const { port } = (await s3server.run()) as { port: number };
  const s3 = new S3BlobStorage({
    bucket: BUCKET,
    region: 'us-east-1',
    endpoint: `http://127.0.0.1:${port}`,
    forcePathStyle: true,
    credentials: { accessKeyId: 'S3RVER', secretAccessKey: 'S3RVER' },
  });
  const mod = await Test.createTestingModule({
    imports: [AppModule.create({ config, store: memStore, blobs: new FallbackBlobStorage(s3, legacy), notifier: new LogNotifier() })],
  }).compile();
  app = mod.createNestApplication({ logger: false });
  await app.init();
});
afterAll(async () => {
  await app?.close();
  await s3server?.close();
});

describe('encrypted files in object storage with signed links', () => {
  let t: string, otherT: string, vaultId: string;
  const keys = new Map<Layer, Uint8Array>();

  it('sets up an owner with a vault', async () => {
    t = await token('s3-owner');
    otherT = await token('s3-stranger');
    const acc = vc.createAccountKeys('s3 owner long passphrase', FAST);
    await api(t).put('/v1/me/keys').send(acc.bundle).expect(204);
    for (const l of [1, 2, 3] as Layer[]) keys.set(l, vc.generateLayerKey());
    vaultId = (
      await api(t)
        .post('/v1/vaults')
        .send({
          encryptedName: vc.encryptItem({ name: 'v' }, keys.get(1)!, { vaultId: 'vault', itemId: 'vault-name', layer: 1 }),
          ownerGrants: [1, 2, 3].map((l) => ({ layer: l, wrappedKey: vc.wrapKeyForRecipient(keys.get(l as Layer)!, vc.recipientKeys(acc.bundle)) })),
        })
        .expect(201)
    ).body.id;
  });

  it('the phone uploads ciphertext straight to the bucket, then the API records it', async () => {
    const fileId = randomUUID();
    const bytes = new Uint8Array(20_000).map((_, i) => i % 251);
    const enc = vc.encryptFile(bytes, keys.get(2)!, { vaultId, itemId: 'doc', layer: 2, fileId });
    const body = JSON.stringify(enc);

    // Nobody but the owner gets a link, and the size limit applies before upload.
    await api(otherT).post(`/v1/vaults/${vaultId}/files/${fileId}/upload-link`).send({ layer: 2, sizeBytes: body.length }).expect(404);
    await api(t).post(`/v1/vaults/${vaultId}/files/${fileId}/upload-link`).send({ layer: 2, sizeBytes: 10_000_000 }).expect(413);
    // Completing before uploading finds nothing.
    await api(t).post(`/v1/vaults/${vaultId}/files/${fileId}/complete`).send({ layer: 2 }).expect(404);

    const link = (await api(t).post(`/v1/vaults/${vaultId}/files/${fileId}/upload-link`).send({ layer: 2, sizeBytes: body.length }).expect(200)).body;
    expect(link.url).toMatch(/X-Amz-Signature=/);
    expect(link.url).not.toContain('S3RVER&'); // no secret in the link
    // The declared size and type are part of the signature, so real S3 refuses any other body.
    expect(decodeURIComponent(new URL(link.url).searchParams.get('X-Amz-SignedHeaders')!)).toBe('content-length;content-type;host');
    const put = await fetch(link.url, { method: 'PUT', headers: link.headers, body });
    expect(put.ok).toBe(true);

    const ref = (await api(t).post(`/v1/vaults/${vaultId}/files/${fileId}/complete`).send({ layer: 2 }).expect(201)).body;
    expect(ref).toMatchObject({ id: fileId, layer: 2, sizeBytes: body.length });
    await api(t).post(`/v1/vaults/${vaultId}/files/${fileId}/complete`).send({ layer: 2 }).expect(409);
    await api(t).post(`/v1/vaults/${vaultId}/files/${fileId}/upload-link`).send({ layer: 2, sizeBytes: 10 }).expect(409);

    // Download with a signed link, and the old way through the API.
    const dl = (await api(t).get(`/v1/vaults/${vaultId}/files/${fileId}/download-link`).expect(200)).body;
    expect(dl.url).toMatch(/X-Amz-Signature=/);
    const fetched = (await (await fetch(dl.url)).json()) as any;
    expect(vc.decryptFile(fetched, keys.get(2)!, { vaultId, itemId: 'doc', layer: 2, fileId })).toEqual(bytes);
    const viaApi = (await api(t).get(`/v1/vaults/${vaultId}/files/${fileId}`).expect(200)).body;
    expect(viaApi.file).toEqual(enc);
    await api(otherT).get(`/v1/vaults/${vaultId}/files/${fileId}/download-link`).expect(404);
  });

  it('files saved before the switch are still readable through the API', async () => {
    const fileId = randomUUID();
    const enc = vc.encryptFile(new Uint8Array([9, 9, 9]), keys.get(1)!, { vaultId, itemId: 'old', layer: 1, fileId });
    // Simulate a file stored in the database by an earlier version.
    await legacy.put(vaultId, fileId, enc);
    await memStore.putFile({ id: fileId, vaultId, layer: 1, sizeBytes: 100, createdAt: new Date() });
    expect((await api(t).get(`/v1/vaults/${vaultId}/files/${fileId}/download-link`).expect(200)).body.url).toBeNull();
    expect((await api(t).get(`/v1/vaults/${vaultId}/files/${fileId}`).expect(200)).body.file).toEqual(enc);
  });
});
