import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { AppModule } from '../src/app.module.js';
import type { AppConfig } from '../src/config.js';
import { MemoryBlobStorage, PostgresBlobStorage } from '../src/store/blob-storage.js';
import { MemoryStore } from '../src/store/memory.store.js';
import { PostgresStore } from '../src/store/postgres.store.js';
import { LogNotifier } from '../src/domain/notifier.js';
import type { Store } from '../src/store/store.js';

const DB_URL = process.env.TEST_DATABASE_URL;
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
let store: Store;
let now = new Date('2027-02-01T00:00:00Z');
const notifier = new LogNotifier();

const token = async (subject: string, admin = false) =>
  (await request(app.getHttpServer()).post('/dev/token').send({ subject: `${subject}-${RUN}`, admin }).expect(200)).body.accessToken as string;

beforeAll(async () => {
  store = DB_URL ? await PostgresStore.connect(DB_URL) : new MemoryStore();
  const mod = await Test.createTestingModule({
    imports: [
      AppModule.create({
        config,
        store,
        blobs: store instanceof PostgresStore ? new PostgresBlobStorage(store.poolForAdapters!) : new MemoryBlobStorage(),
        clock: () => now,
        notifier,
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

describe(`tester feedback (${DB_URL ? 'postgres' : 'memory'})`, () => {
  it('takes feedback and crash reports from a signed-in tester, and staff can read them', async () => {
    const t = await token('fb-tester');
    const app_ = { version: '0.1.0', platform: 'ios', os: '26.1' };
    await request(app.getHttpServer())
      .post('/v1/feedback')
      .set('Authorization', `Bearer ${t}`)
      .send({ kind: 'confusing', message: `Could not find the check-in ${RUN}`, screen: '/check-in', app: app_ })
      .expect(204);
    await request(app.getHttpServer())
      .post('/v1/feedback')
      .set('Authorization', `Bearer ${t}`)
      .send({ kind: 'crash', message: `TypeError: x is undefined ${RUN}`, detail: 'at render (home.tsx)', app: app_ })
      .expect(204);

    const admin = await token('fb-staff', true);
    const list = (await request(app.getHttpServer()).get('/v1/admin/feedback').set('Authorization', `Bearer ${admin}`).expect(200)).body;
    const mine = list.filter((f: { message: string; kind: string }) => f.message.includes(RUN));
    expect(mine.map((f: { kind: string }) => f.kind)).toEqual(expect.arrayContaining(['confusing', 'crash']));
    expect(mine[0].app.platform).toBe('ios');
    expect(mine[0].account).toHaveLength(8);
  });

  it('refuses unknown fields, empty messages, no sign-in and non-staff readers', async () => {
    const t = await token('fb-tester2');
    const post = () => request(app.getHttpServer()).post('/v1/feedback').set('Authorization', `Bearer ${t}`);
    await post().send({ kind: 'idea', message: '' }).expect(400);
    await post().send({ kind: 'idea', message: 'hi', vault: 'secret' }).expect(400);
    await post().send({ kind: 'nope', message: 'hi' }).expect(400);
    await request(app.getHttpServer()).post('/v1/feedback').send({ kind: 'idea', message: 'hi' }).expect(401);
    await request(app.getHttpServer()).get('/v1/admin/feedback').set('Authorization', `Bearer ${t}`).expect(403);
  });

  it('limits a crash loop to 30 reports an hour per account', async () => {
    const t = await token('fb-loop');
    for (let i = 0; i < 30; i++) {
      await request(app.getHttpServer()).post('/v1/feedback').set('Authorization', `Bearer ${t}`).send({ kind: 'crash', message: `boom ${i}` }).expect(204);
    }
    await request(app.getHttpServer()).post('/v1/feedback').set('Authorization', `Bearer ${t}`).send({ kind: 'crash', message: 'boom' }).expect(429);
    now = new Date(now.getTime() + 3_700_000);
    await request(app.getHttpServer()).post('/v1/feedback').set('Authorization', `Bearer ${t}`).send({ kind: 'crash', message: 'boom' }).expect(204);
  });
});

describe(`closing the loop on feedback (${DB_URL ? 'postgres' : 'memory'})`, () => {
  const server = () => app.getHttpServer();
  it('shows the tester the team status and note, tells them, and takes one reply', async () => {
    const t = await token('loop-tester');
    const other = await token('loop-other');
    const admin = await token('loop-staff', true);
    await request(server()).post('/v1/feedback').set('Authorization', `Bearer ${t}`).send({ kind: 'idea', message: `Dark mode please ${RUN}` }).expect(204);
    await request(server()).post('/v1/feedback').set('Authorization', `Bearer ${t}`).send({ kind: 'crash', message: `boom ${RUN}` }).expect(204);

    // The tester sees their feedback (not crash reports) as Received.
    let mine = (await request(server()).get('/v1/feedback/mine').set('Authorization', `Bearer ${t}`).expect(200)).body;
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ kind: 'idea', status: 'received' });
    expect(mine[0].app).toBeUndefined();
    const id = mine[0].id as string;
    expect((await request(server()).get('/v1/feedback/mine').set('Authorization', `Bearer ${other}`).expect(200)).body).toEqual([]);

    // No reply before the team has written a note.
    await request(server()).post(`/v1/feedback/${id}/reply`).set('Authorization', `Bearer ${t}`).send({ message: 'hello' }).expect(409);

    // Staff set it to Planned with a note; the tester is notified once.
    const before = notifier.sent.length;
    const set = (body: object, who = admin) => request(server()).put(`/v1/admin/feedback/${id}/status`).set('Authorization', `Bearer ${who}`).send(body);
    const entry = (await set({ status: 'planned', note: '  Coming in January.  ' }).expect(200)).body;
    expect(entry).toMatchObject({ status: 'planned', note: 'Coming in January.' });
    await set({ status: 'planned', note: 'Coming in January.' }).expect(200); // nothing changed: no second alert
    const alerts = notifier.sent.slice(before).filter((n) => n.type === 'feedbackUpdated');
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({ feedbackId: id, status: 'planned' });

    mine = (await request(server()).get('/v1/feedback/mine').set('Authorization', `Bearer ${t}`).expect(200)).body;
    expect(mine[0]).toMatchObject({ status: 'planned', note: 'Coming in January.' });
    expect(mine[0].statusAt).toBe(now.toISOString());

    // One reply, only by the tester who wrote it.
    await request(server()).post(`/v1/feedback/${id}/reply`).set('Authorization', `Bearer ${other}`).send({ message: 'me too' }).expect(404);
    const replied = (await request(server()).post(`/v1/feedback/${id}/reply`).set('Authorization', `Bearer ${t}`).send({ message: 'Also for PDFs' }).expect(200)).body;
    expect(replied.reply).toBe('Also for PDFs');
    await request(server()).post(`/v1/feedback/${id}/reply`).set('Authorization', `Bearer ${t}`).send({ message: 'again' }).expect(409);
    const staffView = (await request(server()).get('/v1/admin/feedback').set('Authorization', `Bearer ${admin}`).expect(200)).body.find((f: { id: string }) => f.id === id);
    expect(staffView).toMatchObject({ status: 'planned', note: 'Coming in January.', reply: 'Also for PDFs' });

    // Shipped tells them again.
    await set({ status: 'shipped', note: 'In this update.' }).expect(200);
    expect(notifier.sent.filter((n) => n.type === 'feedbackUpdated' && n.feedbackId === id && n.status === 'shipped')).toHaveLength(1);
  });

  it('refuses bad statuses, non-staff, and unknown feedback', async () => {
    const t = await token('loop-tester3');
    const admin = await token('loop-staff3', true);
    await request(server()).post('/v1/feedback').set('Authorization', `Bearer ${t}`).send({ kind: 'problem', message: 'x y z' }).expect(204);
    const [f] = (await request(server()).get('/v1/feedback/mine').set('Authorization', `Bearer ${t}`).expect(200)).body;
    await request(server()).put(`/v1/admin/feedback/${f.id}/status`).set('Authorization', `Bearer ${t}`).send({ status: 'planned' }).expect(403);
    await request(server()).put(`/v1/admin/feedback/${f.id}/status`).set('Authorization', `Bearer ${admin}`).send({ status: 'done' }).expect(400);
    await request(server()).put(`/v1/admin/feedback/${randomUUID()}/status`).set('Authorization', `Bearer ${admin}`).send({ status: 'planned' }).expect(404);
    await request(server()).post(`/v1/feedback/${f.id}/reply`).set('Authorization', `Bearer ${t}`).send({ message: '' }).expect(400);
  });
});

describe('staff feedback page', () => {
  let pageApp: INestApplication;
  beforeAll(async () => {
    const mod = await Test.createTestingModule({
      imports: [
        AppModule.create({
          config: { ...config, auth: { mode: 'dev', secret: 'x'.repeat(32), issuer: 'test', audience: 'test-api', testAccessCode: null, adminAccessCode: 'staff-code-0123456789' } },
          store,
          blobs: new MemoryBlobStorage(),
          clock: () => now,
        }),
      ],
    }).compile();
    pageApp = mod.createNestApplication({ logger: false });
    await pageApp.init();
  });
  afterAll(async () => pageApp?.close());

  it('serves the page with a strict policy, and lists feedback only for the admin code', async () => {
    const page = await request(pageApp.getHttpServer()).get('/admin/feedback').expect(200);
    expect(page.headers['content-security-policy']).toContain("script-src 'self'");
    expect(page.text).toContain('/admin/feedback/page.js');
    await request(pageApp.getHttpServer()).get('/admin/feedback/page.js').expect(200);
    await request(pageApp.getHttpServer()).post('/admin/feedback/list').set('x-admin-code', 'nope').expect(401);
    const list = (await request(pageApp.getHttpServer()).post('/admin/feedback/list').set('x-admin-code', 'staff-code-0123456789').expect(200)).body;
    expect(list.some((f: { kind: string }) => f.kind === 'crash')).toBe(true);
    const fb = list.find((f: { kind: string }) => f.kind !== 'crash');
    await request(pageApp.getHttpServer()).post(`/admin/feedback/${fb.id}/status`).set('x-admin-code', 'nope').send({ status: 'planned' }).expect(401);
    const saved = (
      await request(pageApp.getHttpServer())
        .post(`/admin/feedback/${fb.id}/status`)
        .set('x-admin-code', 'staff-code-0123456789')
        .send({ status: 'not_now', note: 'Not for the first version.' })
        .expect(200)
    ).body;
    expect(saved).toMatchObject({ id: fb.id, status: 'not_now', note: 'Not for the first version.' });
  });

  it('locks out after 10 wrong codes', async () => {
    for (let i = 0; i < 10; i++) await request(pageApp.getHttpServer()).post('/admin/feedback/list').set('x-admin-code', 'x').expect(401);
    await request(pageApp.getHttpServer()).post('/admin/feedback/list').set('x-admin-code', 'staff-code-0123456789').expect(429);
  });

  it('does not exist on a server without an admin code', async () => {
    await request(app.getHttpServer()).get('/admin/feedback').expect(404);
  });
});
