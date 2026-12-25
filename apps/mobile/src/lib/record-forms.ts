import type { CategoryId, Field } from './model';

/** One ready-made detail on the "add a record" form. Its label is what is saved, so old records keep working. */
export interface FormField {
  label: string;
  placeholder?: string;
  hint?: string;
  options?: string[];
  keyboard?: 'phone-pad';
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

const PHONE: FormField = { label: 'Phone number', placeholder: 'For example, 13 22 21', keyboard: 'phone-pad' };

export const RECORD_FORMS: Record<CategoryId, RecordForm> = {
  banking: {
    heading: 'Add a bank account',
    needed: 'Only the bank name is needed',
    provider: { label: 'Bank name', placeholder: 'For example, CommBank' },
    fields: [
      { label: 'Account name', placeholder: 'Name on the account' },
      { label: 'BSB', placeholder: 'For example, 062-000' },
      { label: 'Account number', placeholder: 'For example, 1234 5678' },
      { label: 'Account type', options: ['Everyday', 'Savings', 'Joint', 'Loan', 'Credit card', 'Term deposit'], hint: 'Everyday, savings, joint or loan' },
      { label: 'Bank phone number or branch', placeholder: 'For example, 13 22 21' },
    ],
    another: { what: 'For example, PayID', detail: 'For example, 0400 000 000' },
  },
  insurance: {
    heading: 'Add an insurance policy',
    needed: 'Only the insurer is needed',
    provider: { label: 'Insurer', placeholder: 'For example, NRMA' },
    fields: [
      { label: 'Type of insurance', options: ['Home and contents', 'Car', 'Health', 'Life', 'Income protection', 'Travel', 'Pet', 'Other'] },
      { label: 'Policy number', placeholder: 'On your policy or renewal letter' },
      { label: 'What it covers', placeholder: 'For example, the house and contents' },
      { label: 'Cover ends', placeholder: 'For example, 14/10/2027' },
      { ...PHONE, label: 'Claims phone number', placeholder: 'For example, 132 132' },
    ],
    another: { what: 'For example, Excess', detail: 'For example, $800' },
  },
  investments: {
    heading: 'Add super or an investment',
    needed: 'Only the fund or company is needed',
    provider: { label: 'Fund or company', placeholder: 'For example, AustralianSuper' },
    fields: [
      { label: 'Type', options: ['Super', 'Shares', 'Managed fund', 'Term deposit', 'Other'] },
      { label: 'Member number', placeholder: 'Member, HIN or account number' },
      { label: 'Who it is left to', placeholder: 'For example, Priya', hint: 'The beneficiary you told the fund about.' },
      PHONE,
    ],
    another: { what: 'For example, Adviser', detail: 'For example, Rajesh Patel' },
  },
  property: {
    heading: 'Add a property',
    needed: 'Only the address or a name is needed',
    provider: { label: 'Bank or lender for the home loan', placeholder: 'For example, Westpac' },
    name: { label: 'Address or name', placeholder: 'For example, Family home, Parramatta' },
    fields: [
      { label: 'Loan account', placeholder: 'Home loan account number' },
      { label: 'Title reference', placeholder: 'For example, Folio 12/345678' },
      { label: 'Where the title is kept', placeholder: 'For example, with our solicitor' },
      { label: 'Agent or body corporate', placeholder: 'Name and phone number' },
    ],
    another: { what: 'For example, Council rates number', detail: 'For example, 123 456' },
  },
  bills: {
    heading: 'Add a household bill',
    needed: 'Only the company is needed',
    provider: { label: 'Company', placeholder: 'For example, Origin Energy' },
    fields: [
      { label: 'Type of bill', options: ['Electricity', 'Gas', 'Water', 'Internet', 'Phone', 'Council rates', 'Subscription', 'Other'] },
      { label: 'Account number', placeholder: 'On your bill' },
      { label: 'How it is paid', placeholder: 'For example, direct debit from CommBank' },
      { label: 'Usually about', placeholder: 'For example, $240 a quarter' },
      PHONE,
    ],
    another: { what: 'For example, Due date', detail: 'For example, the 1st of each month' },
  },
  children: {
    heading: "Add a child's asset",
    needed: 'Only a name for it is needed',
    provider: { label: 'Held with', placeholder: 'For example, CommBank' },
    name: { label: 'What is it?', placeholder: 'For example, Education fund for Anika' },
    fields: [
      { label: "Child's name", placeholder: 'For example, Anika' },
      { label: 'Account or policy number', placeholder: 'For example, 1234 5678' },
      { label: 'Who looks after it', placeholder: 'The trustee or parent' },
      PHONE,
    ],
    another: { what: 'For example, Available from', detail: 'For example, their 18th birthday' },
  },
  care: {
    heading: 'Add a care plan',
    needed: 'Only a name for it is needed',
    provider: { label: 'Doctor or service', placeholder: 'For example, Westmead Clinic' },
    name: { label: 'What is it?', placeholder: "For example, Dev's therapy routine" },
    fields: [
      { label: 'Who it is for', placeholder: 'For example, Dev' },
      { label: 'What to do each day', placeholder: 'For example, speech therapy on Tuesdays' },
      { label: 'Medicines and allergies', placeholder: 'For example, no penicillin' },
      PHONE,
    ],
    another: { what: 'For example, NDIS contact', detail: 'Name and phone number' },
  },
  overseas: {
    heading: 'Add an overseas asset',
    needed: 'Only a name for it is needed',
    provider: { label: 'Bank or company', placeholder: 'For example, State Bank of India' },
    name: { label: 'What is it?', placeholder: 'For example, Savings account in Chennai' },
    fields: [
      { label: 'Country', placeholder: 'For example, India' },
      { label: 'Account number', placeholder: 'Account, policy or title number' },
      { label: 'Branch', placeholder: 'For example, T. Nagar' },
      { label: 'Someone there who can help', placeholder: 'Name and phone number' },
    ],
    another: { what: 'For example, IFSC code', detail: 'For example, SBIN0001234' },
  },
  digital: {
    heading: 'Add a digital account',
    needed: 'Only the company or service is needed',
    provider: { label: 'Company or service', placeholder: 'For example, Google' },
    fields: [
      { label: 'Email or username', placeholder: 'For example, name@example.com' },
      { label: 'What it is used for', placeholder: 'For example, family photos and email' },
      { label: 'Legacy contact', placeholder: 'Who you chose in its settings', hint: 'Google, Apple and Facebook let you choose someone to take over.' },
    ],
    another: { what: 'For example, Renewal date', detail: 'For example, every March' },
  },
  documents: {
    heading: 'Add a document',
    needed: 'Only a name for it is needed',
    provider: { label: 'Issued by', placeholder: 'For example, Services Australia' },
    name: { label: 'What is it?', placeholder: 'For example, Birth certificate' },
    fields: [{ label: 'Where the original is', placeholder: 'For example, the study desk' }],
    another: { what: 'For example, Certificate number', detail: 'For example, 12345' },
  },
};

const typeOf = (category: CategoryId, fields: Field[]) => {
  const label = RECORD_FORMS[category].fields.find((f) => f.options)?.label;
  const v = fields.find((f) => f.label === label)?.value.trim();
  return v && v !== 'Other' ? v : '';
};

/** Names a record from what was filled in, for example "CommBank everyday account". Empty when the form asks for a name. */
export function autoTitle(category: CategoryId, provider: string, fields: Field[]): string {
  const p = provider.trim();
  if (!p || RECORD_FORMS[category].name) return '';
  const type = typeOf(category, fields);
  if (category === 'banking') {
    if (/^(credit card|term deposit)$/i.test(type)) return `${p} ${type.toLowerCase()}`;
    return `${p} ${type ? `${type.toLowerCase()} ` : ''}account`;
  }
  if (category === 'insurance') return `${p} ${type ? `${type.toLowerCase()} ` : ''}insurance`;
  if (category === 'digital') return `${p} account`;
  return type ? `${p} ${type.toLowerCase()}` : p;
}

/** Splits saved details into the ready-made boxes and everything else ("another detail"). Labels match in any case. */
export function splitForForm(category: CategoryId, fields: Field[]): { ready: Record<string, string>; others: Field[] } {
  const ready: Record<string, string> = {};
  const others: Field[] = [];
  for (const f of fields) {
    const box = RECORD_FORMS[category].fields.find((x) => x.label.toLowerCase() === f.label.trim().toLowerCase());
    if (box && !(box.label in ready)) ready[box.label] = f.value;
    else others.push({ label: f.label, value: f.value });
  }
  return { ready, others };
}

/** The reverse: ready-made boxes first, in form order, then the others. Empty ones are left out. */
export function joinFromForm(category: CategoryId, ready: Record<string, string>, others: Field[]): Field[] {
  return [
    ...RECORD_FORMS[category].fields.map((f) => ({ label: f.label, value: ready[f.label] ?? '' })),
    ...others.map((f) => ({ label: f.label, value: f.value })),
  ].filter((f) => f.label.trim() && f.value.trim());
}

/** Picks the type a scanned paper is about, for example "Savings account" chooses "Savings". */
export function typeFromScan(category: CategoryId, text: string): Field | null {
  const box = RECORD_FORMS[category].fields.find((f) => f.options);
  const t = text.toLowerCase();
  const hit = box?.options!.find((o) => o !== 'Other' && t.includes(o.toLowerCase())) ?? (/home|contents/.test(t) && category === 'insurance' ? 'Home and contents' : undefined);
  return box && hit ? { label: box.label, value: hit } : null;
}
