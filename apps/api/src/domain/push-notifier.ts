import { Logger } from '@nestjs/common';
import type { Store } from '../store/store.js';
import type { Notifier } from './notifier.js';

type Send = (messages: PushMessage[]) => Promise<PushTicket[]>;
export interface PushMessage {
  to: string;
  title: string;
  body: string;
  sound: 'default';
  priority: 'high';
}
export interface PushTicket {
  status: 'ok' | 'error';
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
  ) {}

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

  /** Never fails the caller: a missed push must not undo an emergency request. */
  private async push(userId: string, title: string, body: string) {
    try {
      const tokens = await this.store.listPushTokens(userId);
      if (!tokens.length) return;
      const tickets = await this.send(tokens.map((to) => ({ to, title, body, sound: 'default', priority: 'high' })));
      for (const [i, t] of tickets.entries()) {
        if (t.status === 'error' && t.details?.error === 'DeviceNotRegistered') await this.store.deletePushToken(tokens[i]);
      }
    } catch (err) {
      this.log.warn(`push to ${userId} failed: ${(err as Error).message}`);
    }
  }
}
