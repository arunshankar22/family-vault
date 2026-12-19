import { Logger } from '@nestjs/common';
import type { Store } from '../store/store.js';
import type { Notifier, PushTestResult } from './notifier.js';

type Send = (messages: PushMessage[]) => Promise<PushTicket[]>;
type Receipts = (ids: string[]) => Promise<Record<string, PushTicket>>;
export interface PushMessage {
  to: string;
  title: string;
  body: string;
  sound: 'default';
  priority: 'high';
  /** Android: the app's "Family alerts" channel (created by the app). */
  channelId: 'default';
  /** Read by the app when the notification is tapped, for example { open: '/my-feedback' }. */
  data?: Record<string, string>;
}
export interface PushTicket {
  status: 'ok' | 'error';
  id?: string;
  message?: string;
  details?: { error?: string };
}

/** Expo's push service (it forwards to Apple and Google). */
export const expoSend: Send = async (messages) => {
  const res = await fetch('https://exp.host/--/api/v2/push/send', {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify(messages),
  });
  if (!res.ok) throw new Error(`Expo push answered ${res.status}`);
  return ((await res.json()) as { data: PushTicket[] }).data ?? [];
};

/** What Apple or Google said about pushes Expo accepted (ready a few seconds after sending). */
export const expoReceipts: Receipts = async (ids) => {
  const res = await fetch('https://exp.host/--/api/v2/push/getReceipts', {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ ids }),
  });
  if (!res.ok) throw new Error(`Expo receipts answered ${res.status}`);
  return ((await res.json()) as { data: Record<string, PushTicket> }).data ?? {};
};

/**
 * Sends phone notifications on top of another notifier (which logs). The words are generic on purpose:
 * the server knows no names or vault content, and a lock screen should not reveal anything private.
 */
export class PushNotifier implements Notifier {
  private readonly log = new Logger('Push');

  constructor(
    private readonly inner: Notifier,
    private readonly store: Store,
    private readonly send: Send = expoSend,
    private readonly receipts: Receipts = expoReceipts,
    private readonly receiptDelayMs = 3000,
  ) {}

  async testPush(userId: string): Promise<PushTestResult> {
    const tokens = await this.store.listPushTokens(userId);
    if (!tokens.length) return { phones: 0, results: [] };
    let tickets: PushTicket[];
    try {
      tickets = await this.send(tokens.map((to) => ({ to, title: 'FamilyVault test', body: 'Alerts reach this phone.', sound: 'default', priority: 'high', channelId: 'default' })));
    } catch (err) {
      return { phones: tokens.length, results: [{ status: 'error', error: 'PushServiceUnreachable', message: (err as Error).message }] };
    }
    const ids = tickets.map((t) => t.id).filter((x): x is string => !!x);
    let receipts: Record<string, PushTicket> = {};
    if (ids.length) {
      await new Promise((r) => setTimeout(r, this.receiptDelayMs));
      receipts = await this.receipts(ids).catch(() => ({}));
    }
    const results = tickets.map((t, i) => {
      if (t.status === 'error') return { status: 'error' as const, error: t.details?.error ?? 'Error', message: t.message };
      const r = t.id ? receipts[t.id] : undefined;
      if (r?.status === 'error') return { status: 'error' as const, error: r.details?.error ?? 'Error', message: r.message };
      return { status: r ? ('delivered-to-provider' as const) : ('accepted' as const) };
    });
    await this.forgetGone(tokens, tickets);
    this.log.log(`test push to ${userId}: ${JSON.stringify(results)}`);
    return { phones: tokens.length, results };
  }

  private async forgetGone(tokens: string[], tickets: PushTicket[]) {
    for (const [i, t] of tickets.entries()) {
      if (t.status === 'error' && t.details?.error === 'DeviceNotRegistered') await this.store.deletePushToken(tokens[i]);
    }
  }

  async emergencyRequested(e: { vaultId: string; ownerId: string; requestId: string; waitUntil: Date }) {
    await this.inner.emergencyRequested(e);
    await this.push(e.ownerId, 'Emergency access has started', 'Open FamilyVault. If you are OK, you can stop it.');
  }
  async emergencyCancelled(e: { vaultId: string; nomineeUserId: string | null; requestId: string }) {
    await this.inner.emergencyCancelled(e);
    if (e.nomineeUserId) await this.push(e.nomineeUserId, 'Emergency access was stopped', 'Open FamilyVault for details.');
  }
  async checkInMissed(e: { vaultId: string; ownerId: string; alertAt: Date }) {
    await this.inner.checkInMissed(e);
    await this.push(e.ownerId, 'Please check in', 'You have missed a check-in. Open FamilyVault to let your family know you are OK.');
  }
  async inactivityAlert(e: { vaultId: string; nomineeUserId: string; requestId: string }) {
    await this.inner.inactivityAlert(e);
    await this.push(e.nomineeUserId, 'A family member has not checked in', 'Open FamilyVault to see what to do next.');
  }

  async feedbackUpdated(e: { userId: string; feedbackId: string; status: string }) {
    await this.inner.feedbackUpdated(e);
    const title = e.status === 'shipped' ? 'Your feedback is in the app' : 'The FamilyVault team replied';
    await this.push(e.userId, title, 'Open FamilyVault to see what we did with your feedback.', { open: '/my-feedback' });
  }

  /** Never fails the caller: a missed push must not undo an emergency request. */
  private async push(userId: string, title: string, body: string, data?: Record<string, string>) {
    try {
      const tokens = await this.store.listPushTokens(userId);
      if (!tokens.length) {
        this.log.log(`"${title}" to ${userId}: no phone registered`);
        return;
      }
      const tickets = await this.send(tokens.map((to) => ({ to, title, body, sound: 'default', priority: 'high', channelId: 'default', ...(data ? { data } : {}) })));
      const summary = tickets.map((t) => (t.status === 'ok' ? 'ok' : (t.details?.error ?? t.message ?? 'error'))).join(', ');
      this.log.log(`"${title}" to ${userId}: ${tokens.length} phone(s): ${summary}`);
      await this.forgetGone(tokens, tickets);
    } catch (err) {
      this.log.warn(`push to ${userId} failed: ${(err as Error).message}`);
    }
  }
}
