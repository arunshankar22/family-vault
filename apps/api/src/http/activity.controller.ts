import { BadRequestException, Body, Controller, HttpCode, HttpException, HttpStatus, Inject, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import type { ActivityRequest, InstallPing } from '@familyvault/contract';
import { CurrentUser, Public, RequireScopes, type AuthUser } from '../auth/auth.js';
import { ContractBody } from '../contract/validation.js';
import { ActivityRejected, ActivityService } from '../domain/activity.service.js';

const HOUR = 3600_000;
/** Batches per account per hour (the app sends one every 30 seconds at most while in use). */
const BATCHES_PER_HOUR = 200;
/** First-launch pings per address per hour. */
const INSTALLS_PER_HOUR = 30;

/** Counts calls per key in a rolling hour, kept in memory (one test server). */
class HourlyLimit {
  private readonly hits = new Map<string, { n: number; since: number }>();
  constructor(private readonly max: number) {}
  take(key: string): boolean {
    const now = Date.now();
    if (this.hits.size > 10_000) for (const [k, v] of this.hits) if (now - v.since > HOUR) this.hits.delete(k);
    const cur = this.hits.get(key);
    const h = cur && now - cur.since <= HOUR ? cur : { n: 0, since: now };
    h.n++;
    this.hits.set(key, h);
    return h.n <= this.max;
  }
}

/** Usage events from the app for the staff Activity page. See ActivityService for what is (and isn't) kept. */
@Controller()
export class ActivityController {
  private readonly batches = new HourlyLimit(BATCHES_PER_HOUR);
  private readonly installs = new HourlyLimit(INSTALLS_PER_HOUR);

  constructor(@Inject(ActivityService) private readonly activity: ActivityService) {}

  @Post('v1/activity')
  @HttpCode(204)
  @RequireScopes('vault.read')
  async send(@CurrentUser() user: AuthUser, @Body(new ContractBody('ActivityRequest')) body: ActivityRequest): Promise<void> {
    if (!this.batches.take(user.id)) throw new HttpException('Too much activity from this account. Try again later.', HttpStatus.TOO_MANY_REQUESTS);
    try {
      await this.activity.record(user.id, body);
    } catch (e) {
      if (e instanceof ActivityRejected) throw new BadRequestException(e.message);
      throw e;
    }
  }

  @Post('public/activity/install')
  @HttpCode(204)
  @Public()
  async install(@Req() req: Request, @Body(new ContractBody('InstallPing')) body: InstallPing): Promise<void> {
    const who = req.header('fly-client-ip') ?? req.ip ?? 'unknown';
    if (!this.installs.take(who)) throw new HttpException('Too many installs from this address.', HttpStatus.TOO_MANY_REQUESTS);
    await this.activity.install(body);
  }
}
