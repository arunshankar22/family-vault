import type { AiDocument } from './ai-extract';
import type { Field } from './model';
import type { ScanSuggestion } from './scan-parse';
import type { RecordSuggestion } from './scan-records';

/**
 * Combines the on-device AI answer with the built-in rules.
 * The AI handles any layout; the rules win for numbers and dates they have verified with a
 * check digit or machine-readable line (passports, NRIC/FIN, Aadhaar, Medicare, PAN).
 */
const VERIFIED_KINDS = /Passport|Singapore|PAN card|Aadhaar|Medicare/;

export function mergeDocument(rules: ScanSuggestion | null, ai: AiDocument | null): (ScanSuggestion & { method: 'ai' | 'rules' }) | null {
  if (!ai) return rules ? { ...rules, method: 'rules' } : null;
  const verified = !!rules && VERIFIED_KINDS.test(rules.kind);
  const extra = dedupe([...(rules?.extra ?? []).map(toField), ...ai.details]);
  return {
    method: 'ai',
    kind: verified ? rules!.kind : ai.kind,
    docType: verified ? rules!.docType : (ai.docType ?? rules?.docType),
    title: verified ? rules!.title : (ai.title ?? rules?.title),
    issuer: ai.issuer ?? rules?.issuer,
    country: rules?.country,
    docNumber: verified ? (rules!.docNumber ?? ai.docNumber) : (ai.docNumber ?? rules?.docNumber),
    expiresOn: verified ? (rules!.expiresOn ?? ai.expiresOn) : (ai.expiresOn ?? rules?.expiresOn),
    tags: [...new Set([...(rules?.tags ?? []), ...ai.tags])].slice(0, 6),
    extra: extra.filter((f) => !sameValue(f.value, verified ? rules!.docNumber : ai.docNumber)),
  };
}

export function mergeRecord(rules: RecordSuggestion | null, ai: AiDocument | null): (RecordSuggestion & { method: 'ai' | 'rules' }) | null {
  if (!ai) return rules ? { ...rules, method: 'rules' } : null;
  const doc = mergeDocument(
    rules?.personal ? { kind: rules.kind, ...rules.personal, extra: rules.personal.extra } : null,
    ai,
  );
  const personal = ai.category === 'documents' || !!rules?.personal;
  if (personal && doc) {
    const extra = (doc.extra ?? []).map(toField);
    const fields = dedupe([
      ...(doc.docNumber ? [{ label: 'Document number', value: doc.docNumber, secret: true }] : []),
      ...extra,
      ...(doc.expiresOn ? [{ label: 'Expires', value: dmy(doc.expiresOn), secret: false }] : []),
    ]);
    return {
      method: 'ai',
      kind: doc.kind,
      category: 'documents',
      title: doc.title,
      provider: doc.issuer,
      fields,
      personal: { docType: doc.docType ?? 'other', title: doc.title, issuer: doc.issuer, docNumber: doc.docNumber, expiresOn: doc.expiresOn, tags: doc.tags, extra },
    };
  }
  const fields = dedupe([
    ...(ai.docNumber ? [{ label: numberLabel(ai.category), value: ai.docNumber, secret: ai.category === 'banking' || ai.category === 'property' }] : []),
    ...(ai.expiresOn ? [{ label: ai.category === 'insurance' ? 'Cover ends' : 'Expires', value: dmy(ai.expiresOn), secret: false }] : []),
    ...ai.details,
    ...(rules?.fields ?? []),
  ]);
  return {
    method: 'ai',
    kind: ai.kind,
    category: ai.category ?? rules?.category,
    title: ai.title ?? rules?.title,
    provider: ai.issuer ?? rules?.provider,
    fields,
  };
}

const toField = (e: { label: string; value: string; secret?: boolean }): Field => ({ label: e.label, value: e.value, secret: !!e.secret });
const norm = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');
const sameValue = (a: string, b?: string) => !!b && norm(a) === norm(b);

/** One row per label and per value, first one wins. */
function dedupe(fields: Field[]): Field[] {
  const labels = new Set<string>();
  const values = new Set<string>();
  return fields.filter((f) => {
    const l = f.label.trim().toLowerCase();
    const v = norm(f.value);
    if (labels.has(l) || (v && values.has(v))) return false;
    labels.add(l);
    if (v) values.add(v);
    return true;
  });
}

function numberLabel(category?: string): string {
  switch (category) {
    case 'insurance':
      return 'Policy number';
    case 'banking':
    case 'bills':
      return 'Account number';
    case 'investments':
      return 'Member number';
    case 'property':
      return 'Loan or title number';
    default:
      return 'Number';
  }
}

function dmy(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}
