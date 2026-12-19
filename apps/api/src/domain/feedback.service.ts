import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { FeedbackEntry, FeedbackStatusUpdate, MyFeedback } from '@familyvault/contract';
import { NOTIFIER, type Notifier } from './notifier.js';
import { CLOCK, type Clock } from './vault.service.js';
import { STORE, type FeedbackRecord, type Store } from '../store/store.js';

/**
 * Closing the loop on tester feedback: the team sets a status (received, planned, shipped, not right now)
 * with a short note, and the tester sees it in the app and gets a notification. Used by the API and the
 * staff browser page.
 */
@Injectable()
export class FeedbackService {
  constructor(
    @Inject(STORE) private readonly store: Store,
    @Inject(NOTIFIER) private readonly notifier: Notifier,
    @Inject(CLOCK) private readonly now: Clock,
  ) {}

  async setStatus(id: string, update: FeedbackStatusUpdate): Promise<FeedbackRecord> {
    const before = await this.store.getFeedback(id);
    if (!before) throw new NotFoundException('No such feedback.');
    const note = update.note?.trim() || null;
    if (before.status === update.status && before.teamNote === note) return before;
    await this.store.setFeedbackStatus(id, update.status, note, this.now());
    // Crash reports are not shown to testers, and going back to "received" with no note says nothing new.
    const worthTelling = before.kind !== 'crash' && before.userId && (update.status !== 'received' || note);
    if (worthTelling) await this.notifier.feedbackUpdated({ userId: before.userId!, feedbackId: id, status: update.status });
    return (await this.store.getFeedback(id))!;
  }
}

/** The staff view of one report. */
export function staffEntry(f: FeedbackRecord): FeedbackEntry {
  return {
    id: f.id,
    kind: f.kind,
    message: f.message,
    ...(f.screen ? { screen: f.screen } : {}),
    ...(f.detail ? { detail: f.detail } : {}),
    app: f.app,
    ...(f.userId ? { account: f.userId.slice(0, 8) } : {}),
    createdAt: f.createdAt.toISOString(),
    status: f.status,
    ...(f.teamNote ? { note: f.teamNote } : {}),
    ...(f.statusAt ? { statusAt: f.statusAt.toISOString() } : {}),
    ...(f.testerReply ? { reply: f.testerReply } : {}),
    ...(f.testerReplyAt ? { replyAt: f.testerReplyAt.toISOString() } : {}),
  };
}

/** The tester's view of their own feedback: no app details, screen or account id. */
export function testerEntry(f: FeedbackRecord): MyFeedback {
  return {
    id: f.id,
    kind: f.kind as MyFeedback['kind'],
    message: f.message,
    createdAt: f.createdAt.toISOString(),
    status: f.status,
    ...(f.teamNote ? { note: f.teamNote } : {}),
    ...(f.statusAt ? { statusAt: f.statusAt.toISOString() } : {}),
    ...(f.testerReply ? { reply: f.testerReply } : {}),
    ...(f.testerReplyAt ? { replyAt: f.testerReplyAt.toISOString() } : {}),
  };
}
