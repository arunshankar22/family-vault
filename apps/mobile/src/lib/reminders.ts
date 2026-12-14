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

const adultId = (vaultId: string) => `fv-adult-${vaultId}`;

/**
 * Reminds the guardian, on this phone only, when a child turns 18 and can take over their vault.
 * The text names no one, so nothing private shows on the lock screen.
 */
export async function scheduleAdultReminder(vaultId: string, birthday: string): Promise<void> {
  try {
    await Notifications.cancelScheduledNotificationAsync(adultId(vaultId)).catch(() => undefined);
    const [y, m, d] = birthday.split('-').map(Number);
    const when = new Date(y + 18, m - 1, d, 9, 0, 0);
    if (when.getTime() <= Date.now()) return;
    let perm = await Notifications.getPermissionsAsync();
    if (!perm.granted && perm.canAskAgain) perm = await Notifications.requestPermissionsAsync();
    if (!perm.granted) return;
    await Notifications.scheduleNotificationAsync({
      identifier: adultId(vaultId),
      content: { title: 'A vault is ready to hand over', body: 'Someone you look after has turned 18. Open FamilyVault to hand their vault to them.' },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: when },
    });
  } catch {
    // A reminder is a convenience; never block creating the vault.
  }
}

export async function cancelAdultReminder(vaultId: string): Promise<void> {
  await Notifications.cancelScheduledNotificationAsync(adultId(vaultId)).catch(() => undefined);
}
