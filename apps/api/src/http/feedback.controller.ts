import { Body, Controller, Get, HttpCode, HttpException, HttpStatus, Inject, Logger, Post } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { FeedbackEntry, FeedbackRequest } from '@familyvault/contract';
import { CurrentUser, RequireScopes, type AuthUser } from '../auth/auth.js';
import { ContractBody } from '../contract/validation.js';
import { CLOCK, type Clock } from '../domain/vault.service.js';
import { STORE, type Store } from '../store/store.js';

/** At most this many reports per account per hour, so a crash loop cannot flood the table. */
const PER_HOUR = 30;

/**
 * Tester feedback and app crash reports for the usability test. The text is what the tester
 * typed (or an error name and stack the phone already scrubbed), never vault contents, so it is
 * stored as it is. Read it with `npm run admin -w @familyvault/api -- feedback`.
 */
@Controller('v1')
export class FeedbackController {
  private readonly log = new Logger('Feedback');

  constructor(
    @Inject(STORE) private readonly store: Store,
    @Inject(CLOCK) private readonly now: Clock,
  ) {}

  @Post('feedback')
  @HttpCode(204)
  @RequireScopes('vault.read')
  async send(@CurrentUser() user: AuthUser, @Body(new ContractBody('FeedbackRequest')) body: FeedbackRequest): Promise<void> {
    const now = this.now();
    if ((await this.store.countFeedbackSince(user.id, new Date(now.getTime() - 3600_000))) >= PER_HOUR) {
      throw new HttpException('Thanks, we have plenty from you for now. Try again in an hour.', HttpStatus.TOO_MANY_REQUESTS);
    }
    const app = Object.fromEntries(Object.entries(body.app ?? {}).filter(([, v]) => typeof v === 'string')) as Record<string, string>;
    await this.store.addFeedback({
      id: randomUUID(),
      userId: user.id,
      kind: body.kind,
      message: body.message,
      screen: body.screen ?? null,
      detail: body.detail ?? null,
      app,
      createdAt: now,
    });
    // Only the kind and where, so `fly logs` shows reports arriving without repeating the text.
    this.log.log(`${body.kind} from ${user.id.slice(0, 8)} on ${body.screen ?? '?'} (${app.platform ?? '?'} ${app.version ?? ''})`);
  }

  @Get('admin/feedback')
  @RequireScopes('admin.verify')
  async list(): Promise<FeedbackEntry[]> {
    const rows = await this.store.listFeedback(200);
    return rows.map((f) => ({
      id: f.id,
      kind: f.kind,
      message: f.message,
      ...(f.screen ? { screen: f.screen } : {}),
      ...(f.detail ? { detail: f.detail } : {}),
      app: f.app,
      ...(f.userId ? { account: f.userId.slice(0, 8) } : {}),
      createdAt: f.createdAt.toISOString(),
    }));
  }
}
