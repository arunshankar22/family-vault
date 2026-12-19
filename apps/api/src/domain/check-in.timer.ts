import { Inject, Injectable, Logger, type OnApplicationBootstrap, type OnApplicationShutdown } from '@nestjs/common';
import { CONFIG, type AppConfig } from '../config.js';
import { VaultService } from './vault.service.js';

/** Looks for missed check-ins on a timer. Safe to run twice: each cycle is marked once reminded or alerted. */
@Injectable()
export class CheckInTimer implements OnApplicationBootstrap, OnApplicationShutdown {
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private readonly log = new Logger('CheckIn');

  constructor(
    @Inject(VaultService) private readonly svc: VaultService,
    @Inject(CONFIG) private readonly config: AppConfig,
  ) {}

  onApplicationBootstrap() {
    const every = this.config.checkIn.sweepSeconds;
    if (every > 0) this.timer = setInterval(() => void this.tick(), every * 1000);
  }

  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
  }

  private async tick() {
    if (this.running) return;
    this.running = true;
    try {
      const { reminded, alerted } = await this.svc.sweepCheckIns();
      if (reminded || alerted) this.log.log(`reminded ${reminded} Keeper(s), alerted family on ${alerted} vault(s)`);
    } catch (e) {
      this.log.error(`check-in sweep failed: ${(e as Error).message}`);
    } finally {
      this.running = false;
    }
  }
}
