import type { CategoryId, DocType, Field } from './model';
import { datesIn, issuerLine, labelled, labelledDate, suggestFromText, tidy, type ScanSuggestion } from './scan-parse';

/**
 * Suggested details for a vault record (policy, bank account, super, loan, bill) from text read
 * on the phone. Same rules as scan-parse.ts: plain strings in, suggestions out, nothing leaves
 * the phone, and the user confirms before anything is filled in.
 */
export interface RecordSuggestion {
  kind: string;
  category?: CategoryId;
  title?: string;
  provider?: string;
  fields: Field[];
  /** Set when the file is a personal document (passport, ID card, certificate): it belongs in Personal documents. */
  personal?: { docType: DocType; title?: string; issuer?: string; docNumber?: string; expiresOn?: string; tags: string[]; extra: Field[] };
}

const PROVIDERS = [
  // Insurers
  'NRMA', 'AAMI', 'Allianz', 'QBE', 'Suncorp Bank', 'Suncorp', 'Budget Direct', 'Youi', 'RACV', 'RACQ', 'RAA', 'RAC', 'GIO', 'CGU', 'Bingle', 'Real Insurance', 'Apia',
  'Medibank', 'Bupa', 'HCF', 'nib', 'ahm', 'HBF', 'Australian Unity', 'AIA', 'TAL', 'Zurich', 'MLC Life', 'ClearView', 'Resolution Life', 'LIC', 'HDFC Life', 'ICICI Prudential', 'SBI Life', 'Star Health',
  // Banks
  'Commonwealth Bank', 'CommBank', 'Westpac', 'ANZ', 'NAB', 'Macquarie', 'ING', 'St.George', 'Bendigo Bank', 'BOQ', 'Bankwest', 'ubank', 'HSBC', 'Citi', 'SBI', 'HDFC Bank', 'ICICI Bank', 'Axis Bank',
  // Super and investments
  'AustralianSuper', 'Australian Retirement Trust', 'Aware Super', 'UniSuper', 'Hostplus', 'Rest Super', 'HESTA', 'Cbus', 'CareSuper', 'Colonial First State', 'Vanguard', 'CommSec', 'Raiz',
  // Bills
  'Origin Energy', 'AGL', 'EnergyAustralia', 'Red Energy', 'Alinta', 'Telstra', 'Optus', 'Vodafone', 'TPG', 'Aussie Broadband', 'iiNet', 'Sydney Water', 'Yarra Valley Water',
];

const INSURANCE_TYPES: Array<[RegExp, string]> = [
  [/HOME AND CONTENTS|HOME & CONTENTS/, 'Home and contents insurance'],
  [/LANDLORD/, 'Landlord insurance'],
  [/\bCONTENTS\b/, 'Contents insurance'],
  [/\bHOME\b|BUILDING/, 'Home insurance'],
  [/\bCAR\b|MOTOR|VEHICLE|COMPREHENSIVE|CTP|GREEN SLIP/, 'Car insurance'],
  [/INCOME PROTECTION/, 'Income protection insurance'],
  [/\bLIFE\b|TERM INSURANCE|DEATH COVER/, 'Life insurance'],
  [/HEALTH|HOSPITAL|EXTRAS|MEDICLAIM/, 'Health insurance'],
  [/TRAVEL/, 'Travel insurance'],
  [/\bPET\b/, 'Pet insurance'],
];

const BILL_TYPES: Array<[RegExp, string]> = [
  [/ELECTRICITY|ENERGY/, 'Electricity'],
  [/\bGAS\b/, 'Gas'],
  [/\bWATER\b/, 'Water'],
  [/INTERNET|NBN|BROADBAND/, 'Internet'],
  [/MOBILE|PHONE/, 'Phone'],
  [/COUNCIL RATES|\bRATES NOTICE/, 'Council rates'],
];

