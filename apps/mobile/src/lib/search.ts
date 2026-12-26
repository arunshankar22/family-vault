import { isSecretLabel } from './access';
import { categoryById, docTypeById, type Entry, type RecordContent } from './model';

/**
 * On-phone search over records that are already unlocked. Nothing is sent to the server:
 * titles, issuers, numbers and tags stay end-to-end encrypted there, so search can only happen here.
 */

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

/** Lower case, no accents, and punctuation as spaces, so "Driver's licence" matches "drivers licence". */
export function normalize(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/** Tags typed as "travel, visa; ID" become ["travel", "visa", "ID"]. */
export function parseTags(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of text.split(/[,;\n#]+/)) {
    const t = raw.trim().replace(/\s+/g, ' ');
    if (t && !seen.has(t.toLowerCase())) {
      seen.add(t.toLowerCase());
      out.push(t.slice(0, 40));
    }
  }
  return out.slice(0, 20);
}

interface Part {
  text: string;
  weight: number;
}

function parts(r: RecordContent): Part[] {
  const out: Part[] = [{ text: r.title, weight: 10 }];
  if (r.tags?.length) out.push({ text: r.tags.join(' '), weight: 6 });
  if (r.provider) out.push({ text: r.provider, weight: 5 });
  if (r.docNumber) out.push({ text: `${r.docNumber} ${r.docNumber.replace(/[\s-]/g, '')}`, weight: 5 });
  const cat = categoryById(r.category);
  if (cat) out.push({ text: cat.title, weight: 2 });
  if (r.category === 'documents') {
    const t = docTypeById(r.docType);
    out.push({ text: `${t.title} ${t.tab} ${t.section}`, weight: 2 });
  }
  if (r.expiresOn) {
    const [y, m] = r.expiresOn.split('-');
    out.push({ text: `expires expiry ${y} ${MONTHS[Number(m) - 1] ?? ''}`, weight: 1 });
  }
  if (r.summary) out.push({ text: r.summary, weight: 2 });
  if (r.noteToFamily) out.push({ text: r.noteToFamily, weight: 1 });
  for (const f of r.fields ?? []) out.push({ text: isSecretLabel(f.label) ? f.label : `${f.label} ${f.value}`, weight: 2 });
  for (const c of r.contacts ?? []) out.push({ text: Object.values(c).filter((v) => typeof v === 'string').join(' '), weight: 1 });
  for (const a of r.attachments ?? []) out.push({ text: a.name.replace(/\.[a-z0-9]+$/i, ''), weight: 1 });
  return out;
}

/** Every word typed must appear somewhere (start of a word, or anywhere for 3+ letters). Best matches first. */
export function searchRecords<T extends Entry<RecordContent>>(items: T[], query: string): T[] {
  const words = normalize(query).split(' ').filter(Boolean);
  if (!words.length) return items;
  const scored: Array<{ item: T; score: number }> = [];
  for (const item of items) {
    const ps = parts(item.content).map((p) => ({ weight: p.weight, text: ` ${normalize(p.text)}` }));
    let score = 0;
    let all = true;
    for (const w of words) {
      let best = 0;
      for (const p of ps) {
        if (p.text.includes(` ${w}`)) best = Math.max(best, p.weight * 2);
        else if (w.length >= 3 && p.text.includes(w)) best = Math.max(best, p.weight);
      }
      if (!best) {
        all = false;
        break;
      }
      score += best;
    }
    if (all) scored.push({ item, score });
  }
  return scored.sort((a, b) => b.score - a.score || a.item.content.title.localeCompare(b.item.content.title)).map((s) => s.item);
}
