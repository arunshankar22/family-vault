import { describe, expect, it } from 'vitest';
import { datesIn, mrzCheck, nricValid, readMrz, suggestFromText, verhoeffValid } from './scan-parse';

// All numbers below are made up (synthetic data only). Check digits are computed so they pass.

function verhoeffDigit(base: string): string {
  for (let d = 0; d < 10; d++) if (verhoeffValid(base + d)) return String(d);
  throw new Error('no digit');
}
function medicareNumber(first8: string): string {
  const sum = first8.split('').map(Number).reduce((s, x, i) => s + x * [1, 3, 7, 9][i % 4], 0);
  return `${first8.slice(0, 4)} ${first8.slice(4)}${sum % 10} 1`;
}
function mrzLine2(number: string, nat: string, dob: string, sex: string, expiry: string) {
  const n = number.padEnd(9, '<');
  return `${n}${mrzCheck(n)}${nat}${dob}${mrzCheck(dob)}${sex}${expiry}${mrzCheck(expiry)}`.padEnd(42, '<') + '<0';
}

describe('passport', () => {
  it('reads the ICAO specimen', () => {
    const r = readMrz(['P<UTOERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<', 'L898902C36UTO7408122F1204159ZE184226B<<<<<10']);
    expect(r).toEqual({ country: 'UTO', number: 'L898902C3', expiry: '2012-04-15' });
  });

  it('fills an Australian passport from its machine-readable lines, even with spaces and « from the recogniser', () => {
    const s = suggestFromText([
      'AUSTRALIA PASSPORT',
      'Type P  Code AUS  Passport No. PA9876543',
      'P<AUSCITIZEN<<SAMPLE<<<<<<<<<<<<<<<<<<<<<<<<<'.replace(/<</g, '« '),
      mrzLine2('PA9876543', 'AUS', '850101', 'F', '330630'),
    ]);
    expect(s).toMatchObject({
      kind: 'Passport',
      docType: 'identity',
      title: 'Australian passport',
      issuer: 'Australian Passport Office',
      docNumber: 'PA9876543',
      expiresOn: '2033-06-30',
    });
    expect(s!.tags).toContain('passport');
  });

  it('ignores MRZ lines whose check digit is wrong, and falls back to the printed labels', () => {
    const bad = mrzLine2('N1234567', 'IND', '900101', 'M', '310101').replace(/^N1234567<(\d)/, (m, d) => `N1234567<${(Number(d) + 1) % 10}`);
    const s = suggestFromText(['REPUBLIC OF INDIA', 'PASSPORT', 'Passport No. N1234567', 'Date of Expiry 01/01/2031', 'P<INDSAMPLE<<TEST<<<<<<<<<<<<<<<<<<<<<<<<<<<<', bad]);
    expect(s).toMatchObject({ title: 'Indian passport', docNumber: 'N1234567', expiresOn: '2031-01-01' });
  });
});

describe('India', () => {
  it('reads a PAN card', () => {
    const s = suggestFromText(['आयकर विभाग INCOME TAX DEPARTMENT', 'GOVT. OF INDIA', 'Permanent Account Number Card', 'ABCPE1234F', 'SAMPLE NAME']);
    expect(s).toMatchObject({ kind: 'PAN card', title: 'PAN card', docNumber: 'ABCPE1234F', issuer: 'Income Tax Department, India' });
    expect(s!.expiresOn).toBeUndefined();
  });

  it('reads an Aadhaar number only when its check digit is right, and skips the 16-digit VID', () => {
    const base = '23456789012';
    const good = base + verhoeffDigit(base);
    const wrong = base + ((Number(verhoeffDigit(base)) + 1) % 10);
    const vid = '9123 4567 8901 2345';
    const s = suggestFromText(['Government of India', 'Sample Person', `VID : ${vid}`, `${wrong.slice(0, 4)} ${wrong.slice(4, 8)} ${wrong.slice(8)}`, `${good.slice(0, 4)} ${good.slice(4, 8)} ${good.slice(8)}`, 'आधार - आम आदमी का अधिकार']);
    expect(s).toMatchObject({ kind: 'Aadhaar card', docNumber: `${good.slice(0, 4)} ${good.slice(4, 8)} ${good.slice(8)}` });
  });
});

describe('Australia', () => {
  it('reads a Medicare card and its valid-to month', () => {
    const num = medicareNumber('29501234');
    const s = suggestFromText(['medicare', num, '1 SAMPLE PERSON', '2 SAMPLE CHILD', 'VALID TO 05/2028']);
    expect(s).toMatchObject({ kind: 'Medicare card', docNumber: num, expiresOn: '2028-05-31', issuer: 'Services Australia (Medicare)' });
  });

  it('does not take a Medicare-looking number that fails the check', () => {
    const s = suggestFromText(['MEDICARE', '2950 12345 0', 'VALID TO 11/27']);
    expect(s!.docNumber).toBeUndefined();
    expect(s!.expiresOn).toBe('2027-11-30');
  });

  it('reads a NSW driver licence', () => {
    const s = suggestFromText(['NEW SOUTH WALES', 'DRIVER LICENCE', 'SAMPLE PERSON', 'Licence No.', '12345678', 'Card Number 2012345678', 'Expiry', '14 AUG 2029', 'Date of Birth 01 JAN 1985']);
    expect(s).toMatchObject({ title: 'NSW driver licence', issuer: 'Transport for NSW', docNumber: '12345678', expiresOn: '2029-08-14' });
  });

  it('reads a Victorian licence without an expiry label by taking the latest future date', () => {
    const s = suggestFromText(['VICTORIA AUSTRALIA', 'DRIVER LICENCE', 'LICENCE NO 987654321', 'DATE OF BIRTH 02-03-1980', '20-09-2031']);
    expect(s).toMatchObject({ title: 'Victorian driver licence', issuer: 'VicRoads', docNumber: '987654321', expiresOn: '2031-09-20' });
  });
});