export function suggestRecordFromText(blocks: string[]): RecordSuggestion | null {
  const lines = blocks
    .flatMap((b) => b.split(/\r?\n/))
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  if (!lines.length) return null;
  const upper = lines.map((l) => l.toUpperCase());
  const all = upper.join('\n');
  const provider = findProvider(all) ?? undefined;
  const fields: Field[] = [];
  const add = (label: string, value: string | null | undefined, secret = false) => {
    if (value) fields.push({ label, value, secret });
  };

  // A clearly identified ID (passport, Singapore pass, PAN, Aadhaar, Medicare, licence) wins over the record rules.
  const doc = suggestFromText(blocks);
  if (doc?.docType === 'identity' && doc.kind !== 'ID card') return personalDoc(doc);

  // Insurance first: policies mention "account" and "amount due" too.
  if (/\bPOLICY\b|INSURANCE|CERTIFICATE OF (CURRENCY|INSURANCE)|\bINSURED\b|\bPREMIUM\b|MEMBERSHIP NO/.test(all) && !/SUPERANNUATION|SUPER\b/.test(all)) {
    const type = INSURANCE_TYPES.find(([re]) => re.test(all))?.[1] ?? 'Insurance policy';
    add('Policy number', labelled(upper, /POLICY\s*(NO|NUMBER|#|ID)|MEMBERSHIP\s*(NO|NUMBER)|CERTIFICATE\s*(NO|NUMBER)/, /\b([A-Z0-9][A-Z0-9/-]{4,19})\b/));
    add('Cover ends', fmt(coverEnd(upper)));
    add('Premium', money(all, /(TOTAL\s*)?(ANNUAL\s*)?PREMIUM|AMOUNT\s*(PAYABLE|DUE)/));
    const insured = labelled(upper, /(INSURED|PROPERTY|RISK)\s*ADDRESS|SITUATION/, /([A-Z0-9][A-Z0-9 ,'/-]{8,80})/);
    add('Insured address', insured ? tidy(insured) : null);
    const rego = labelled(upper, /REGISTRATION|\bREGO\b/, /\b([A-Z0-9]{3,8})\b/);
    add('Registration', rego);
    return { kind: type, category: 'insurance', title: provider ? `${type} with ${provider}` : type, provider: provider ?? providerLine(lines, upper), fields };
  }

  // "USI" is a super fund's product code, but also the student number on TAFE and training papers.
  const superUsi = /\bUSI\b/.test(all) && doc?.docType !== 'education';
  if (superUsi || /SUPERANNUATION|SUPER FUND|SUPER\b.*MEMBER|MEMBER\s*(NO|NUMBER)|SHARE\s*HOLDING|HOLDER IDENTIFICATION|\bHIN\b|\bSRN\b/.test(all)) {
    const isSuper = superUsi || /SUPERANNUATION|SUPER\b/.test(all);
    add('Member number', labelled(upper, /MEMBER\s*(NO|NUMBER|ID)|ACCOUNT\s*(NO|NUMBER)/, /\b([A-Z0-9-]{5,20})\b/));
    add('USI', labelled(upper, /\bUSI\b/, /\b([A-Z0-9]{9,20})\b/));
    add('HIN', labelled(upper, /\bHIN\b|HOLDER IDENTIFICATION\s*NUMBER/, /\b(X?[0-9]{8,11})\b/), true);
    add('Balance', money(all, /(ACCOUNT|CLOSING|TOTAL)\s*BALANCE|BALANCE/));
    const kind = isSuper ? 'Super' : 'Investment';
    return { kind, category: 'investments', title: provider ? `${kind} with ${provider}` : kind, provider: provider ?? providerLine(lines, upper), fields };
  }

  if (/HOME\s*LOAN|MORTGAGE|LOAN\s*ACCOUNT|CERTIFICATE OF TITLE|\bFOLIO\b|\bVOLUME\b.*\bFOLIO\b|COUNCIL RATES|RATES NOTICE/.test(all) && !/ELECTRICITY|\bGAS\b/.test(all)) {
    const title = /CERTIFICATE OF TITLE|\bFOLIO\b/.test(all) ? 'Certificate of title' : /RATES/.test(all) ? 'Council rates' : 'Home loan';
    add('Loan account', labelled(upper, /LOAN\s*(ACCOUNT\s*)?(NO|NUMBER)|ACCOUNT\s*(NO|NUMBER)/, /\b([0-9][0-9 -]{5,18}[0-9])\b/), true);
    add('Title reference', labelled(upper, /TITLE\s*REF(ERENCE)?|FOLIO\s*IDENTIFIER|VOLUME/, /\b([0-9A-Z/ -]{3,20}[0-9])\b/));
    add('Balance', money(all, /(LOAN|CLOSING|OUTSTANDING)\s*BALANCE|BALANCE/));
    return { kind: title, category: 'property', title: provider ? `${title} with ${provider}` : title, provider: provider ?? providerLine(lines, upper), fields };
  }

  if (/\bBSB\b|ACCOUNT\s*STATEMENT|STATEMENT\s*OF\s*ACCOUNT|IFSC/.test(all) && !/AMOUNT\s*DUE|TAX INVOICE/.test(all)) {
    add('BSB', all.match(/\bBSB\s*:?\s*([0-9]{3}[ -]?[0-9]{3})\b/)?.[1]?.replace(/ /, '-'));
    add('IFSC', all.match(/\bIFSC\s*(CODE)?\s*:?\s*([A-Z]{4}0[A-Z0-9]{6})\b/)?.[2]);
    add('Account number', labelled(upper, /ACCOUNT\s*(NO|NUMBER)|\bACC\s*NO/, /\b([0-9][0-9 -]{4,18}[0-9])\b/), true);
    const type = /SAVINGS|SAVER\b/.test(all) ? 'Savings account' : /TERM DEPOSIT|FIXED DEPOSIT/.test(all) ? 'Term deposit' : /CREDIT CARD/.test(all) ? 'Credit card' : 'Bank account';
    return { kind: type, category: 'banking', title: provider ? `${type} with ${provider}` : type, provider: provider ?? providerLine(lines, upper), fields };
  }

  if (/AMOUNT\s*DUE|TAX\s*INVOICE|DUE\s*DATE|PAY\s*BY|BILL/.test(all)) {
    const type = BILL_TYPES.find(([re]) => re.test(all))?.[1] ?? 'Bill';
    add('Account number', labelled(upper, /(ACCOUNT|CUSTOMER)\s*(NO|NUMBER)|\bNMI\b|\bMIRN\b/, /\b([0-9A-Z][0-9A-Z -]{4,18}[0-9])\b/));
    add('Next due', fmt(labelledDate(upper, /DUE\s*DATE|(PAY|DUE)\s*BY/)));
    add('Usually about', money(all, /AMOUNT\s*DUE|TOTAL\s*DUE|TOTAL\s*AMOUNT/));
    return { kind: type, category: 'bills', title: provider ? `${type} with ${provider}` : type, provider: provider ?? providerLine(lines, upper), fields };
  }

  // Any other personal document (ID card, certificate, payslip) scanned from here.
  if (doc && doc.kind !== 'Document') return personalDoc(doc);
  if (provider) return { kind: 'Document', provider, fields };
  return null;
}

function personalDoc(doc: ScanSuggestion): RecordSuggestion {
  const extra: Field[] = (doc.extra ?? []).map((e) => ({ label: e.label, value: e.value, secret: !!e.secret }));
  const fields: Field[] = [...extra];
  if (doc.docNumber) fields.unshift({ label: 'Document number', value: doc.docNumber, secret: true });
  if (doc.expiresOn) fields.push({ label: 'Expires', value: fmt(doc.expiresOn)!, secret: false });
  return {
    kind: doc.kind,
    category: 'documents',
    title: doc.title,
    provider: doc.issuer,
    fields,
    personal: { docType: doc.docType ?? 'other', title: doc.title, issuer: doc.issuer, docNumber: doc.docNumber, expiresOn: doc.expiresOn, tags: doc.tags, extra },
  };
}

function findProvider(all: string): string | null {
  for (const p of PROVIDERS) {
    const re = new RegExp(`(^|[^A-Z0-9])${p.toUpperCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^A-Z0-9]|$)`);
    if (re.test(all)) return p === 'CommBank' ? 'Commonwealth Bank' : p;
  }
  return null;
}

function providerLine(lines: string[], upper: string[]): string | undefined {
  return issuerLine(lines, upper, /PTY\.? LTD|LIMITED|\bLTD\b|INSURANCE (COMPANY|GROUP|AUSTRALIA)|\bBANK\b|SUPER FUND/) ?? undefined;
}

/** End of the period of insurance: the last date on that line, or a labelled expiry/renewal date. */
function coverEnd(upper: string[]): string | null {
  for (let i = 0; i < upper.length; i++) {
    if (!/PERIOD OF (INSURANCE|COVER)|COVER PERIOD|POLICY PERIOD/.test(upper[i])) continue;
    const ds = [...datesIn(upper[i]), ...datesIn(upper[i + 1] ?? '')];
    if (ds.length) return ds[ds.length - 1];
  }
  return labelledDate(upper, /EXPIRY|EXPIRES|RENEWAL DATE|POLICY END|END DATE|VALID (UNTIL|TO)|COVER ENDS/);
}

function money(all: string, label: RegExp): string | null {
  const re = new RegExp(`(?:${label.source})[^$\\n₹]{0,30}?(?<sym>[$₹]|\\bRS\\.?|\\bINR)\\s?(?<amt>[0-9][0-9,]*(?:\\.[0-9]{2})?)`);
  const g = all.match(re)?.groups;
  if (!g) return null;
  return `${g.sym === '$' ? '$' : '₹'}${g.amt}`;
}

function fmt(iso: string | null): string | null {
  if (!iso) return null;
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}
