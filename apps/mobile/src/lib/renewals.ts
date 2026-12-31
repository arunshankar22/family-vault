import { daysUntil, expiryText, formatDate, type ExpiryWords } from './documents';
import type { CategoryId, Field, RecordContent, Repeats } from './model';
import { datesIn } from './scan-parse';

/**
 * Dates a record has to be renewed or paid by. Pure date sums, so they can be tested;
 * reminders.ts puts the plan on the phone.
 */

interface RenewalDate {
  /** The name of the date box, and of the row on the record. */
  label: string;
  /** Names the same date had when it was typed as a plain detail (or read by a scan). Lower case. */
  was: string[];
  words: ExpiryWords;
  /** Follows the record's name in a reminder: "NRMA car insurance ends today". */
  verb: string;
  /** Whether it can come round again, like a bill. */
  repeats: boolean;
  hint?: string;
}

/** Categories whose records can have a date. */
export const RENEWALS: Partial<Record<CategoryId, RenewalDate>> = {
  insurance: {
    label: 'Cover ends',
    was: ['cover ends', 'renewal date', 'expires', 'expiry date'],
    words: { next: 'Cover ends', past: 'Cover ended' },
    verb: 'ends',
    repeats: true,
    hint: 'On your policy or renewal letter.',
  },
  bills: {
    label: 'Next due',
    was: ['next due', 'due date', 'next due date', 'renewal date', 'expires', 'expiry date'],
    words: { next: 'Due', past: 'Was due' },
    verb: 'is due',
    repeats: true,
    hint: 'For car registration, the date it runs out.',
  },
  documents: { label: 'Expiry date', was: [], words: { next: 'Expires', past: 'Expired' }, verb: 'expires', repeats: false },
};

export const REPEATS: Array<{ id: Repeats; label: string; months: number }> = [
  { id: 'monthly', label: 'Every month', months: 1 },
  { id: 'quarterly', label: 'Every 3 months', months: 3 },
  { id: 'halfYearly', label: 'Every 6 months', months: 6 },
  { id: 'yearly', label: 'Every year', months: 12 },
];
export const NO_REPEAT = 'Does not repeat';
export const repeatLabel = (r: Repeats | undefined) => REPEATS.find((x) => x.id === r)?.label ?? NO_REPEAT;
export const repeatFrom = (label: string) => REPEATS.find((x) => x.label === label)?.id;

const pad = (n: number) => String(n).padStart(2, '0');
export const toIso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

const WHOLE_DATE = /^(\d{4}-\d{2}-\d{2}|\d{1,2}\s*[/.-]\s*\d{1,2}\s*[/.-]\s*(\d{4}|\d{2})|\d{1,2}[\s-]*[A-Z]+\.?[\s-]*(\d{4}|\d{2}))$/;

/** A typed date, day first, only when the text is one full date and nothing else. "Every March" is left alone. */
export function typedDate(text: string): string | null {
  const t = text.trim().toUpperCase().replace(/^(\d{1,2})(ST|ND|RD|TH)\b/, '$1').replace(/,/g, '');
  return WHOLE_DATE.test(t) ? (datesIn(t)[0] ?? null) : null;
}

/** Takes the date out of plain details, for the date box. Anything that is not clearly a date stays where it is. */
export function takeDate(category: CategoryId, fields: Field[]): { date?: string; rest: Field[] } {
  const was = RENEWALS[category]?.was ?? [];
  const i = fields.findIndex((f) => was.includes(f.label.trim().toLowerCase()) && typedDate(f.value));
  return i < 0 ? { rest: fields } : { date: typedDate(fields[i].value)!, rest: fields.filter((_, j) => j !== i) };
}

const isIso = (s: string | undefined): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);

/** Adds months, staying at the end of short months: 31 January, then 28 February, then 31 March. */
export function addMonths(iso: string, months: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const last = new Date(Date.UTC(y, m - 1 + months + 1, 0));
  return `${last.getUTCFullYear()}-${pad(last.getUTCMonth() + 1)}-${pad(Math.min(d, last.getUTCDate()))}`;
}

/** The nth time a date comes round, counting from the first one that has not passed. */
function occurrence(iso: string, repeats: Repeats | undefined, n: number, now: Date): string | null {
  const months = REPEATS.find((r) => r.id === repeats)?.months;
  if (!months) return n === 0 ? iso : null;
  const [y, m] = iso.split('-').map(Number);
  let k = Math.max(0, Math.floor(((now.getFullYear() - y) * 12 + now.getMonth() + 1 - m) / months));
  while (daysUntil(addMonths(iso, k * months), now) < 0) k++;
  return addMonths(iso, (k + n) * months);
}

/** The date to show: the next one if it repeats, else the date itself, even once passed. */
export const nextDate = (iso: string, repeats: Repeats | undefined, now = new Date()) => occurrence(iso, repeats, 0, now)!;

export interface Renewal {
  /** The date that was entered. */
  first: string;
  /** The next one, for dates that repeat. */
  date: string;
  repeats?: Repeats;
  label: string;
}

