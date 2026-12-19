import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { LogNotifier } from './domain/notifier.js';
import { PushNotifier } from './domain/push-notifier.js';
import { loadConfig } from './config.js';
import {
  FallbackBlobStorage,
  LocalDiskBlobStorage,
  PostgresBlobStorage,
  S3BlobStorage,
  type BlobStorageWithDirect,
} from './store/blob-storage.js';
import { MemoryStore } from './store/memory.store.js';
import { PostgresStore } from './store/postgres.store.js';

async function main() {
  const config = loadConfig();
  const store = config.databaseUrl ? await PostgresStore.connect(config.databaseUrl) : new MemoryStore();
  let blobs: BlobStorageWithDirect = new LocalDiskBlobStorage(config.storageDir);
  const pool = store instanceof PostgresStore ? store.poolForAdapters : null;
  if (config.blobStore === 'postgres') {
    if (!pool) throw new Error('BLOB_STORE=postgres needs DATABASE_URL');
    blobs = new PostgresBlobStorage(pool);
  } else if (config.blobStore === 's3') {
    const s3 = new S3BlobStorage(config.s3!);
    // Files saved in the database before the switch stay readable.
    blobs = pool ? new FallbackBlobStorage(s3, new PostgresBlobStorage(pool)) : s3;
    console.log(`Encrypted files go to object storage bucket ${config.s3!.bucket}`);
  }
  if (!config.databaseUrl) console.warn('DATABASE_URL not set: using the in-memory store. Data is lost on restart.');

  const app = await NestFactory.create<NestExpressApplication>(
    // PUSH=off keeps alerts in the log only (for example on a laptop without internet).
    AppModule.create({ config, store, blobs, notifier: process.env.PUSH === 'off' ? new LogNotifier() : new PushNotifier(new LogNotifier(), store) }),
    { bodyParser: false },
  );
  // Encrypted files arrive as base64 JSON; allow a little over the file limit.
  app.useBodyParser('json', { limit: Math.ceil(config.maxFileBytes * 1.5) });
  app.enableShutdownHooks();
  // Behind the host's proxy (Fly, App Runner, Cloud Run): trust its X-Forwarded-* headers.
  app.set('trust proxy', 1);
  await app.listen(config.port, '0.0.0.0');
  console.log(`FamilyVault API on http://localhost:${config.port} (auth: ${config.auth.mode})`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
