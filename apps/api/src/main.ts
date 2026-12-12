import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { loadConfig } from './config.js';
import { LocalDiskBlobStorage } from './store/blob-storage.js';
import { MemoryStore } from './store/memory.store.js';
import { PostgresStore } from './store/postgres.store.js';

async function main() {
  const config = loadConfig();
  const store = config.databaseUrl ? await PostgresStore.connect(config.databaseUrl) : new MemoryStore();
  if (!config.databaseUrl) console.warn('DATABASE_URL not set: using the in-memory store. Data is lost on restart.');

  const app = await NestFactory.create<NestExpressApplication>(
    AppModule.create({ config, store, blobs: new LocalDiskBlobStorage(config.storageDir) }),
    { bodyParser: false },
  );
  // Encrypted files arrive as base64 JSON; allow a little over the file limit.
  app.useBodyParser('json', { limit: Math.ceil(config.maxFileBytes * 1.5) });
  app.enableShutdownHooks();
  await app.listen(config.port);
  console.log(`FamilyVault API on http://localhost:${config.port} (auth: ${config.auth.mode})`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
