import type { CheckIn } from '@familyvault/contract';
import * as Notifications from 'expo-notifications';

const IDS = ['fv-checkin-due', 'fv-checkin-reminder', 'fv-checkin-last'];

/** "2 weeks", "1 day", "5 minutes": for intervals, grace and waiting periods. */
export function durationText(hours: number): string {
  if (hours < 1) {
    const m = Math.round(hours * 60);
    return `${m} minute${m === 1 ? '' : 's'}`;
  }
  if (hours < 24) {
    const h = Math.round(hours);
    return `${h} hour${h === 1 ? '' : 's'}`;
  }
  const d = Math.round(hours / 24);
  if (d % 30 === 0 && d >= 30) return d === 30 ? '1 month' : `${d / 30} months`;
  if (d % 7 === 0) return d === 7 ? '1 week' : `${d / 7} weeks`;
  return `${d} day${d === 1 ? '' : 's'}`;
}

export interface DurationOption {
  hours: number;
  label: string;
  test?: boolean;
}

/** Choices shown to the Keeper. Minute options appear only on a server that allows them (the test server). */
export function intervalOptions(minHours: number): DurationOption[] {
  const real = [7, 14, 30, 90].map((d) => ({ hours: d * 24, label: durationText(d * 24) }));
  return minHours < 1 ? [{ hours: 5 / 60, label: '5 minutes', test: true }, ...real] : real;
}
export function graceOptions(minHours: number): DurationOption[] {
  const real = [1, 3, 7, 14].map((d) => ({ hours: d * 24, label: durationText(d * 24) }));
  return minHours < 1 ? [{ hours: 5 / 60, label: '5 minutes', test: true }, ...real] : real;
}
export function waitOptions(minHours: number): DurationOption[] {
  const real = [1, 3, 7, 14, 30].map((d) => ({ hours: d * 24, label: durationText(d * 24) }));
  return minHours < 1 ? [{ hours: 5 / 60, label: '5 minutes', test: true }, ...real] : real;
}

/**
 * Reminders on the Keeper's own phone: when a check-in is due, halfway through the grace period,
 * and shortly before family is alerted. The text is generic, so nothing private shows on the lock screen.
 */
export async function scheduleCheckInReminders(c: CheckIn | null): Promise<void> {
  try {
    for (const id of IDS) await Notifications.cancelScheduledNotificationAsync(id).catch(() => undefined);
    if (!c || !c.enabled || !c.dueAt || !c.alertAt || c.state === 'alerted') return;
    let perm = await Notifications.getPermissionsAsync();
    if (!perm.granted && perm.canAskAgain) perm = await Notifications.requestPermissionsAsync();
    if (!perm.granted) return;
    const due = new Date(c.dueAt).getTime();
    const alert = new Date(c.alertAt).getTime();
    const plan = [
      { id: IDS[0], at: due, title: 'Time to check in', body: 'Open FamilyVault and tap "I\'m OK".' },
      { id: IDS[1], at: due + (alert - due) / 2, title: 'Please check in', body: 'You have missed a check-in. Open FamilyVault to let your family know you are OK.' },
      { id: IDS[2], at: alert - Math.min((alert - due) / 4, 3_600_000), title: 'Last reminder to check in', body: 'Your family will be alerted soon. Open FamilyVault to stop it.' },
    ];
    for (const p of plan) {
      if (p.at <= Date.now() + 5_000) continue;
      await Notifications.scheduleNotificationAsync({
        identifier: p.id,
        content: { title: p.title, body: p.body },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(p.at) },
      });
    }
  } catch {
    // Reminders are a convenience; the server still tracks the check-in.
  }
}
