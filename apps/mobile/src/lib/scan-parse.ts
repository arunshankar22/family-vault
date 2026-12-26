import type { DocType } from './model';

/**
 * Turns text read from a scanned document into suggested details for the Add document form.
 *
 * The text comes from on-device text recognition (Apple Vision on iPhone, ML Kit on Android)
 * and never leaves the phone: this file only looks at strings. The user checks every
 * suggestion before anything is saved, so the rules below prefer missing a field over
 * guessing a wrong one (numbers are checked with their check digits where the card has one).
 */

export interface ScanSuggestion {
  /** What we think the document is, shown to the user ("Passport", "PAN card"). */
  kind: string;
  docType?: DocType;
  title?: string;
  /** The country that issued it, when the paper makes that plain. */
  country?: string;
  issuer?: string;
  docNumber?: string;
  /** YYYY-MM-DD */
  expiresOn?: string;
  tags: string[];
  /** Other labelled details from the card (employer, name, serial number), kept as record details. */
  extra?: Array<{ label: string; value: string; secret?: boolean }>;
}

/** Text blocks or lines as the recogniser returns them. */
export function suggestFromText(blocks: string[]): ScanSuggestion | null {
  const lines = blocks
    .flatMap((b) => b.split(/\r?\n/))
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  if (!lines.length) return null;
  const upper = lines.map((l) => l.toUpperCase());
  const all = upper.join('\n');

  return (
    passport(lines, upper, all) ??
    singapore(lines, upper, all) ??
    pan(lines, upper, all) ??
    aadhaar(upper, all) ??
    medicare(upper, all) ??
    licence(upper, all) ??
    overseasPapers(lines, upper, all) ??
    australianPapers(lines, upper, all) ??
    certificate(lines, upper, all) ??
    work(lines, upper, all) ??
    generic(lines, upper)
  );
}

// ---------- Passports (machine-readable zone first, then printed labels) ----------

const COUNTRIES: Record<string, { adj: string; issuer: string; name: string }> = {
  AUS: { adj: 'Australian', issuer: 'Australian Passport Office', name: 'Australia' },
  IND: { adj: 'Indian', issuer: 'Ministry of External Affairs, India', name: 'India' },
  NZL: { adj: 'New Zealand', issuer: 'Department of Internal Affairs, New Zealand', name: 'New Zealand' },
  GBR: { adj: 'British', issuer: 'HM Passport Office', name: 'United Kingdom' },
  USA: { adj: 'US', issuer: 'U.S. Department of State', name: 'United States' },
  CAN: { adj: 'Canadian', issuer: 'Passport Canada', name: 'Canada' },
  LKA: { adj: 'Sri Lankan', issuer: 'Department of Immigration and Emigration, Sri Lanka', name: 'Sri Lanka' },
  PAK: { adj: 'Pakistani', issuer: 'Directorate General of Immigration and Passports, Pakistan', name: 'Pakistan' },
  BGD: { adj: 'Bangladeshi', issuer: 'Department of Immigration and Passports, Bangladesh', name: 'Bangladesh' },
  NPL: { adj: 'Nepali', issuer: 'Department of Passports, Nepal', name: 'Nepal' },
  SGP: { adj: 'Singapore', issuer: 'Immigration & Checkpoints Authority, Singapore', name: 'Singapore' },
  MYS: { adj: 'Malaysian', issuer: 'Immigration Department of Malaysia', name: 'Malaysia' },
  PHL: { adj: 'Philippine', issuer: 'Department of Foreign Affairs, Philippines', name: 'Philippines' },
  CHN: { adj: 'Chinese', issuer: 'National Immigration Administration, China', name: 'China' },
  IRL: { adj: 'Irish', issuer: 'Passport Office, Ireland', name: 'Ireland' },
  ZAF: { adj: 'South African', issuer: 'Department of Home Affairs, South Africa', name: 'South Africa' },
};

function passport(lines: string[], upper: string[], all: string): ScanSuggestion | null {
  const mrz = readMrz(upper);
  if (mrz) {
    const c = COUNTRIES[mrz.country];
    return {
      kind: 'Passport',
      docType: 'identity',
      title: c ? `${c.adj} passport` : 'Passport',
      issuer: c?.issuer,
      country: c?.name,
      docNumber: mrz.number,
      expiresOn: mrz.expiry,
      tags: ['passport', 'travel', 'ID'],
    };
  }
  if (!/\bPASSPORT\b|\bPASSEPORT\b|पासपोर्ट/.test(all)) return null;
  const country = /AUSTRALIA/.test(all) ? 'AUS' : /REPUBLIC OF INDIA|भारत गणराज्य/.test(all) ? 'IND' : /NEW ZEALAND/.test(all) ? 'NZL' : undefined;
  const c = country ? COUNTRIES[country] : undefined;
  const number = labelled(upper, /PASSPORT\s*(NO|NUMBER|N°)\b|DOCUMENT\s*(NO|NUMBER)/, /\b([A-Z]{1,2}[0-9]{7})\b/);
  return {
    kind: 'Passport',
    docType: 'identity',
    title: c ? `${c.adj} passport` : 'Passport',
    issuer: c?.issuer,
    country: c?.name,
    docNumber: number ?? undefined,
    expiresOn: labelledDate(upper, /DATE OF EXPIRY|EXPIRY|EXPIRES|VALID UNTIL/) ?? undefined,
    tags: ['passport', 'travel', 'ID'],
  };
}

