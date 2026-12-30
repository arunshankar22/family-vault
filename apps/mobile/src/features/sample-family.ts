import { useCallback } from 'react';
import type { Layer } from '@familyvault/crypto';
import { newId } from '../lib/ids';
import type { EntryContent, RecordContent } from '../lib/model';
import { toIso } from '../lib/renewals';
import { useSession } from '../lib/session';
import { defaultSees, layerFor, signInLayer } from '../lib/access';
import { settingsOf, summaryOf } from './selectors';

const inDays = (n: number) => toIso(new Date(Date.now() + n * 86_400_000));

/** Synthetic Australian family for demos. Every name, number and phone here is made up. */
const RECORDS: Array<{ record: Omit<RecordContent, 'kind'>; signIn?: string; transfer?: string[] }> = [
  {
    record: {
      category: 'insurance',
      title: 'NRMA Home & Contents',
      provider: 'NRMA Insurance',
      noteToFamily: 'Priya is already a joint policyholder. Paid yearly from the CommBank everyday account. Do not cancel while the house is occupied.',
      fields: [
        { label: 'Policy number', value: 'HOM-9921-4829' },
        { label: 'Cover amount', value: '$920,000' },
      ],
      expiresOn: inDays(24),
      repeats: 'yearly',
      contacts: [{ name: 'NRMA Claims', role: 'Insurer', phone: '132 132', why: 'Keep home and car cover active' }],
    },
    signIn: "NRMA sends a code to Dad's phone (0412 ••• 890), or use Priya's joint login.",
    transfer: ['Call NRMA and say you are handling the estate', 'Send the death certificate', 'Ask to move the policy into Priya’s name'],
  },
  {
    record: {
      category: 'insurance',
      title: 'NRMA CTP (green slip) insurance',
      provider: 'NRMA Insurance',
      fields: [{ label: 'Type of insurance', value: 'CTP (green slip)' }, { label: 'Policy number', value: 'CTP-0000-0001' }],
      expiresOn: inDays(6),
      repeats: 'yearly',
    },
  },
  {
    record: {
      category: 'bills',
      title: 'Service NSW car registration (rego)',
      provider: 'Service NSW',
      fields: [{ label: 'Type of bill', value: 'Car registration (rego)' }, { label: 'Number plate', value: 'ABC12D' }],
      expiresOn: inDays(12),
      repeats: 'yearly',
    },
  },
  {
    record: {
      category: 'insurance',
      title: 'Life cover through super',
      provider: 'AustralianSuper',
      fields: [{ label: 'Cover', value: 'Death and TPD, $650,000' }],
      noteToFamily: 'Priya and the kids are the binding nominated beneficiaries.',
    },
    transfer: ['Call AustralianSuper on 1300 300 273', 'Ask for a death benefit claim pack', 'Send the certificate and will'],
  },
  {
    record: {
      category: 'banking',
      title: 'Everyday and savings accounts',
      provider: 'Commonwealth Bank',
      fields: [
        { label: 'BSB', value: '062-000' },
        { label: 'Account number', value: '1234 5678' },
      ],
      noteToFamily: 'Bills come out of the everyday account. The savings account has three months of expenses.',
    },
    signIn: 'NetBank login with a code to my phone. Priya is an authorised signatory on the savings account.',
    transfer: ['Call the CommBank bereavement team on 13 22 21', 'Use their estate process rather than my login'],
  },
  {
    record: { category: 'investments', title: 'Super', provider: 'AustralianSuper', fields: [{ label: 'Member number', value: '7654 3210' }] },
  },
  {
    record: {
      category: 'property',
      title: 'Family home, Parramatta',
      provider: 'Westpac (mortgage)',
      fields: [{ label: 'Title reference', value: 'Folio 12/345678' }],
      noteToFamily: 'The original title is with Sarah Chen. Mortgage protection insurance covers the loan.',
    },
  },
  { record: { category: 'bills', title: 'Electricity and gas', provider: 'Origin Energy', fields: [{ label: 'Paid', value: 'Monthly, direct debit from CommBank' }] } },
  { record: { category: 'bills', title: 'Afterpay', provider: 'Afterpay', fields: [], noteToFamily: 'Two small purchases left. Cancel after the last payment.' } },
  {
    record: {
      category: 'overseas',
      title: 'SBI savings account, Chennai',
      provider: 'State Bank of India',
      fields: [{ label: 'Branch', value: 'T. Nagar' }],
      contacts: [{ name: 'Ravi Shankar', role: 'Brother in Chennai', phone: '+91 98400 00000', why: 'Can visit the branch in person' }],
      noteToFamily: 'Amma is the nominee on this account.',
    },
  },
  {
    record: {
      category: 'digital',
      title: 'Main Google account',
      provider: 'Google',
      fields: [{ label: 'Legacy setting', value: 'Inactive Account Manager is set to Priya' }],
    },
  },
  {
    record: {
      category: 'documents',
      title: 'Will and power of attorney',
      provider: 'Chen & Co Lawyers',
      fields: [],
      noteToFamily: 'Sarah holds the originals. Copies are in the blue folder in the study.',
      contacts: [{ name: 'Sarah Chen', role: 'Family lawyer', phone: '02 9000 1234', why: 'Holds the original will' }],
    },
  },
];

