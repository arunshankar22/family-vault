import { Body, ConflictException, Controller, Get, HttpCode, HttpException, HttpStatus, Inject, Logger, NotFoundException, Param, ParseIntPipe, ParseUUIDPipe, Post, Put, Res } from '@nestjs/common';
import type { Response } from 'express';
import { randomUUID } from 'node:crypto';
import type { FeedbackEntry, FeedbackReply, FeedbackRequest, FeedbackStatusUpdate, MyFeedback } from '@familyvault/contract';
import { CurrentUser, RequireScopes, type AuthUser } from '../auth/auth.js';
import { ContractBody } from '../contract/validation.js';
import { CLOCK, type Clock } from '../domain/vault.service.js';
import { FeedbackService, cleanPictures, staffEntry, testerEntry } from '../domain/feedback.service.js';
import { STORE, type Store } from '../store/store.js';

/** At most this many reports per account per hour, so a crash loop cannot flood the table. */
const PER_HOUR = 30;
const uuid = new ParseUUIDPipe({ version: '4' });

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
    @Inject(FeedbackService) private readonly feedback: FeedbackService,
  ) {}

  @Post('feedback')
  @HttpCode(204)
  @RequireScopes('vault.read')
  async send(@CurrentUser() user: AuthUser, @Body(new ContractBody('FeedbackRequest')) body: FeedbackRequest): Promise<void> {
    const now = this.now();
    if ((await this.store.countFeedbackSince(user.id, new Date(now.getTime() - 3600_000))) >= PER_HOUR) {
      throw new HttpException('Thanks, we have plenty from you for now. Try again in an hour.', HttpStatus.TOO_MANY_REQUESTS);
    }
    const pictures = cleanPictures(body.kind, body.pictures);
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
      status: 'received',
      teamNote: null,
      statusAt: null,
      testerReply: null,
      testerReplyAt: null,
      pictureCount: pictures.length,
    }, pictures);
    // Only the kind and where, so `fly logs` shows reports arriving without repeating the text.
    this.log.log(
      `${body.kind} from ${user.id.slice(0, 8)} on ${body.screen ?? '?'} (${app.platform ?? '?'} ${app.version ?? ''})${pictures.length ? ` with ${pictures.length} picture(s)` : ''}`,
    );
  }

  /** The tester's own feedback with the team's status and note, so they can see they were heard. */
  @Get('feedback/mine')
  @RequireScopes('vault.read')
  async mine(@CurrentUser() user: AuthUser): Promise<MyFeedback[]> {
    return (await this.store.listFeedbackForUser(user.id, 100)).map(testerEntry);
  }

  /** One reply under the team's note, so a tester can clarify without it becoming a chat. */
  @Post('feedback/:feedbackId/reply')
  @HttpCode(200)
  @RequireScopes('vault.read')
  async reply(
    @CurrentUser() user: AuthUser,
    @Param('feedbackId', uuid) id: string,
    @Body(new ContractBody('FeedbackReply')) body: FeedbackReply,
  ): Promise<MyFeedback> {
    const f = await this.store.getFeedback(id);
    if (!f || f.userId !== user.id || f.kind === 'crash') throw new NotFoundException('No such feedback.');
    if (!f.teamNote) throw new ConflictException('You can reply once the team has written a note.');
    const text = body.message.trim();
    if (!text) throw new HttpException('Write a reply first.', HttpStatus.BAD_REQUEST);
    if (!(await this.store.setFeedbackReply(id, text, this.now()))) throw new ConflictException('You have already replied to this note.');
    this.log.log(`reply from ${user.id.slice(0, 8)} on feedback ${id.slice(0, 8)}`);
    return testerEntry((await this.store.getFeedback(id))!);
  }

  @Get('admin/feedback')
  @RequireScopes('admin.verify')
  async list(): Promise<FeedbackEntry[]> {
    return (await this.store.listFeedback(200)).map(staffEntry);
  }

  @Get('admin/feedback/:feedbackId/pictures/:n')
  @RequireScopes('admin.verify')
  async picture(@Param('feedbackId', uuid) id: string, @Param('n', ParseIntPipe) n: number, @Res() res: Response) {
    await sendPicture(this.store, id, n, res);
  }

  @Put('admin/feedback/:feedbackId/status')
  @RequireScopes('admin.verify')
  async setStatus(
    @Param('feedbackId', uuid) id: string,
    @Body(new ContractBody('FeedbackStatusUpdate')) body: FeedbackStatusUpdate,
  ): Promise<FeedbackEntry> {
    return staffEntry(await this.feedback.setStatus(id, body));
  }
}

/** Sends a stored feedback picture with headers that stop the browser treating it as anything else. */
export async function sendPicture(store: Store, id: string, n: number, res: Response) {
  const p = n >= 0 && n < 3 ? await store.getFeedbackPicture(id, n) : null;
  if (!p) throw new NotFoundException('No such picture.');
  res.setHeader('Content-Type', p.type);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'");
  res.send(Buffer.from(p.bytes));
}