/** ICAO 9303 TD3 (passport) lines: 2 x 44 characters. Recognisers often add spaces or read < as « or K. */
export function readMrz(upper: string[]): { country: string; number: string; expiry: string } | null {
  const cleaned = upper.map((l) => l.replace(/[«‹]/g, '<').replace(/\s+/g, ''));
  for (let i = 0; i < cleaned.length; i++) {
    const l1 = cleaned[i];
    if (!/^P[A-Z<][A-Z<]{3}/.test(l1) || !l1.includes('<<')) continue;
    for (const l2 of cleaned.slice(i + 1, i + 3)) {
      if (l2.length < 28) continue;
      const number = l2.slice(0, 9);
      const numberCheck = l2[9];
      const expiry = l2.slice(21, 27);
      const expiryCheck = l2[27];
      if (!/^[0-9]{6}$/.test(expiry)) continue;
      if (mrzCheck(expiry) !== expiryCheck) continue;
      if (mrzCheck(number) !== numberCheck) continue;
      const country = l1.slice(2, 5).replace(/</g, '');
      const yy = Number(expiry.slice(0, 2));
      const iso = `${2000 + yy}-${expiry.slice(2, 4)}-${expiry.slice(4, 6)}`;
      return { country, number: number.replace(/</g, ''), expiry: validIso(iso) ? iso : '' };
    }
  }
  return null;
}

/** ICAO check digit: weights 7, 3, 1; letters A=10..Z=35; < = 0. */
export function mrzCheck(s: string): string {
  let sum = 0;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    const v = ch === '<' ? 0 : /[0-9]/.test(ch) ? Number(ch) : /[A-Z]/.test(ch) ? ch.charCodeAt(0) - 55 : NaN;
    if (Number.isNaN(v)) return '?';
    sum += v * [7, 3, 1][i % 3];
  }
  return String(sum % 10);
}

// ---------- India: PAN and Aadhaar ----------

function pan(lines: string[], upper: string[], all: string): ScanSuggestion | null {
  const label = /INCOME\s*TAX\s*DEPARTMENT|PERMANENT\s*ACCOUNT\s*NUMBER|आयकर विभाग/.test(all);
  // 4th letter is the holder type (P = person, C = company, H = HUF, ...).
  const m = all.match(/\b([A-Z]{3}[ABCFGHJLPT][A-Z][0-9]{4}[A-Z])\b/);
  if (!label && !m) return null;
  if (!label && m && !/\bPAN\b|GOVT|GOVERNMENT/.test(all)) return null;
  return {
    kind: 'PAN card',
    docType: 'identity',
    title: 'PAN card',
    issuer: 'Income Tax Department, India',
    country: 'India',
    docNumber: m?.[1],
    tags: ['PAN', 'tax', 'India', 'ID'],
  };
}

function aadhaar(upper: string[], all: string): ScanSuggestion | null {
  const label = /AADHAAR|AADHAR|आधार|UNIQUE IDENTIFICATION AUTHORITY|\bUIDAI\b/.test(all);
  if (!label) return null;
  let number: string | undefined;
  // 12 digits in groups of 4, not part of the 16-digit VID.
  for (const m of all.matchAll(/(?<![0-9] ?)([2-9][0-9]{3}) ?([0-9]{4}) ?([0-9]{4})(?! ?[0-9])/g)) {
    const digits = m[1] + m[2] + m[3];
    if (verhoeffValid(digits)) {
      number = `${m[1]} ${m[2]} ${m[3]}`;
      break;
    }
  }
  return {
    kind: 'Aadhaar card',
    docType: 'identity',
    title: 'Aadhaar card',
    issuer: 'UIDAI, Government of India',
    country: 'India',
    docNumber: number,
    tags: ['Aadhaar', 'India', 'ID'],
  };
}

