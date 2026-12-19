/**
 * Outbound notifications (push, SMS, email). Messages never include vault content
 * or the app's purpose beyond what the recipient already knows.
 * The prototype logs them; real channels come with the MVP.
 */
export interface Notifier {
  emergencyRequested(event: { vaultId: string; ownerId: string; requestId: string; waitUntil: Date }): Promise<void>;
  emergencyCancelled(event: { vaultId: string; nomineeUserId: string | null; requestId: string }): Promise<void>;
  /** The Keeper missed a check-in: remind them before anyone else is told. */
  checkInMissed(event: { vaultId: string; ownerId: string; alertAt: Date }): Promise<void>;
  /** The grace period passed: tell a nominee that an emergency request was started for them. */
  inactivityAlert(event: { vaultId: string; nomineeUserId: string; requestId: string }): Promise<void>;
  /** The team changed the status of, or wrote a note on, this tester's feedback. */
  feedbackUpdated(event: { userId: string; feedbackId: string; status: string }): Promise<void>;
  /** Sends a test alert to this person's phones and reports what the push service said. */
  testPush(userId: string): Promise<PushTestResult>;
}

export interface PushTestResult {
  phones: number;
  results: Array<{ status: 'delivered-to-provider' | 'accepted' | 'error'; error?: string; message?: string }>;
}

export const NOTIFIER = Symbol('Notifier');

export class LogNotifier implements Notifier {
  readonly sent: Array<{ type: string; [k: string]: unknown }> = [];
  async emergencyRequested(e: { vaultId: string; ownerId: string; requestId: string; waitUntil: Date }) {
    this.sent.push({ type: 'emergencyRequested', ...e });
    console.log(`[notify] owner ${e.ownerId}: access requested on vault ${e.vaultId}; can cancel until ${e.waitUntil.toISOString()}`);
  }
  async emergencyCancelled(e: { vaultId: string; nomineeUserId: string | null; requestId: string }) {
    this.sent.push({ type: 'emergencyCancelled', ...e });
    console.log(`[notify] nominee ${e.nomineeUserId}: request ${e.requestId} was cancelled by the Keeper`);
  }
  async checkInMissed(e: { vaultId: string; ownerId: string; alertAt: Date }) {
    this.sent.push({ type: 'checkInMissed', ...e });
    console.log(`[notify] owner ${e.ownerId}: check-in missed on vault ${e.vaultId}; family will be alerted at ${e.alertAt.toISOString()}`);
  }
  async inactivityAlert(e: { vaultId: string; nomineeUserId: string; requestId: string }) {
    this.sent.push({ type: 'inactivityAlert', ...e });
    console.log(`[notify] nominee ${e.nomineeUserId}: the Keeper of vault ${e.vaultId} has not checked in; request ${e.requestId} started`);
  }
  async feedbackUpdated(e: { userId: string; feedbackId: string; status: string }) {
    this.sent.push({ type: 'feedbackUpdated', ...e });
    console.log(`[notify] tester ${e.userId}: feedback ${e.feedbackId} is now ${e.status}`);
  }
  async testPush(): Promise<PushTestResult> {
    return { phones: 0, results: [{ status: 'error', error: 'PushOff', message: 'This server only logs alerts (PUSH=off).' }] };
  }
}