/** A record's date, including one typed as a plain detail before there was a date box. */
export function renewalOf(r: RecordContent, now = new Date()): Renewal | null {
  const box = RENEWALS[r.category];
  if (!box) return null;
  const first = isIso(r.expiresOn) ? r.expiresOn : takeDate(r.category, r.fields).date;
  if (!first) return null;
  const repeats = box.repeats ? r.repeats : undefined;
  return { first, date: nextDate(first, repeats, now), repeats, label: box.label };
}

/** "Cover ends in 12 days", "Due today", "Expired 3 days ago", "Expires Mar 2031". */
export function renewalText(r: RecordContent, now = new Date()): { text: string; soon: boolean } | null {
  const renewal = renewalOf(r, now);
  return renewal && expiryText(renewal.date, now, RENEWALS[r.category]!.words);
}

/** "14 Oct 2027 · every year" */
export const renewalLine = (r: Renewal) => [formatDate(r.date), r.repeats ? repeatLabel(r.repeats).toLowerCase() : null].filter(Boolean).join(' · ');

// ---------- what is coming up ----------

const AHEAD_DAYS = 90;
/** A missed date stays on the list this long, so it is noticed but does not nag forever. */
const MISSED_DAYS = 30;

/** Records with a date in the next 90 days or missed in the last 30, nearest first. */
export function comingUp<T extends { content: RecordContent }>(entries: T[], now = new Date()): Array<{ entry: T; renewal: Renewal; days: number }> {
  return entries
    .flatMap((entry) => {
      const renewal = renewalOf(entry.content, now);
      if (!renewal) return [];
      const days = daysUntil(renewal.date, now);
      return days <= AHEAD_DAYS && days >= -MISSED_DAYS ? [{ entry, renewal, days }] : [];
    })
    .sort((a, b) => a.days - b.days);
}

// ---------- reminders ----------

/** Days before the date that the phone reminds the person. */
export const REMIND_DAYS = [30, 7, 0];
/** iPhones keep only the 64 nearest scheduled alerts per app. Check-ins and birthdays need a few of them. */
export const MAX_REMINDERS = 50;
const REMIND_HOUR = 9;

export interface DatedRecord {
  vaultId: string;
  id: string;
  content: RecordContent;
}
export interface PlannedReminder {
  at: number;
  title: string;
  body: string;
  /** The one record it is about, or null when several fall on the same morning. */
  open: { vaultId: string; id: string } | null;
}

const when = (days: number) => (days === 0 ? 'today' : `in ${days} days`);

/** "A, B, C and 2 more": that is about what a phone shows. */
const listed = (names: string[]) => {
  const shown = names.slice(0, names.length > 4 ? 3 : names.length);
  const rest = names.length - shown.length;
  if (rest) return `${shown.join(', ')} and ${rest} more`;
  return `${shown.slice(0, -1).join(', ')} and ${shown.at(-1)}`;
};

/**
 * Every reminder to put on the phone, nearest first. Those for the same morning become one alert.
 * It names the record, but nothing else in it: the phone's own settings decide what a lock screen shows.
 */
export function planReminders(records: DatedRecord[], now = new Date(), max = MAX_REMINDERS): PlannedReminder[] {
  const mornings = new Map<number, Array<{ vaultId: string; id: string; name: string; verb: string; next: string; date: string; before: number }>>();
  for (const r of records) {
    const { title: name, category } = r.content;
    const renewal = renewalOf(r.content, now);
    if (!renewal) continue;
    // A month's notice of a monthly bill would land on the last one.
    const notice = renewal.repeats === 'monthly' ? REMIND_DAYS.filter((d) => d < 28) : REMIND_DAYS;
    for (let n = 0; n < max; n++) {
      const date = occurrence(renewal.first, renewal.repeats, n, now);
      if (!date) break;
      const [y, m, d] = date.split('-').map(Number);
      for (const before of notice) {
        const at = new Date(y, m - 1, d - before, REMIND_HOUR).getTime();
        if (at > now.getTime()) mornings.set(at, [...(mornings.get(at) ?? []), { vaultId: r.vaultId, id: r.id, name, verb: RENEWALS[category]!.verb, next: RENEWALS[category]!.words.next, date, before }]);
      }
    }
  }
  return [...mornings]
    .sort((a, b) => a[0] - b[0])
    .slice(0, max)
    .map(([at, due]) => {
      const one = due.length === 1 ? due[0] : null;
      const same = due.every((x) => x.before === due[0].before);
      return {
        at,
        title: one ? `${one.name} ${one.verb} ${when(one.before)}` : `${due.length} things ${same ? `due ${when(due[0].before)}` : 'coming up'}`,
        // A long name can push the end of the heading off the screen, so the date is here too.
        body: one ? `${one.next} ${formatDate(one.date)}. Tap to open it.` : `${listed(due.map((x) => (same ? x.name : `${x.name} ${when(x.before)}`)))}. Tap to see them.`,
        open: one && { vaultId: one.vaultId, id: one.id },
      };
    });
}
