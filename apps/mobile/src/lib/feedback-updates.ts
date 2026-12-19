import type { MyFeedback } from '@familyvault/contract';
import * as SecureStore from 'expo-secure-store';

/** When the tester last opened "Your feedback" (kept on the phone only). */
const SEEN_KEY = 'fv.feedbackSeenAt';

export const STATUS_LABEL: Record<MyFeedback['status'], string> = {
  received: 'Received',
  planned: 'Planned',
  shipped: 'Shipped in an update',
  not_now: 'Not right now',
};

/** One plain sentence under the status, so testers know what it means for them. */
export const STATUS_MEANING: Record<MyFeedback['status'], string> = {
  received: 'The team has read it.',
  planned: 'We are going to work on this.',
  shipped: 'This is in the app now. Thank you for helping shape it.',
  not_now: 'We are not doing this for now, but we have kept it.',
};

/** Pieces of feedback where the team said something new since the tester last looked. */
export function unseenUpdates(list: MyFeedback[], seenAt: string | null): number {
  const since = seenAt ? Date.parse(seenAt) : 0;
  return list.filter((f) => f.statusAt && Date.parse(f.statusAt) > since && (f.status !== 'received' || f.note)).length;
}

export async function feedbackSeenAt(): Promise<string | null> {
  return SecureStore.getItemAsync(SEEN_KEY);
}

export async function markFeedbackSeen(list: MyFeedback[]) {
  const latest = list.reduce((m, f) => (f.statusAt && f.statusAt > m ? f.statusAt : m), '');
  if (latest) await SecureStore.setItemAsync(SEEN_KEY, latest);
}
