import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { BadRequestException } from '@nestjs/common';
import {
  FEEDBACK_PICTURES_MAX,
  FEEDBACK_PICTURES_TOTAL_BYTES,
  FEEDBACK_PICTURE_MAX_BYTES,
  stripPictureMetadata,
  type FeedbackEntry,
  type FeedbackPicture as PictureUpload,
  type FeedbackStatusUpdate,
  type MyFeedback,
} from '@familyvault/contract';
import { NOTIFIER, type Notifier } from './notifier.js';
import { CLOCK, type Clock } from './vault.service.js';
import { STORE, type FeedbackPicture, type FeedbackRecord, type Store } from '../store/store.js';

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

const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;

/**
 * Checks the pictures a tester attached and removes their metadata (EXIF location and the like),
 * whatever the phone already did. Only real JPEG and PNG files, within the size limits.
 */
export function cleanPictures(kind: string, uploads: PictureUpload[] | undefined): FeedbackPicture[] {
  if (!uploads?.length) return [];
  if (kind === 'crash') throw new BadRequestException('Crash reports cannot have pictures.');
  if (uploads.length > FEEDBACK_PICTURES_MAX) throw new BadRequestException(`At most ${FEEDBACK_PICTURES_MAX} pictures.`);
  let total = 0;
  return uploads.map((u) => {
    if (!BASE64.test(u.data)) throw new BadRequestException('A picture could not be read.');
    const raw = new Uint8Array(Buffer.from(u.data, 'base64'));
    if (raw.length > FEEDBACK_PICTURE_MAX_BYTES) throw new BadRequestException('A picture is over 3 MB.');
    const clean = stripPictureMetadata(raw);
    if (!clean) throw new BadRequestException('Pictures must be JPEG or PNG images.');
    total += clean.bytes.length;
    if (total > FEEDBACK_PICTURES_TOTAL_BYTES) throw new BadRequestException('The pictures are over 5 MB together.');
    return { type: clean.type, bytes: clean.bytes };
  });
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
    ...(f.pictureCount ? { pictures: f.pictureCount } : {}),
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
    ...(f.pictureCount ? { pictures: f.pictureCount } : {}),
  };
}