const VD = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
  [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
  [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
  [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
  [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
  [6, 5, 9, 8, 7, 1, 0, 4, 3, 2],
  [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
  [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
  [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
];
const VP = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
  [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
  [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
  [9, 4, 5, 3, 1, 2, 6, 8, 7, 0],
  [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
  [2, 7, 9, 3, 8, 0, 6, 4, 1, 5],
  [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
];

/** Aadhaar numbers end in a Verhoeff check digit. */
export function verhoeffValid(digits: string): boolean {
  let c = 0;
  const rev = digits.split('').reverse().map(Number);
  for (let i = 0; i < rev.length; i++) c = VD[c][VP[i % 8][rev[i]]];
  return c === 0;
}

// ---------- Australia: Medicare and driver licences ----------

function medicare(upper: string[], all: string): ScanSuggestion | null {
  if (!/MEDICARE/.test(all)) return null;
  let number: string | undefined;
  // 10 digits printed "2123 45670 1": 8 digits, a check digit, then the card issue number.
  for (const m of all.matchAll(/(?<![0-9])([2-6][0-9]{3}) ?([0-9]{5}) ?([0-9])(?![0-9])/g)) {
    const d = (m[1] + m[2].slice(0, 4)).split('').map(Number);
    const sum = d.reduce((s, x, i) => s + x * [1, 3, 7, 9][i % 4], 0);
    if (sum % 10 === Number(m[2][4])) {
      number = `${m[1]} ${m[2]} ${m[3]}`;
      break;
    }
  }
  // "VALID TO 05/2028" (or 05/28): the card is valid to the end of that month.
  const v = all.match(/VALID\s*TO\s*:?\s*([0-9]{1,2})\s*[/.-]\s*([0-9]{2,4})/);
  return {
    kind: 'Medicare card',
    docType: 'identity',
    title: 'Medicare card',
    issuer: 'Services Australia (Medicare)',
    docNumber: number,
    expiresOn: v ? endOfMonth(Number(v[1]), year(v[2])) : undefined,
    tags: ['Medicare', 'health'],
  };
}

const AU_STATES: Array<{ re: RegExp; name: string; issuer: string }> = [
  { re: /NEW SOUTH WALES|\bNSW\b|SERVICE NSW/, name: 'NSW', issuer: 'Transport for NSW' },
  { re: /VICTORIA|VICROADS|\bVIC\b/, name: 'Victorian', issuer: 'VicRoads' },
  { re: /QUEENSLAND|\bQLD\b/, name: 'Queensland', issuer: 'Department of Transport and Main Roads, Queensland' },
  { re: /WESTERN AUSTRALIA/, name: 'WA', issuer: 'Department of Transport, Western Australia' },
  { re: /SOUTH AUSTRALIA/, name: 'SA', issuer: 'Department for Infrastructure and Transport, South Australia' },
  { re: /TASMANIA/, name: 'Tasmanian', issuer: 'Department of State Growth, Tasmania' },
  { re: /AUSTRALIAN CAPITAL TERRITORY|\bACT\b/, name: 'ACT', issuer: 'Access Canberra' },
  { re: /NORTHERN TERRITORY/, name: 'NT', issuer: 'Motor Vehicle Registry, Northern Territory' },
];

function licence(upper: string[], all: string): ScanSuggestion | null {
  if (!/DRIV(ER|ER'?S|ERS|ING)\s*LICEN[CS]E|\bLICEN[CS]E\s*(NO|NUMBER)\b|\bDL\s*NO\b/.test(all)) return null;
  const india = /UNION OF INDIA|INDIAN UNION|TRANSPORT DEPARTMENT|\bRTO\b|GOVT\.? OF|GOVERNMENT OF [A-Z]+ ?(PRADESH|NADU|BENGAL)?/.test(all) && /DRIVING LICEN[CS]E/.test(all);
  const state = india ? undefined : AU_STATES.find((s) => s.re.test(all));
  const number =
    labelled(upper, /LICEN[CS]E\s*(NO|NUMBER|N°)|\bDL\s*NO/, india ? /\b([A-Z]{2}[ -]?[0-9]{2}[ -]?[0-9]{4}[ -]?[0-9]{7})\b/ : /\b([A-Z0-9]{5,12})\b/) ??
    (india ? all.match(/\b([A-Z]{2}[0-9]{2}[ -]?[0-9]{11})\b/)?.[1] : undefined);
  const expiresOn = labelledDate(upper, /EXPIRY|EXPIRES|VALID\s*(TO|TILL|UNTIL|UPTO)|VALIDITY\s*\(?NT\)?|\bEXP\b/) ?? latestFutureDate(all);
  return {
    kind: 'Driver licence',
    docType: 'identity',
    title: india ? 'Indian driving licence' : state ? `${state.name} driver licence` : 'Driver licence',
    issuer: india ? 'Regional Transport Office, India' : state?.issuer,
    country: india ? 'India' : state ? 'Australia' : undefined,
    docNumber: number ?? undefined,
    expiresOn: expiresOn ?? undefined,
    tags: ['licence', 'driving', 'ID'],
  };
}

// ---------- Certificates and work documents ----------

/** Well-known papers from the other countries we list, by the names printed on them. */
const OVERSEAS: Array<{ re: RegExp; title: string; country: string; docType: DocType; tags: string[] }> = [
  { re: /OVERSEAS CITIZEN OF INDIA/, title: 'OCI card', country: 'India', docType: 'identity', tags: ['OCI', 'ID'] },
  { re: /ELECTION COMMISSION OF INDIA/, title: 'Voter ID card', country: 'India', docType: 'identity', tags: ['ID'] },
  { re: /\bFORM\s*(NO\.?\s*)?16\b[\s\S]*(INCOME[- ]TAX|TAX DEDUCTED)/, title: 'Form 16', country: 'India', docType: 'work', tags: ['tax'] },
  { re: /\bFORM\s*(NO\.?\s*)?130\b[\s\S]*(INCOME[- ]TAX|TAX DEDUCTED)/, title: 'Form 130', country: 'India', docType: 'work', tags: ['tax'] },
  { re: /GENERAL CERTIFICATE OF SECONDARY EDUCATION|\bGCSE\b/, title: 'GCSE certificates', country: 'United Kingdom', docType: 'education', tags: ['school', 'GCSE'] },
  { re: /\bP60\b[\s\S]*END OF YEAR|END OF YEAR CERTIFICATE[\s\S]*\bP60\b/, title: 'P60', country: 'United Kingdom', docType: 'work', tags: ['tax'] },
  { re: /\bP45\b[\s\S]*(LEAVING|EMPLOYEE)/, title: 'P45', country: 'United Kingdom', docType: 'work', tags: ['tax'] },
  { re: /\bW-2\b[\s\S]*WAGE AND TAX|WAGE AND TAX STATEMENT/, title: 'Form W-2', country: 'United States', docType: 'work', tags: ['tax'] },
  { re: /\bIR8A\b/, title: 'Form IR8A', country: 'Singapore', docType: 'work', tags: ['tax'] },
];

function overseasPapers(lines: string[], upper: string[], all: string): ScanSuggestion | null {
  const hit = OVERSEAS.find((p) => p.re.test(all));
  if (!hit) return null;
  const { title, country, docType, tags } = hit;
  const issuer = docType === 'work' ? issuerLine(lines, upper, /PTY\.? LTD|LIMITED|\bLTD\b|\bINC\b|\bLLC\b|\bPLC\b/) : null;
  return { kind: title, title, country, docType, issuer: issuer ?? undefined, tags };
}

/** Papers whose wording would otherwise read as a school certificate, or as nothing we know. */
function australianPapers(lines: string[], upper: string[], all: string): ScanSuggestion | null {
  if (/AUSTRALIAN CITIZENSHIP|CITIZENSHIP CERTIFICATE|CERTIFICATE OF .*CITIZENSHIP/.test(all) && /CERTIFICATE|EVIDENCE/.test(all)) {
    const australian = /AUSTRALIA/.test(all);
    return {
      kind: 'Citizenship certificate',
      docType: 'identity',
      title: australian ? 'Australian citizenship certificate' : 'Citizenship certificate',
      issuer: australian ? 'Department of Home Affairs' : undefined,
      docNumber: labelled(upper, /CERTIFICATE\s*(NO|NUMBER)|EVIDENCE\s*(NO|NUMBER)/, /\b([A-Z0-9/-]{4,20})\b/) ?? undefined,
      tags: ['citizenship', 'ID'],
    };
  }
  if (/IMMICARD/.test(all)) {
    return {
      kind: 'ImmiCard',
      docType: 'identity',
      title: 'ImmiCard',
      issuer: 'Department of Home Affairs',
      docNumber: labelled(upper, /(IMMICARD|CARD)\s*(NO|NUMBER)/, /\b([A-Z]{3}[0-9]{6})\b/) ?? undefined,
      expiresOn: labelledDate(upper, /EXPIRY|EXPIRES|VALID\s*(TO|UNTIL)/) ?? undefined,
      tags: ['visa', 'ID'],
    };
  }
  if (/AUSTRALIAN TERTIARY ADMISSION RANK|\bATAR\b/.test(all) && !/HIGHER EDUCATION PROVIDER|ENTRY REQUIREMENT/.test(all)) {
    return {
      kind: 'ATAR statement',
      docType: 'education',
      title: 'ATAR statement',
      issuer: issuerLine(lines, upper, /ADMISSIONS? CENTRE/) ?? undefined,
      docNumber: labelled(upper, /(APPLICANT|APPLICATION|STUDENT|UAC)\s*(ID|NO|NUMBER)/, /\b([A-Z0-9]{5,12})\b/) ?? undefined,
      tags: ['school', 'ATAR'],
    };
  }
  if (/INCOME STATEMENT|PAYG PAYMENT SUMMARY/.test(all) && /TAXATION OFFICE|\bATO\b|MYGOV|PAYER|EMPLOYER/.test(all)) {
    const summary = /PAYMENT SUMMARY/.test(all);
    return {
      kind: summary ? 'Payment summary' : 'Income statement',
      docType: 'work',
      title: summary ? 'Payment summary' : 'Income statement',
      issuer: /TAXATION OFFICE|\bATO\b/.test(all) && !summary ? 'Australian Taxation Office' : undefined,
      tags: ['tax'],
    };
  }
  if (/WORKING WITH CHILDREN|\bWWCC?\b/.test(all) && /CHECK|CLEARANCE|\bCARD\b/.test(all)) {
    return {
      kind: 'Working with children check',
      docType: 'work',
      title: 'Working with children check',
      docNumber:
        all.match(/\b(WWC[0-9]{7}[EV])\b/)?.[1] ??
        labelled(upper, /(CARD|CHECK|CLEARANCE|WWCC?|REGISTRATION|APPLICATION)\s*(NO|NUMBER)/, /\b([A-Z0-9-]*[0-9][A-Z0-9-]{4,15})\b/) ??
        undefined,
      expiresOn: labelledDate(upper, /EXPIRY|EXPIRES|VALID\s*(TO|UNTIL)/) ?? undefined,
      tags: ['WWCC'],
    };
  }
  if (/SEPARATION CERTIFICATE/.test(all)) {
    return { kind: 'Employment separation certificate', docType: 'work', title: 'Employment separation certificate', tags: ['Centrelink'] };
  }
  return null;
}

const ISSUER_WORDS = /UNIVERSITY|COLLEGE|INSTITUTE|SCHOOL|BOARD OF|CENTRAL BOARD|ACADEMY|TAFE|COUNCIL|STANDARDS|REGISTRY|AUTHORITY|DEPARTMENT/;

function certificate(lines: string[], upper: string[], all: string): ScanSuggestion | null {
  if (/BIRTH CERTIFICATE|CERTIFICATE OF BIRTH|BIRTHS,? DEATHS/.test(all) && /BIRTH/.test(all)) {
    return {
      kind: 'Birth certificate',
      docType: 'identity',
      title: 'Birth certificate',
      issuer: issuerLine(lines, upper, /REGISTRY|REGISTRAR|BIRTHS/) ?? 'Registry of Births, Deaths and Marriages',
      docNumber: labelled(upper, /REGISTRATION\s*(NO|NUMBER)|CERTIFICATE\s*(NO|NUMBER)/, /\b([A-Z0-9/-]{4,20})\b/) ?? undefined,
      tags: ['birth', 'certificate', 'ID'],
    };
  }
  if (/MARRIAGE CERTIFICATE|CERTIFICATE OF MARRIAGE/.test(all)) {
    return {
      kind: 'Marriage certificate',
      docType: 'other',
      title: 'Marriage certificate',
      issuer: issuerLine(lines, upper, /REGISTRY|REGISTRAR/) ?? undefined,
      docNumber: labelled(upper, /REGISTRATION\s*(NO|NUMBER)|CERTIFICATE\s*(NO|NUMBER)/, /\b([A-Z0-9/-]{4,20})\b/) ?? undefined,
      tags: ['marriage', 'certificate'],
    };
  }
  const edu = /CERTIFICATE|DIPLOMA|DEGREE|BACHELOR|MASTER OF|DOCTOR OF|MARKSHEET|MARK SHEET|STATEMENT OF MARKS|TRANSCRIPT|SECONDARY SCHOOL|HIGHER SECONDARY|ACADEMIC RECORD|GRADUAT|STATEMENT OF ATTAINMENT|RECORD OF (SCHOOL )?ACHIEVEMENT|RECORD OF RESULTS/;
  if (!edu.test(all)) return null;
  const degreeIdx = upper.findIndex((l) => /^(BACHELOR|MASTER|DOCTOR|DIPLOMA|ADVANCED DIPLOMA|GRADUATE CERTIFICATE|CERTIFICATE (I|II|III|IV)\b)/.test(l));
  const titleIdx =
    degreeIdx >= 0
      ? degreeIdx
      : upper.findIndex((l) => /MARKSHEET|MARK SHEET|STATEMENT OF MARKS|TRANSCRIPT|SECONDARY SCHOOL|CERTIFICATE|STATEMENT OF ATTAINMENT|RECORD OF (SCHOOL )?ACHIEVEMENT|RECORD OF RESULTS/.test(l) && l.length <= 60);
  const title = titleIdx >= 0 ? tidy(lines[titleIdx]) : 'Certificate';
  const tags = ['certificate'];
  if (/MARKSHEET|MARK SHEET|STATEMENT OF MARKS/.test(all)) tags.push('marks');
  if (/SECONDARY SCHOOL EXAMINATION|CLASS X\b|10TH/.test(all)) tags.push('10th');
  if (/SENIOR SCHOOL CERTIFICATE|HIGHER SECONDARY|CLASS XII|12TH/.test(all)) tags.push('12th');
  if (/UNIVERSITY|BACHELOR|MASTER OF|DEGREE/.test(all)) tags.push('degree');
  const india = /CENTRAL BOARD OF SECONDARY EDUCATION|\bCBSE\b|INDIAN SCHOOL CERTIFICATE|MARKSHEET|MARK SHEET/.test(all);
  const usi = labelled(upper, /\bUSI\b|UNIQUE STUDENT IDENTIFIER/, /\b([A-Z0-9]{10})\b/);
  return {
    kind: 'Certificate',
    docType: 'education',
    title,
    issuer: issuerLine(lines, upper, ISSUER_WORDS) ?? undefined,
    docNumber:
      labelled(upper, /CERTIFICATE\s*(NO|NUMBER)|ROLL\s*(NO|NUMBER)|REGISTRATION\s*(NO|NUMBER)|SERIAL\s*(NO|NUMBER)|STUDENT\s*(ID|NO|NUMBER)/, /\b([A-Z0-9/-]{4,20})\b/) ??
      undefined,
    ...(india ? { country: 'India' } : {}),
    tags,
    ...(usi ? { extra: [{ label: 'USI', value: usi }] } : {}),
  };
}

function work(lines: string[], upper: string[], all: string): ScanSuggestion | null {
  const m = all.match(/PAYSLIP|PAY SLIP|PAY ADVICE|OFFER LETTER|LETTER OF OFFER|EMPLOYMENT CONTRACT|CONTRACT OF EMPLOYMENT|STATEMENT OF SERVICE|EXPERIENCE CERTIFICATE|RELIEVING LETTER|REFERENCE LETTER|PAYMENT SUMMARY/);
  if (!m) return null;
  const kind = tidy(m[0].toLowerCase());
  return {
    kind: cap(kind),
    docType: 'work',
    title: cap(kind),
    issuer: issuerLine(lines, upper, /PTY\.? LTD|LIMITED|\bLTD\b|\bINC\b|PRIVATE|CORPORATION|SERVICES/) ?? undefined,
    tags: ['work', kind.split(' ')[0]],
  };
}

/**
 * Any other card or document: read "Label" then value (same line or the line below), the way most
 * ID cards are printed, so cards we have no rules for still fill in their name, number and issuer.
 */
function generic(lines: string[], upper: string[]): ScanSuggestion | null {
  const all = upper.join('\n');
  const idLike = /\bCARD\b|\bPASS\b|PERMIT|IDENTITY|\bVISA\b|RESIDEN|LICEN[CS]E|REPUBLIC OF|GOVERNMENT OF|MINISTRY|DEPARTMENT OF/.test(all);
  const expiresOn = labelledDate(upper, /DATE OF EXPIRY|EXPIRY|EXPIRES|VALID\s*(TO|UNTIL|TILL|THRU|THROUGH)/);
  const docNumber =
    labelled(upper, /\b(ID|CARD|DOCUMENT|PERMIT|PASS|SERIAL|REFERENCE|REF|FIN|NRIC|CERTIFICATE)\s*(NO|NUMBER|N°|#)?\b\.?:?/, /\b([A-Z0-9][A-Z0-9/-]{4,19})\b/) ??
    labelled(upper, /\b(NO|NUMBER|N°)\b\.?/, /\b([A-Z0-9][A-Z0-9/-]{4,19})\b/);
  const extra: Array<{ label: string; value: string; secret?: boolean }> = [];
  const name = labelText(lines, upper, /^(FULL\s*)?NAME\b|^SURNAME\b|^HOLDER\b/);
  if (name) extra.push({ label: 'Name on card', value: name });
  const employer = labelText(lines, upper, /^EMPLOYER\b|^COMPANY\b|^ORGANI[SZ]ATION\b/);
  if (employer) extra.push({ label: 'Employer', value: employer });
  const nationality = labelText(lines, upper, /^NATIONALITY\b|^CITIZENSHIP\b/);
  if (nationality) extra.push({ label: 'Nationality', value: nationality });
  if (!idLike && !expiresOn && !docNumber) return null;
  if (!idLike) return { kind: 'Document', expiresOn: expiresOn ?? undefined, docNumber: docNumber ?? undefined, tags: [], extra };
  const heading = upper.findIndex((l) => /\bCARD\b|\bPASS\b|PERMIT|IDENTITY|\bVISA\b|LICEN[CS]E/.test(l) && !/\bACT\b|^(ID|CARD|PASS)\s*(NO|NUMBER)/.test(l) && l.length <= 50);
  const issuer = issuerLine(lines, upper, /MINISTRY|DEPARTMENT|AUTHORITY|GOVERNMENT OF|COMMISSION|AGENCY|OFFICE\b/);
  return {
    kind: 'ID card',
    docType: 'identity',
    title: heading >= 0 ? tidy(lines[heading]) : 'ID card',
    issuer: issuer ?? undefined,
    docNumber: docNumber ?? undefined,
    expiresOn: expiresOn ?? undefined,
    tags: ['ID'],
    extra,
  };
}

// ---------- Singapore: passes and NRIC/FIN ----------

const SG_PASSES: Array<[RegExp, string]> = [
  [/PERSONALISED EMPLOYMENT PASS/, 'Personalised Employment Pass'],
  [/EMPLOYMENT PASS/, 'Employment Pass'],
  [/\bS PASS\b/, 'S Pass'],
  [/WORK PERMIT/, 'Work Permit'],
  [/DEPENDANT'?S? PASS/, "Dependant's Pass"],
  [/LONG[- ]TERM VISIT PASS/, 'Long-Term Visit Pass'],
  [/ENTREPASS/, 'EntrePass'],
  [/\bONE PASS\b|OVERSEAS NETWORKS/, 'ONE Pass'],
  [/TRAINING EMPLOYMENT PASS/, 'Training Employment Pass'],
  [/STUDENT'?S? PASS/, "Student's Pass"],
];

function singapore(lines: string[], upper: string[], all: string): ScanSuggestion | null {
  const sg = /SINGAPORE|MINISTRY OF MANPOWER|\bMOM\b|\bICA\b|IMMIGRATION & CHECKPOINTS|IMMIGRATION AND CHECKPOINTS/.test(all);
  if (!sg) return null;
  const pass = SG_PASSES.find(([re]) => re.test(all))?.[1];
  const nric = !pass && /IDENTITY CARD|\bNRIC\b/.test(all);
  if (!pass && !nric) return null;
  // NRIC/FIN: letter, 7 digits, check letter. Prefer one whose check letter is right.
  const candidates = [...all.matchAll(/\b([STFGM][0-9]{7}[A-Z])\b/g)].map((m) => m[1]);
  const docNumber = candidates.find(nricValid) ?? labelled(upper, /\bFIN\b|\bNRIC\b|IDENTITY\s*CARD\s*NO/, /\b([STFGM][0-9]{7}[A-Z])\b/) ?? undefined;
  const extra: Array<{ label: string; value: string; secret?: boolean }> = [];
  const employer = labelText(lines, upper, /^EMPLOYER\b/);
  if (employer) extra.push({ label: 'Employer', value: employer });
  const name = labelText(lines, upper, /^NAME\b/);
  if (name) extra.push({ label: 'Name on card', value: name });
  // Card serial number, printed on its own (e.g. K1234567), not the FIN.
  const serial = all.match(/\b(?:SERIAL\s*(?:NO|NUMBER)\.?:?\s*)?([A-Z][0-9]{7})\b(?![A-Z])/);
  if (serial && serial[1] !== docNumber?.slice(0, 8)) extra.push({ label: 'Card serial number', value: serial[1] });
  return {
    kind: pass ? `Singapore ${pass}` : 'Singapore NRIC',
    docType: 'identity',
    title: pass ? `Singapore ${pass}` : 'Singapore identity card (NRIC)',
    country: 'Singapore',
    issuer: pass ? 'Ministry of Manpower, Singapore' : 'Immigration & Checkpoints Authority, Singapore',
    docNumber,
    expiresOn: labelledDate(upper, /DATE OF EXPIRY|EXPIRY|VALID\s*(TO|UNTIL|TILL)/) ?? undefined,
    tags: pass ? ['Singapore', 'work pass', 'visa', 'ID'] : ['Singapore', 'NRIC', 'ID'],
    extra,
  };
}

/** Singapore NRIC/FIN check letter (S/T and F/G series; M series is accepted when well formed). */
export function nricValid(id: string): boolean {
  const m = id.match(/^([STFGM])([0-9]{7})([A-Z])$/);
  if (!m) return false;
  const [, prefix, digits, check] = m;
  let sum = digits.split('').reduce((s, d, i) => s + Number(d) * [2, 7, 6, 5, 4, 3, 2][i], 0);
  if (prefix === 'T' || prefix === 'G') sum += 4;
  if (prefix === 'M') return true;
  const table = prefix === 'S' || prefix === 'T' ? 'JZIHGFEDCBA' : 'XWUTRQPNMLK';
  return table[sum % 11] === check;
}

/** Text after a label at the start of a line, or the whole next line when the label stands alone. */
export function labelText(lines: string[], upper: string[], label: RegExp): string | null {
  for (let i = 0; i < upper.length; i++) {
    const m = upper[i].match(label);
    if (!m) continue;
    const after = lines[i].slice((m.index ?? 0) + m[0].length).replace(/^[\s.:/-]+/, '').trim();
    const value = after || (lines[i + 1] ?? '').trim();
    if (value && value.length <= 80 && /[A-Za-z]/.test(value)) return tidy(value);
  }
  return null;
}

// ---------- Helpers ----------

/** A value after a label on the same line, or on the next line. */
export function labelled(upper: string[], label: RegExp, value: RegExp): string | null {
  for (let i = 0; i < upper.length; i++) {
    const m = upper[i].match(label);
    if (!m) continue;
    const after = upper[i].slice((m.index ?? 0) + m[0].length).replace(/^[\s.:#-]+/, '');
    for (const text of [after, upper[i + 1] ?? '']) {
      const v = text.match(value);
      if (v && /[0-9]/.test(v[1])) return v[1].replace(/\s+/g, ' ');
    }
  }
  return null;
}

export function labelledDate(upper: string[], label: RegExp): string | null {
  for (let i = 0; i < upper.length; i++) {
    const m = upper[i].match(label);
    if (!m) continue;
    const after = upper[i].slice((m.index ?? 0) + m[0].length);
    const d = firstDate(after) ?? firstDate(upper[i + 1] ?? '');
    if (d) return d;
  }
  return null;
}

const MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

/** Dates as printed on Australian and Indian documents: day first. */
export function datesIn(text: string): string[] {
  const out: Array<[number, string]> = [];
  const push = (at: number, y: number, m: number, d: number) => {
    const iso = `${y}-${pad(m)}-${pad(d)}`;
    if (validIso(iso)) out.push([at, iso]);
  };
  for (const m of text.matchAll(/\b([0-9]{4})-([0-9]{2})-([0-9]{2})\b/g)) push(m.index!, +m[1], +m[2], +m[3]);
  for (const m of text.matchAll(/\b([0-9]{1,2})\s*[/.-]\s*([0-9]{1,2})\s*[/.-]\s*([0-9]{4}|[0-9]{2})\b/g)) push(m.index!, year(m[3]), +m[2], +m[1]);
  for (const m of text.matchAll(/\b([0-9]{1,2})[\s-]*(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)[A-Z]*\.?[\s-]*([0-9]{4}|[0-9]{2})\b/g))
    push(m.index!, year(m[3]), MON.indexOf(m[2]) + 1, +m[1]);
  return out.sort((a, b) => a[0] - b[0]).map((x) => x[1]);
}

const firstDate = (text: string) => datesIn(text.toUpperCase())[0] ?? null;

function latestFutureDate(all: string): string | null {
  const today = new Date().toISOString().slice(0, 10);
  const future = datesIn(all).filter((d) => d > today).sort();
  return future.length ? future[future.length - 1] : null;
}

export function issuerLine(lines: string[], upper: string[], words: RegExp): string | null {
  const i = upper.findIndex((l) => words.test(l) && l.length <= 80 && !/CERTIFY|THIS IS TO/.test(l));
  return i >= 0 ? tidy(lines[i]) : null;
}

/** "UNIVERSITY OF SYDNEY" becomes "University of Sydney"; mixed-case lines are kept. */
export function tidy(line: string): string {
  const t = line.replace(/[|_*~]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (t !== t.toUpperCase()) return t.slice(0, 80);
  const small = new Set(['of', 'and', 'for', 'the', 'in', 'to']);
  return t
    .toLowerCase()
    .split(' ')
    .map((w, i) => (i > 0 && small.has(w) ? w : /^(nsw|act|nt|wa|sa|cbse|icse|tafe|uidai|pan|rto|ii|iii|iv)$/.test(w) ? w.toUpperCase() : cap(w)))
    .join(' ')
    .slice(0, 80);
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const pad = (n: number) => String(n).padStart(2, '0');
const year = (s: string) => (s.length === 2 ? 2000 + Number(s) : Number(s));
function endOfMonth(m: number, y: number): string | undefined {
  if (m < 1 || m > 12) return undefined;
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${y}-${pad(m)}-${pad(last)}`;
}
function validIso(iso: string): boolean {
  const [y, m, d] = iso.split('-').map(Number);
  if (y < 1900 || y > 2100) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}
