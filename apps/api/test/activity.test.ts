import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { AppModule } from '../src/app.module.js';
import type { AppConfig } from '../src/config.js';
import { ActivityService } from '../src/domain/activity.service.js';
import { MemoryBlobStorage, PostgresBlobStorage } from '../src/store/blob-storage.js';
import { MemoryStore } from '../src/store/memory.store.js';
import { PostgresStore } from '../src/store/postgres.store.js';
import type { Store } from '../src/store/store.js';

const DB_URL = process.env.TEST_DATABASE_URL;
const ADMIN = 'staff-code-0123456789';
const config: AppConfig = {
  port: 0,
  databaseUrl: null,
  storageDir: '/tmp/unused',
  auth: { mode: 'dev', secret: 'x'.repeat(32), issuer: 'test', audience: 'test-api', testAccessCode: null, adminAccessCode: ADMIN },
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
let store: Store;
let now = new Date('2027-03-01T10:00:00Z');

const http = () => request(app.getHttpServer());
const token = async (subject: string) => (await http().post('/dev/token').send({ subject: `${subject}-${RUN}` }).expect(200)).body.accessToken as string;
const me = async (t: string) => ({ id: (await http().get('/v1/me').set('Authorization', `Bearer ${t}`).expect(200)).body.userId as string });
const summary = async () => (await http().post('/admin/activity/summary').set('x-admin-code', ADMIN).send({ tzOffsetMinutes: -600 }).expect(200)).body;

beforeAll(async () => {
  store = DB_URL ? await PostgresStore.connect(DB_URL) : new MemoryStore();
  const mod = await Test.createTestingModule({
    imports: [
      AppModule.create({
        config,
        store,
        blobs: store instanceof PostgresStore ? new PostgresBlobStorage(store.poolForAdapters!) : new MemoryBlobStorage(),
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

describe(`app activity (${DB_URL ? 'postgres' : 'memory'})`, () => {
  it('counts an install, then records sign-in, sessions and screens with the person’s name', async () => {
    const installId = randomUUID();
    const appInfo = { version: '0.3.0', platform: 'ios', os: '26.1' };
    await http().post('/public/activity/install').send({ installId, app: appInfo }).expect(204);

    const t = await token('suba');
    const { id } = await me(t);
    const at = (s: number) => new Date(now.getTime() - s * 1000).toISOString();
    await http()
      .post('/v1/activity')
      .set('Authorization', `Bearer ${t}`)
      .send({
        installId,
        displayName: '  Suba ',
        app: appInfo,
        events: [
          { kind: 'app_open', at: at(60) },
          { kind: 'sign_in', name: 'test', at: at(59) },
          { kind: 'screen', name: '(tabs)/home', at: at(58) },
          { kind: 'screen', name: 'item/[id]', at: at(30) },
        ],
      })
      .expect(204);

    const s = await summary();
    const person = s.users.find((u: { id: string }) => u.id === id);
    expect(person).toMatchObject({ name: 'Suba', method: 'test', platform: 'ios', version: '0.3.0', sessions: 1, screens: 2, signIns: 1 });
    expect(s.screens.map((x: { name: string }) => x.name)).toEqual(expect.arrayContaining(['(tabs)/home', 'item/[id]']));
    expect(s.totals.installs).toBeGreaterThanOrEqual(1);
    expect(s.days).toHaveLength(30);
    expect(s.days.at(-1).date).toBe('2027-03-01');
    expect(s.days.at(-1).activeUsers).toBeGreaterThanOrEqual(1);
    expect(s.recentSignIns[0]).toMatchObject({ userId: id, name: 'Suba', method: 'test' });
    expect(s.retentionDays).toBe(90);

    const timeline = (await http().post(`/admin/activity/user/${id}`).set('x-admin-code', ADMIN).expect(200)).body;
    expect(timeline.map((e: { kind: string; name: string | null }) => e.name ?? e.kind)).toEqual(['item/[id]', '(tabs)/home', 'test', 'app_open']);
  });

  it('refuses screens that could carry an id, unknown fields and sign-in methods, and no sign-in', async () => {
    const t = await token('activity-2');
    const installId = randomUUID();
    const send = (events: unknown[], extra: object = {}) =>
      http().post('/v1/activity').set('Authorization', `Bearer ${t}`).send({ installId, events, ...extra });
    await send([{ kind: 'screen', name: 'item/3f2a9c', at: now.toISOString() }]).expect(400);
    await send([{ kind: 'screen', name: 'Item/Secret', at: now.toISOString() }]).expect(400);
    await send([{ kind: 'sign_in', name: 'facebook', at: now.toISOString() }]).expect(400);
    await send([{ kind: 'screen', name: 'home', at: now.toISOString(), text: 'typed words' }]).expect(400);
    await send([{ kind: 'screen', name: 'home', at: now.toISOString() }], { vaultName: 'x' }).expect(400);
    await send([]).expect(400);
    await http().post('/v1/activity').send({ installId, events: [{ kind: 'app_open', at: now.toISOString() }] }).expect(401);
    await http().post('/public/activity/install').send({ installId: 'not-a-uuid' }).expect(400);
  });

  it('keeps the staff page behind the admin code', async () => {
    await http().get('/admin/activity').expect(200);
    await http().post('/admin/activity/summary').set('x-admin-code', 'wrong').send({}).expect(401);
    await http().post(`/admin/activity/user/${randomUUID()}`).expect(401);
    await http().post('/admin/activity/user/not-an-id').set('x-admin-code', ADMIN).expect(400);
  });

  it('deletes events and installs older than the retention period', async () => {
    const t = await token('activity-old');
    const { id } = await me(t);
    const installId = randomUUID();
    await http()
      .post('/v1/activity')
      .set('Authorization', `Bearer ${t}`)
      .send({ installId, displayName: 'Old', events: [{ kind: 'app_open', at: now.toISOString() }] })
      .expect(204);
    const later = now;
    now = new Date(later.getTime() + 91 * 86_400_000);
    try {
      expect(await app.get(ActivityService).prune()).toBeGreaterThanOrEqual(1);
      expect(await store.listUserActivity(id, 10)).toEqual([]);
      expect((await store.listInstalls()).find((i) => i.installId === installId)).toBeUndefined();
    } finally {
      now = later;
    }
  });
});

describe('app look (/admin/appearance)', () => {
  it('starts black and white, and staff can switch it for everyone', async () => {
    const look = async () => (await http().get('/public/appearance').expect(200)).body;
    await store.putSetting('look', 'something-old');
    expect(await look()).toEqual({ look: 'mono' });
    await http().get('/admin/appearance').expect(200).expect(/App appearance/);
    await http().post('/admin/appearance').set('x-admin-code', 'wrong').send({ look: 'emerald' }).expect(401);
    await http().post('/admin/appearance').set('x-admin-code', ADMIN).send({ look: 'pink' }).expect(400);
    expect(await look()).toEqual({ look: 'mono' });
    await http().post('/admin/appearance').set('x-admin-code', ADMIN).send({ look: 'emerald' }).expect(200, { look: 'emerald' });
    expect(await look()).toEqual({ look: 'emerald' });
    await http().post('/admin/appearance/current').set('x-admin-code', ADMIN).expect(200, { look: 'emerald' });
    await http().post('/admin/appearance').set('x-admin-code', ADMIN).send({ look: 'mono' }).expect(200);
    expect(await look()).toEqual({ look: 'mono' });
  });
});
