import * as Notifications from 'expo-notifications';
import { Alert, Platform } from 'react-native';
import { planReminders, type DatedRecord } from './renewals';

const PREFIX = 'fv-renewal-';
/** One reminder per document, set only when it was saved: how earlier versions did it. */
const OLD_PREFIX = 'fv-expiry-';

/** Asks to send notifications when someone saves a date, and says so when they are turned off. */
export async function askForReminders(): Promise<void> {
  try {
    let perm = await Notifications.getPermissionsAsync();
    if (!perm.granted && perm.canAskAgain) perm = await Notifications.requestPermissionsAsync();
    if (!perm.granted) Alert.alert('Reminders are off', 'Your date will still be saved. To be reminded, turn on notifications for FamilyVault in the phone settings.');
  } catch {
    // Reminders are a convenience; never block saving a record.
  }
}

let queue: Promise<void> = Promise.resolve();
let done = '';

async function replaceAll(records: DatedRecord[]): Promise<void> {
  try {
    if (!(await Notifications.getPermissionsAsync()).granted) return;
    const plan = planReminders(records);
    const key = JSON.stringify(plan);
    if (key === done) return;
    done = '';
    for (const n of await Notifications.getAllScheduledNotificationsAsync()) {
      if (n.identifier.startsWith(PREFIX) || n.identifier.startsWith(OLD_PREFIX)) await Notifications.cancelScheduledNotificationAsync(n.identifier);
    }
    for (const p of plan) {
      await Notifications.scheduleNotificationAsync({
        identifier: `${PREFIX}${p.at}`,
        content: {
          title: p.title,
          body: p.body,
          // iPhones show the last alert's number; Android phones that show one add up the alerts not yet cleared.
          badge: Platform.OS === 'ios' ? p.unseen : p.count,
          data: p.open ? { open: '/item', id: p.open.id, vault: p.open.vaultId } : { open: '/coming-up' },
        },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(p.at) },
      });
    }
    done = key;
  } catch {
    // Tried again the next time the vault opens or changes.
  }
}

/**
 * Makes the reminders on this phone match the open vaults. Runs whenever they load or change, so a new
 * phone catches up as soon as the app is opened. Everything stays on the phone: the server cannot read dates.
 */
export function syncRenewalReminders(records: DatedRecord[]): Promise<void> {
  queue = queue.then(() => replaceAll(records));
  return queue;
}

/**
 * The person has opened their vault, where "Coming up" shows what is due: clear the number on the app icon,
 * and the renewal alerts still waiting in the phone's list (on Android the icon follows those).
 */
export async function clearSeenReminders(): Promise<void> {
  try {
    // Not on Android: there it would also clear family alerts, and the icon follows the alerts cleared below.
    if (Platform.OS === 'ios') await Notifications.setBadgeCountAsync(0);
    for (const n of await Notifications.getPresentedNotificationsAsync()) {
      const id = n.request.identifier;
      if (id.startsWith(PREFIX) || id.startsWith(OLD_PREFIX)) await Notifications.dismissNotificationAsync(id);
    }
  } catch {
    // Tried again the next time the vault opens.
  }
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
