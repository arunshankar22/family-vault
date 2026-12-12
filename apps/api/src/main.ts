import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { loadConfig } from './config.js';
import { LocalDiskBlobStorage, PostgresBlobStorage, type BlobStorage } from './store/blob-storage.js';
import { MemoryStore } from './store/memory.store.js';
import { PostgresStore } from './store/postgres.store.js';

async function main() {
  const config = loadConfig();
  const store = config.databaseUrl ? await PostgresStore.connect(config.databaseUrl) : new MemoryStore();
  let blobs: BlobStorage = new LocalDiskBlobStorage(config.storageDir);
  if (config.blobStore === 'postgres') {
    if (!(store instanceof PostgresStore) || !store.poolForAdapters) throw new Error('BLOB_STORE=postgres needs DATABASE_URL');
    blobs = new PostgresBlobStorage(store.poolForAdapters);
  }
  if (!config.databaseUrl) console.warn('DATABASE_URL not set: using the in-memory store. Data is lost on restart.');

  const app = await NestFactory.create<NestExpressApplication>(
    AppModule.create({ config, store, blobs }),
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
