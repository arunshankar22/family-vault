import { CATEGORIES, type CategoryId, type CountriesContent, type Entry, type NoteContent, type RecordContent, type SettingsContent, type SummaryContent } from '../lib/model';

export const records = (entries: Entry[]) =>
  entries.filter((e): e is Entry<RecordContent> => e.content.kind === 'record');

export const summaryOf = (entries: Entry[]) =>
  entries.find((e): e is Entry<SummaryContent> => e.content.kind === 'summary') ?? null;

/** The holder's answer to "When can your nominees see your information?", or null when not asked yet. */
export const settingsOf = (entries: Entry[]) =>
  entries.find((e): e is Entry<SettingsContent> => e.content.kind === 'settings') ?? null;

/** Other countries the holder has ties to, or null when not asked yet. */
export const countriesOf = (entries: Entry[]) =>
  entries.find((e): e is Entry<CountriesContent> => e.content.kind === 'countries') ?? null;

/** The welcome note this phone can read, if any (the after-emergency one stays locked until release). */
export const welcomeNoteOf = (entries: Entry[]) =>
  entries.find((e): e is Entry<NoteContent> => e.content.kind === 'note') ?? null;

export const linked = (entries: Entry[], parentId: string, kind: 'access' | 'transfer') =>
  entries.find((e) => e.content.kind === kind && 'parentId' in e.content && e.content.parentId === parentId) ?? null;

export interface CategoryStat {
  id: CategoryId;
  title: string;
  icon: string;
  count: number;
  subtitle: string;
  lastUpdated: string | null;
}

export function categoryStats(entries: Entry[]): CategoryStat[] {
  const recs = records(entries);
  return CATEGORIES.map((c) => {
    const items = recs.filter((r) => r.content.category === c.id);
    const providers = [...new Set(items.map((i) => i.content.provider || i.content.title))];
    const last = items.map((i) => i.updatedAt).sort().at(-1) ?? null;
    return {
      id: c.id,
      title: c.title,
      icon: c.icon,
      count: items.length,
      subtitle: providers.slice(0, 2).join(' · ') + (providers.length > 2 ? ` +${providers.length - 2}` : ''),
      lastUpdated: last,
    };
  });
}

export const lastUpdated = (entries: Entry[]) => entries.filter((e) => e.content.kind !== 'settings' && e.content.kind !== 'countries').map((e) => e.updatedAt).sort().at(-1) ?? null;
