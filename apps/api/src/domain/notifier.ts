/**
 * Outbound notifications (push, SMS, email). Messages never include vault content
 * or the app's purpose beyond what the recipient already knows.
 * The prototype logs them; real channels come with the MVP.
 */
export interface Notifier {
  emergencyRequested(event: { vaultId: string; ownerId: string; requestId: string; waitUntil: Date }): Promise<void>;
  emergencyCancelled(event: { vaultId: string; nomineeUserId: string | null; requestId: string }): Promise<void>;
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
}