/** Made-up personal documents (no files attached), so the Personal documents screen has something to show. */
function sampleDocs(): Array<{ doc: Omit<RecordContent, 'kind' | 'category' | 'fields'>; layer: Layer }> {
  return [
    // Synthetic numbers only; never real ones.
    { layer: 2, doc: { docType: 'identity', title: 'Australian Passport', provider: 'Australian Passport Office', docNumber: 'PA0000001', numberLabel: 'Passport number', tags: ['travel', 'ID', 'overseas'], expiresOn: '2031-03-14', noteToFamily: 'Physical passport is in the top-right drawer of the study desk.' } },
    { layer: 2, doc: { docType: 'identity', title: 'NSW Driver Licence', provider: 'Service NSW', docNumber: '00000001', numberLabel: 'Licence number', tags: ['ID', 'car', 'photo ID'], expiresOn: inDays(45), noteToFamily: 'Front and back photos.' } },
    { layer: 2, doc: { docType: 'identity', title: 'Medicare card', provider: 'Services Australia', tags: ['Medicare', 'health'], noteToFamily: 'The whole family is on this card.' } },
    { layer: 1, doc: { docType: 'education', title: 'Higher School Certificate (HSC)', provider: 'NSW Education Standards Authority', docNumber: '00000001', numberLabel: 'Student number', tags: ['school', 'Year 12'] } },
    { layer: 1, doc: { docType: 'education', title: "Bachelor's degree and transcript", provider: 'University of Sydney', tags: ['university', 'degree', 'results'] } },
    { layer: 1, doc: { docType: 'education', title: 'Certificate IV in Project Management Practice', provider: 'TAFE NSW', tags: ['TAFE', 'certificate'] } },
    { layer: 1, doc: { docType: 'work', title: 'Current Resume (CV)', tags: ['resume', 'CV', 'jobs'] } },
    { layer: 1, doc: { docType: 'work', title: 'Statement of service', provider: '3 employers, 2012 to 2026', tags: ['reference', 'employment'] } },
    { layer: 2, doc: { docType: 'work', title: 'Income statement', provider: 'Australian Taxation Office', tags: ['tax'] } },
    { layer: 1, doc: { docType: 'other', title: 'Will (digital copy)', provider: 'Sarah Chen, lawyer', tags: ['will', 'legal', 'estate'], noteToFamily: 'The original is held by Sarah Chen, lawyer.' } },
  ];
}

export function useSampleFamily() {
  const { saveEntry, refresh, entries } = useSession();
  return useCallback(async () => {
    const usual = layerFor(defaultSees(settingsOf(entries)?.content));
    const save = (c: EntryContent, layer: Layer, id?: string) => saveEntry(c, layer, id);
    await save(
      {
        kind: 'summary',
        callFirst: [
          { name: 'Sarah Chen', role: 'Lawyer', phone: '02 9000 1234', why: 'Holds the original will and power of attorney' },
          { name: 'NRMA Claims', role: 'Insurer', phone: '132 132', why: 'Keep home and car cover active' },
          { name: 'Rajesh Patel', role: 'Accountant', phone: '02 9000 5678', why: 'Australian and India tax filings' },
        ],
        firstWeek: [
          { title: 'Call Sarah Chen for the original will', detail: 'A digital copy is saved under Documents.' },
          { title: "Keep Dad's mobile number active", detail: 'Banks send a text code to his phone.' },
          { title: 'Call the CommBank bereavement team', detail: 'Use their estate route rather than his login.' },
          { title: 'Tell AustralianSuper', detail: 'Life cover is paid through super.' },
        ],
      },
      summaryOf(entries)?.layer ?? usual,
      summaryOf(entries)?.id,
    );
    for (const r of RECORDS) {
      const id = newId();
      await save({ kind: 'record', ...r.record }, usual, id);
      if (r.signIn) await save({ kind: 'access', parentId: id, signIn: r.signIn }, signInLayer(settingsOf(entries)?.content));
      if (r.transfer) await save({ kind: 'transfer', parentId: id, steps: r.transfer }, 3);
    }
    for (const d of sampleDocs()) await save({ kind: 'record', category: 'documents', fields: [], ...d.doc }, d.layer);
    await refresh();
  }, [entries, refresh, saveEntry]);
}
