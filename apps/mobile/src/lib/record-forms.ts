import type { CategoryId, Field } from './model';

/** The forms themselves depend on the country: see countries/au.ts. */

/** One ready-made detail on the "add a record" form. Its label is what is saved, so old records keep working. */
export interface FormField {
  label: string;
  placeholder?: string;
  hint?: string;
  options?: string[];
  keyboard?: 'phone-pad';
  /** Names this box had before, so records saved with them still fill it in. */
  was?: string[];
}

export interface RecordForm {
  heading: string;
  /** The only thing that has to be filled in, for the line under the heading. */
  needed: string;
  provider: { label: string; placeholder: string };
  /** Asked for only where the company and type do not already name the record. */
  name?: { label: string; placeholder: string };
  fields: FormField[];
  /** Examples for "Add another detail". */
  another: { what: string; detail: string };
}

const typeOf = (form: RecordForm, fields: Field[]) => {
  const label = form.fields.find((f) => f.options)?.label;
  const v = fields.find((f) => f.label === label)?.value.trim();
  return v && v !== 'Other' ? v : '';
};

/** Lower case, but abbreviations such as CTP and SMSF stay as they are. */
const lower = (s: string) => s.replace(/[A-Za-z]+/g, (w) => (/^[A-Z]{2,}$/.test(w) ? w : w.toLowerCase()));

/** Names a record from what was filled in, for example "CommBank everyday account". Empty when the form asks for a name. */
export function autoTitle(form: RecordForm, category: CategoryId, provider: string, fields: Field[]): string {
  const p = provider.trim();
  if (!p || form.name) return '';
  const type = typeOf(form, fields);
  if (category === 'banking') {
    if (/^(credit card|term deposit)$/i.test(type)) return `${p} ${lower(type)}`;
    return `${p} ${type ? `${lower(type)} ` : ''}account`;
  }
  if (category === 'insurance') return `${p} ${type ? `${lower(type)} ` : ''}insurance`;
  if (category === 'digital') return `${p} account`;
  return type ? `${p} ${lower(type)}` : p;
}

/** Splits saved details into the ready-made boxes and everything else ("another detail"). Labels match in any case. */
export function splitForForm(form: RecordForm, fields: Field[]): { ready: Record<string, string>; others: Field[] } {
  const ready: Record<string, string> = {};
  const others: Field[] = [];
  for (const f of fields) {
    const name = f.label.trim().toLowerCase();
    const box = form.fields.find((x) => [x.label, ...(x.was ?? [])].some((l) => l.toLowerCase() === name));
    if (box && !(box.label in ready)) ready[box.label] = f.value;
    else others.push({ label: f.label, value: f.value });
  }
  return { ready, others };
}

/** The reverse: ready-made boxes first, in form order, then the others. Empty ones are left out. */
export function joinFromForm(form: RecordForm, ready: Record<string, string>, others: Field[]): Field[] {
  return [
    ...form.fields.map((f) => ({ label: f.label, value: ready[f.label] ?? '' })),
    ...others.map((f) => ({ label: f.label, value: f.value })),
  ].filter((f) => f.label.trim() && f.value.trim());
}

/** Picks the type a scanned paper is about, for example "Savings account" chooses "Savings". */
export function typeFromScan(form: RecordForm, category: CategoryId, text: string): Field | null {
  const box = form.fields.find((f) => f.options);
  const t = text.toLowerCase();
  const hit = box?.options!.find((o) => o !== 'Other' && t.includes(o.toLowerCase())) ?? (/home|contents/.test(t) && category === 'insurance' ? 'Home and contents' : undefined);
  return box && hit ? { label: box.label, value: hit } : null;
}
