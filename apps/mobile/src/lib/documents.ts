import { CATEGORIES, docTypeById, type Attachment, type DocType, type Entry, type RecordContent } from './model';

/** Personal documents live in the "documents" category. */
export const isPersonalDoc = (e: Entry<RecordContent>) => e.content.category === 'documents';

export function docTypeOf(r: RecordContent): DocType {
  return r.docType ?? 'other';
}

const DAY = 86_400_000;

/** Days from today until the expiry date (negative once expired). */
export function daysUntil(expiresOn: string, now = new Date()): number {
  const [y, m, d] = expiresOn.split('-').map(Number);
  const end = Date.UTC(y, m - 1, d);
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((end - today) / DAY);
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

export interface ExpiryWords {
  next: string;
  past: string;
}
const EXPIRES: ExpiryWords = { next: 'Expires', past: 'Expired' };

/** "Expires Mar 2031", "Expires in 45 days" (soon), or "Expired 3 days ago". */
export function expiryText(expiresOn: string | undefined, now = new Date(), words = EXPIRES): { text: string; soon: boolean } | null {
  if (!expiresOn) return null;
  const days = daysUntil(expiresOn, now);
  const [y, m] = expiresOn.split('-').map(Number);
  if (days < 0) return { text: `${words.past} ${-days === 1 ? 'yesterday' : `${-days} days ago`}`, soon: true };
  if (days === 0) return { text: `${words.next} today`, soon: true };
  if (days <= 90) return { text: `${words.next} in ${days} day${days === 1 ? '' : 's'}`, soon: true };
  return { text: `${words.next} ${MONTHS[m - 1]} ${y}`, soon: false };
}

/** "2 PDFs", "Photo", "Photo & PDF". */
export function filesSummary(attachments: Attachment[] = []): string | null {
  if (!attachments.length) return null;
  const pdfs = attachments.filter((a) => a.mime === 'application/pdf').length;
  const photos = attachments.length - pdfs;
  const part = (n: number, one: string) => (n ? `${n > 1 ? `${n} ` : ''}${one}${n > 1 ? 's' : ''}` : null);
  return [part(photos, 'photo'), part(pdfs, 'PDF')].filter(Boolean).join(' & ').replace(/^./, (c) => c.toUpperCase());
}

/** A fitting icon from the document's name, falling back to its type. */
export function docIcon(r: RecordContent): string {
  const t = r.title.toLowerCase();
  if (/passport/.test(t)) return 'badge';
  if (/licen[cs]e|driv/.test(t)) return 'directions-car';
  if (/medicare|\bpan\b|aadhaar|card|tfn|tax file/.test(t)) return /tfn|tax file|contract/.test(t) ? 'assignment-ind' : 'credit-card';
  if (/degree|graduat|transcript|diploma/.test(t)) return 'workspace-premium';
  if (/certif|course/.test(t)) return 'verified';
  if (/resume|cv\b/.test(t)) return 'description';
  if (/experience|relieving|offer|payslip|income statement|payment summary|service|reference/.test(t)) return 'work-history';
  if (/contract/.test(t)) return 'assignment-ind';
  if (/will|attorney/.test(t)) return 'gavel';
  return docTypeById(r.docType).icon;
}

export const documentsCategory = CATEGORIES.find((c) => c.id === 'documents')!;
