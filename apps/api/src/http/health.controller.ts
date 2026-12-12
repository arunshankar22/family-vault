import { Controller, Get, Inject } from '@nestjs/common';
import { Public } from '../auth/auth.js';
import { STORE, type Store } from '../store/store.js';

/** Liveness and database check for the hosting platform. Reveals nothing about users. */
@Controller('health')
export class HealthController {
  constructor(@Inject(STORE) private readonly store: Store) {}

  @Get()
  @Public()
  async health() {
    await this.store.transaction(async () => undefined);
    return { status: 'ok' };
  }
}
