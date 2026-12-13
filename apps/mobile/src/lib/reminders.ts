import * as Notifications from 'expo-notifications';
import { daysUntil } from './documents';

/** How long before expiry the reminder comes. */
export const REMIND_DAYS_BEFORE = 30;

const idFor = (itemId: string) => `fv-expiry-${itemId}`;

/**
 * A reminder on this phone before a document expires. It is scheduled locally:
 * nothing goes to a server, and the text never names the document, so nothing
 * private shows on the lock screen.
 */
export async function scheduleExpiryReminder(itemId: string, expiresOn: string | undefined): Promise<'scheduled' | 'none' | 'not-allowed'> {
  try {
    await Notifications.cancelScheduledNotificationAsync(idFor(itemId)).catch(() => undefined);
    if (!expiresOn) return 'none';
    const days = daysUntil(expiresOn);
    if (days < 1) return 'none';
    let perm = await Notifications.getPermissionsAsync();
    if (!perm.granted && perm.canAskAgain) perm = await Notifications.requestPermissionsAsync();
    if (!perm.granted) return 'not-allowed';
    const [y, m, d] = expiresOn.split('-').map(Number);
    const when = new Date(y, m - 1, d - Math.min(REMIND_DAYS_BEFORE, days - 1), 9, 0, 0);
    if (when.getTime() <= Date.now()) when.setTime(Date.now() + 60 * 60_000);
    await Notifications.scheduleNotificationAsync({
      identifier: idFor(itemId),
      content: { title: 'A document expires soon', body: 'Open FamilyVault to see which one and renew it in time.' },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: when },
    });
    return 'scheduled';
  } catch {
    // Reminders are a convenience; never block saving a document.
    return 'none';
  }
}

export async function cancelExpiryReminder(itemId: string): Promise<void> {
  await Notifications.cancelScheduledNotificationAsync(idFor(itemId)).catch(() => undefined);
}
