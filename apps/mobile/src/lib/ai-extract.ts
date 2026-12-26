import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';
import { CATEGORIES, type CategoryId, type DocType, type Field } from './model';

/**
 * Reads the details of ANY document with the phone's own AI model:
 * Apple Foundation Models (Apple Intelligence, iOS 26+) or Gemini Nano (Android AICore).
 *
 * Only the text already read from the scan on this phone is given to the model, and the model
 * runs on this phone. There is no cloud model and no fallback to one: when the phone has no
 * on-device model, the built-in rules (scan-parse.ts, scan-records.ts) are used instead.
 */

interface Native {
  status(): Promise<AiStatus>;
  prepare?(): Promise<AiStatus>;
  extract(instructions: string, text: string): Promise<string>;
}
export type AiStatus = 'available' | 'unsupported' | 'off' | 'preparing';

const native = (() => {
  try {
    return requireOptionalNativeModule<Native>('OnDeviceAI');
  } catch {
    return null;
  }
})();

export const aiName = Platform.OS === 'ios' ? 'Apple Intelligence' : 'Gemini Nano';

export async function aiStatus(): Promise<AiStatus> {
  if (!native) return 'unsupported';
  try {
    const s = await native.status();
    // Android: ask AICore to fetch Gemini Nano in the background so the next scan can use it.
    if (s === 'preparing' && native.prepare) native.prepare().catch(() => {});
    return s;
  } catch {
    return 'unsupported';
  }
}

export interface AiDocument {
  kind: string;
  category?: CategoryId;
  docType?: DocType;
  title?: string;
  issuer?: string;
  docNumber?: string;
  /** YYYY-MM-DD */
  expiresOn?: string;
  tags: string[];
  details: Field[];
}

const CATEGORY_IDS = CATEGORIES.map((c) => c.id);
const DOC_TYPE_IDS: DocType[] = ['identity', 'education', 'work', 'other'];

export const INSTRUCTIONS = [
  'You read text from a scanned document and return its details for a family records app.',
  'Only use what is printed in the text. Never guess or invent a value; use an empty string when something is not printed.',
  `category is one of: ${CATEGORY_IDS.join(', ')}. Use "documents" for IDs, passports, visas, work passes, residence permits, licences, certificates, marksheets, payslips and other personal papers.`,
  'docType is one of identity, education, work, other for personal documents, otherwise an empty string. Work passes, visas, birth certificates and citizenship certificates are identity.',
  'documentNumber is the main ID, policy, card or account number exactly as printed. expiryDate is the expiry, valid-to or cover end date as YYYY-MM-DD.',
  'details are other labelled values printed on it (for example Name, Employer, Date of birth, Premium, BSB), at most 8, with sensitive true for numbers and dates of birth.',
  'Answer with JSON only, with keys kind, category, docType, title, issuer, documentNumber, expiryDate, tags (array of up to 4 words), details (array of {label, value, sensitive}).',
].join('\n');

/** Runs the on-device model. Returns null when it is not available or its answer is unusable. */
export async function aiExtract(lines: string[]): Promise<AiDocument | null> {
  if (!native || !lines.length) return null;
  try {
    const raw = await native.extract(INSTRUCTIONS, lines.join('\n').slice(0, 6000));
    return parseAiAnswer(raw, lines.join('\n'));
  } catch {
    return null;
  }
}

/**
 * Checks the model's answer: known categories only, real dates only, and values that actually
 * appear in the scanned text (so a made-up number is dropped rather than shown).
 */
export function parseAiAnswer(raw: string, sourceText: string): AiDocument | null {
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  let o: Record<string, unknown>;
  try {
    o = JSON.parse(raw.slice(start, end + 1));
  } catch {
    return null;
  }
  const str = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, 120) : '');
  const squash = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const source = squash(sourceText);
  const printed = (v: string) => {
    const q = squash(v);
    return q.length >= 3 ? source.includes(q) : !!v && sourceText.toUpperCase().includes(v.toUpperCase()) && /[A-Z0-9]{2}/i.test(v);
  };

  const category = str(o.category) as CategoryId;
  const docType = str(o.docType) as DocType;
  const number = str(o.documentNumber);
  const expiry = str(o.expiryDate);
  const details: Field[] = Array.isArray(o.details)
    ? o.details
        .map((d) => (d && typeof d === 'object' ? (d as Record<string, unknown>) : {}))
        .map((d) => ({ label: str(d.label), value: str(d.value), secret: d.sensitive === true }))
        .filter((d) => d.label && d.value && printed(d.value))
        .slice(0, 8)
    : [];
  const doc: AiDocument = {
    kind: str(o.kind) || 'Document',
    category: CATEGORY_IDS.includes(category) ? category : undefined,
    docType: DOC_TYPE_IDS.includes(docType) ? docType : undefined,
    title: str(o.title) || undefined,
    issuer: str(o.issuer) || undefined,
    docNumber: printed(number) ? number : undefined,
    expiresOn: /^\d{4}-\d{2}-\d{2}$/.test(expiry) && !Number.isNaN(Date.parse(expiry)) ? expiry : undefined,
    tags: Array.isArray(o.tags) ? o.tags.map(str).filter(Boolean).slice(0, 4) : [],
    details,
  };
  if (doc.category === 'documents' && !doc.docType) doc.docType = 'other';
  if (doc.category !== 'documents' && doc.docType && !doc.category) doc.category = 'documents';
  const useful = doc.title || doc.issuer || doc.docNumber || doc.expiresOn || details.length;
  return useful ? doc : null;
}