describe('certificates and work', () => {
  it('reads a university degree', () => {
    const s = suggestFromText(['THE UNIVERSITY OF SYDNEY', 'This is to certify that', 'SAMPLE PERSON', 'has been admitted to the degree of', 'Bachelor of Engineering (Honours)', 'Certificate No: US-2019-00451']);
    expect(s).toMatchObject({ docType: 'education', title: 'Bachelor of Engineering (Honours)', issuer: 'The University of Sydney', docNumber: 'US-2019-00451' });
    expect(s!.tags).toContain('degree');
  });

  it('reads a 10th marksheet', () => {
    const s = suggestFromText(['CENTRAL BOARD OF SECONDARY EDUCATION', 'SECONDARY SCHOOL EXAMINATION 2010', 'MARKSHEET CUM CERTIFICATE OF PERFORMANCE', 'Roll No. 1234567']);
    expect(s).toMatchObject({ docType: 'education', issuer: 'Central Board of Secondary Education', docNumber: '1234567' });
    expect(s!.tags).toEqual(expect.arrayContaining(['marks', '10th']));
  });

  it('reads a birth certificate as identity', () => {
    const s = suggestFromText(['NSW Registry of Births Deaths & Marriages', 'BIRTH CERTIFICATE', 'Registration Number 1985/012345']);
    expect(s).toMatchObject({ docType: 'identity', title: 'Birth certificate', issuer: 'NSW Registry of Births Deaths & Marriages', docNumber: '1985/012345' });
  });

  it('reads a payslip as work', () => {
    const s = suggestFromText(['SAMPLE CO PTY LTD', 'PAYSLIP', 'Pay period 01/11/2026 - 30/11/2026']);
    expect(s).toMatchObject({ docType: 'work', title: 'Payslip', issuer: 'Sample Co Pty Ltd' });
  });
});

describe('fallbacks', () => {
  it('returns nothing for text with nothing useful', () => {
    expect(suggestFromText([])).toBeNull();
    expect(suggestFromText(['Hello there', 'just a photo of a cat'])).toBeNull();
  });

  it('finds a labelled expiry on any document', () => {
    expect(suggestFromText(['Gym membership', 'Valid until 31 Dec 2027'])).toMatchObject({ kind: 'Document', expiresOn: '2027-12-31' });
  });

  it('reads day-first dates in the common formats and rejects impossible ones', () => {
    expect(datesIn('01/02/2030 3.4.31 2032-05-06 7 JUL 2033 31/02/2030')).toEqual(['2030-02-01', '2031-04-03', '2032-05-06', '2033-07-07']);
  });
});

describe('Singapore and unknown ID cards', () => {
  const finFor = (prefix: 'S' | 'T' | 'F' | 'G', digits: string) => {
    for (const c of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') if (nricValid(`${prefix}${digits}${c}`)) return `${prefix}${digits}${c}`;
    throw new Error('no letter');
  };

  it('knows the NRIC/FIN check letters', () => {
    expect(finFor('S', '1234567')).toBe('S1234567D');
    expect(finFor('G', '1234567')).toBe('G1234567X');
    expect(nricValid('S1234567A')).toBe(false);
  });

  it('reads a made-up Employment Pass laid out label above value', () => {
    const fin = finFor('G', '7654321');
    const s = suggestFromText([
      'EMPLOYMENT PASS',
      'Employment of Foreign Manpower Act (Chapter 91A)',
      'REPUBLIC OF SINGAPORE',
      'MINISTRY OF MANPOWER',
      'Employer',
      'SAMPLE TECH PTE. LTD.',
      'Name',
      'TEST PERSON SAMPLE',
      'FIN',
      fin,
      'K7654321',
    ]);
    expect(s).toMatchObject({
      kind: 'Singapore Employment Pass',
      docType: 'identity',
      title: 'Singapore Employment Pass',
      issuer: 'Ministry of Manpower, Singapore',
      docNumber: fin,
    });
    expect(s!.extra).toEqual([
      { label: 'Employer', value: 'Sample Tech Pte. Ltd.' },
      { label: 'Name on card', value: 'Test Person Sample' },
      { label: 'Card serial number', value: 'K7654321' },
    ]);
  });

  it('reads a work permit with an expiry', () => {
    const s = suggestFromText(['WORK PERMIT', 'Ministry of Manpower Singapore', 'FIN F1234567N', 'Date of Expiry 30-06-2028']);
    expect(s).toMatchObject({ title: 'Singapore Work Permit', expiresOn: '2028-06-30' });
  });

  it('reads an ID card it has no rules for, label then value', () => {
    const s = suggestFromText([
      'REPUBLIC OF EXAMPLELAND',
      'RESIDENCE PERMIT',
      'Department of Immigration',
      'Name',
      'SAMPLE PERSON',
      'Permit No.',
      'RP-0099887',
      'Date of expiry 12/03/2030',
    ]);
    expect(s).toMatchObject({ kind: 'ID card', docType: 'identity', title: 'Residence Permit', issuer: 'Department of Immigration', docNumber: 'RP-0099887', expiresOn: '2030-03-12' });
    expect(s!.extra).toEqual([{ label: 'Name on card', value: 'Sample Person' }]);
  });
});
