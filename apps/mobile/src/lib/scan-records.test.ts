import { describe, expect, it } from 'vitest';
import { suggestRecordFromText } from './scan-records';

// Made-up documents only.
describe('records read from a scan', () => {
  it('reads a home insurance certificate', () => {
    const s = suggestRecordFromText([
      'NRMA Insurance',
      'Certificate of Insurance - Home and Contents',
      'Policy number: HOM123456789',
      'Period of insurance 01/07/2026 to 01/07/2027',
      'Insured address 12 Sample Street, Parramatta NSW 2150',
      'Total annual premium $1,842.55',
    ]);
    expect(s).toMatchObject({ category: 'insurance', title: 'Home and contents insurance with NRMA', provider: 'NRMA' });
    expect(s!.fields).toEqual(
      expect.arrayContaining([
        { label: 'Policy number', value: 'HOM123456789', secret: false },
        { label: 'Cover ends', value: '01/07/2027', secret: false },
        { label: 'Premium', value: '$1,842.55', secret: false },
      ]),
    );
  });

  it('reads a car policy with a registration', () => {
    const s = suggestRecordFromText(['AAMI', 'Comprehensive Car Insurance', 'Policy No. MOT-998877', 'Registration ABC12D', 'Expiry date 15 Mar 2027']);
    expect(s).toMatchObject({ category: 'insurance', title: 'Car insurance with AAMI' });
    expect(s!.fields.map((f) => f.label)).toEqual(['Policy number', 'Cover ends', 'Registration']);
  });

  it('reads a bank statement and hides the account number', () => {
    const s = suggestRecordFromText(['Commonwealth Bank', 'Account statement', 'NetBank Saver', 'BSB 062 000', 'Account number 1234 5678']);
    expect(s).toMatchObject({ category: 'banking', title: 'Savings account with Commonwealth Bank' });
    expect(s!.fields).toEqual([
      { label: 'BSB', value: '062-000', secret: false },
      { label: 'Account number', value: '1234 5678', secret: true },
    ]);
  });

  it('reads a super statement', () => {
    const s = suggestRecordFromText(['AustralianSuper', 'Annual statement', 'Member number 87654321', 'Closing balance $123,456.78']);
    expect(s).toMatchObject({ category: 'investments', title: 'Super with AustralianSuper' });
    expect(s!.fields).toEqual(expect.arrayContaining([{ label: 'Member number', value: '87654321', secret: false }]));
  });

  it('reads an electricity bill', () => {
    const s = suggestRecordFromText(['AGL', 'Tax invoice', 'Electricity', 'Account number 9988 7766 55', 'Amount due $245.10', 'Due date 20/01/2027']);
    expect(s).toMatchObject({ category: 'bills', title: 'Electricity with AGL' });
    expect(s!.fields).toEqual(expect.arrayContaining([{ label: 'Usually about', value: '$245.10', secret: false }]));
  });

  it('reads a home loan', () => {
    const s = suggestRecordFromText(['Westpac', 'Home loan statement', 'Loan account number 123-456-789', 'Loan balance $512,000.00']);
    expect(s).toMatchObject({ category: 'property', title: 'Home loan with Westpac' });
  });

  it('falls back to a personal document', () => {
    const s = suggestRecordFromText(['INCOME TAX DEPARTMENT', 'GOVT. OF INDIA', 'ABCPE1234F']);
    expect(s).toMatchObject({ category: 'documents', title: 'PAN card', provider: 'Income Tax Department, India' });
    expect(s!.fields).toEqual([{ label: 'Document number', value: 'ABCPE1234F', secret: true }]);
  });

  it('does not mistake words like "interest" for a provider, and returns nothing for plain text', () => {
    expect(suggestRecordFromText(['Points of interest', 'the rest of the day'])).toBeNull();
  });

  it('spots a Singapore Employment Pass picked while adding insurance, and offers Personal documents', () => {
    const s = suggestRecordFromText(['EMPLOYMENT PASS', 'Employment of Foreign Manpower Act', 'REPUBLIC OF SINGAPORE', 'MINISTRY OF MANPOWER', 'Employer', 'SAMPLE TECH PTE. LTD.', 'Name', 'TEST PERSON', 'FIN', 'G7654321L', 'K7654321']);
    expect(s).toMatchObject({ category: 'documents', title: 'Singapore Employment Pass', provider: 'Ministry of Manpower, Singapore' });
    expect(s!.personal).toMatchObject({ docType: 'identity', docNumber: 'G7654321L' });
    expect(s!.fields[0]).toEqual({ label: 'Document number', value: 'G7654321L', secret: true });
    expect(s!.fields.map((f) => f.label)).toEqual(['Document number', 'Employer', 'Name on card', 'Card serial number']);
  });
});
