import { Controller, Get, Inject } from '@nestjs/common';
import { Public } from '../auth/auth.js';
import { CONFIG, type AppConfig } from '../config.js';
import { STORE, type Store } from '../store/store.js';

/** Liveness and database check for the hosting platform. Reveals nothing about users. */
@Controller('health')
export class HealthController {
  constructor(
    @Inject(STORE) private readonly store: Store,
    @Inject(CONFIG) private readonly config: AppConfig,
  ) {}

  @Get()
  @Public()
  async health() {
    await this.store.transaction(async () => undefined);
    // Which kind of file storage is active, so a deploy can be checked. Never the bucket name or keys.
    const storage = this.config.blobStore === 's3' ? 'bucket' : this.config.blobStore === 'postgres' ? 'database' : 'disk';
    return { status: 'ok', storage };
  }
}
