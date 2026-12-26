import { describe, expect, it } from 'vitest';
import { CATEGORIES, DOC_TYPES } from '../model';
import { suggestFromText } from '../scan-parse';
import { suggestRecordFromText } from '../scan-records';
import { autoTitle, splitForForm } from '../record-forms';
import { COUNTRIES, countryName, detail, DOC_COUNTRIES, docCountry, findKind, helperOf, originParts, packFor, withoutOrigin } from './index';

const AU = packFor('AU');

describe('countries', () => {
  it('starts with Australia, also for a country we do not know', () => {
    expect(COUNTRIES[0].code).toBe('AU');
    expect(packFor(null)).toBe(AU);
    expect(packFor('XX')).toBe(AU);
  });

  it('each country has a full set of lists and forms, and recognises its own documents', () => {
    for (const c of COUNTRIES) {
      for (const cat of CATEGORIES) {
        expect(c.forms[cat.id], cat.id).toBeTruthy();
        expect(c.categoryExamples[cat.id], cat.id).toBeTruthy();
      }
      for (const t of DOC_TYPES) {
        const { kinds } = c.documents[t.id];
        expect(new Set(kinds.map((k) => k.name)).size).toBe(kinds.length);
        for (const k of kinds) {
          expect(findKind(c.documents[t.id].kinds, k.name)?.kind, k.name).toBe(k);
          for (const o of k.options?.list ?? []) expect(findKind(c.documents[t.id].kinds, o.title)?.option, o.title).toBe(o);
        }
      }
    }
  });

  it('shows no Indian examples on Australian forms', () => {
    expect(JSON.stringify({ d: AU.documents, s: AU.searchExample })).not.toMatch(/10th|12th|marksheet|CBSE|Infosys|roll number/i);
  });

  it('recognises names people and scans give', () => {
    expect(findKind(AU.documents.identity.kinds, 'NSW driver licence')?.kind.name).toBe('Driver licence');
    expect(findKind(AU.documents.education.kinds, 'Certificate III in Individual Support')?.option?.title).toBe('Certificate III');
    expect(findKind(AU.documents.education.kinds, 'My HSC')?.kind.name).toBe('Year 12 certificate');
    expect(findKind(AU.documents.identity.kinds, 'Indian passport')).toBeNull();
    expect(findKind(AU.documents.other.kinds, "William's papers")).toBeNull();
  });

  it('keeps a renamed box filled for records saved before', () => {
    expect(splitForForm(AU.forms.property, [{ label: 'Agent or body corporate', value: 'Ray' }])).toEqual({ ready: { 'Agent, strata or body corporate': 'Ray' }, others: [] });
  });

  it('keeps abbreviations in made-up names', () => {
    expect(autoTitle(AU.forms.insurance, 'insurance', 'NRMA', [{ label: 'Type of insurance', value: 'CTP (green slip)' }])).toBe('NRMA CTP (green slip) insurance');
  });
});

describe('scanning Australian papers (made-up text)', () => {
  const cases: Array<[string, string[], object]> = [
    ['HSC', ['NSW Education Standards Authority', 'Higher School Certificate', 'Jane Citizen'], { docType: 'education', title: 'Higher School Certificate', issuer: 'NSW Education Standards Authority' }],
    ['HSC record', ['NSW Education Standards Authority', 'HSC Record of Achievement', 'Student Number 12345678'], { docType: 'education', issuer: 'NSW Education Standards Authority', docNumber: '12345678' }],
    ['ATAR', ['Universities Admissions Centre', 'Australian Tertiary Admission Rank', 'ATAR 88.50'], { docType: 'education', title: 'ATAR statement', issuer: 'Universities Admissions Centre' }],
    ['TAFE statement', ['TAFE NSW', 'Statement of Attainment', 'Jane Citizen has attained', 'USI: ABC23DEF45'], { docType: 'education', issuer: 'TAFE NSW', extra: [{ label: 'USI', value: 'ABC23DEF45' }] }],
    ['TAFE certificate', ['TAFE NSW', 'Certificate III in Individual Support', 'USI ABC23DEF45'], { docType: 'education', title: 'Certificate III in Individual Support' }],
    ['citizenship', ['Commonwealth of Australia', 'Certificate of Australian Citizenship', 'Jane Citizen'], { docType: 'identity', title: 'Australian citizenship certificate' }],
    ['ImmiCard', ['ImmiCard', 'Department of Home Affairs', 'Card Number ABC123456'], { docType: 'identity', title: 'ImmiCard', docNumber: 'ABC123456' }],
    ['income statement', ['Australian Taxation Office', 'Income statement', 'Employer ACME Pty Ltd'], { docType: 'work', title: 'Income statement' }],
    ['WWCC', ['Working With Children Check', 'WWC1234567E', 'Expiry 01/02/2029'], { docType: 'work', docNumber: 'WWC1234567E', expiresOn: '2029-02-01' }],
    ['separation certificate', ['Services Australia', 'Employment Separation Certificate'], { docType: 'work' }],
  ];
  for (const [name, lines, want] of cases) {
    it(name, () => {
      expect(suggestFromText(lines)).toMatchObject(want);
      // Scanned from "Add record" it goes to the same place, not to super.
      expect(suggestRecordFromText(lines)).toMatchObject({ category: 'documents', personal: { docType: (want as { docType: string }).docType } });
      const s = suggestFromText(lines)!;
      expect(findKind(AU.documents[s.docType!].kinds, s.title!), s.title).not.toBeNull();
    });
  }

  it('still reads a super statement with a product USI as super', () => {
    expect(suggestRecordFromText(['AustralianSuper', 'Member statement', 'Member number 1234567', 'USI STA0100AU'])).toMatchObject({ category: 'investments', kind: 'Super' });
  });
});

describe('documents from other countries', () => {
  it('lists India, China, Singapore, the UK and the US, and every entry is found by its own name', () => {
    expect(DOC_COUNTRIES.map((c) => c.name)).toEqual(['Australia', 'India', 'China', 'Singapore', 'United Kingdom', 'United States']);
    for (const c of DOC_COUNTRIES) {
      for (const t of DOC_TYPES) {
        const kinds = c.kinds[t.id];
        expect(kinds.length, `${c.name} ${t.id}`).toBeGreaterThan(0);
        expect(new Set(kinds.map((k) => k.name)).size).toBe(kinds.length);
        for (const k of kinds) {
          expect(findKind(kinds, k.name)?.kind, `${c.name} ${k.name}`).toBe(k);
          for (const o of k.options?.list ?? []) expect(findKind(kinds, o.title)?.option, `${c.name} ${o.title}`).toBe(o);
        }
      }
    }
  });

  it('knows other ways to type a country, and keeps the ones it has no list for', () => {
    expect(docCountry('uk')?.name).toBe('United Kingdom');
    expect(countryName(' usa ')).toBe('United States');
    expect(countryName(' Sri Lanka ')).toBe('Sri Lanka');
    expect(docCountry('')).toBeUndefined();
  });

  const o = { country: 'India', home: 'Australia', label: false, translation: 'I have one', copy: 'Ask CBSE', helper: 'Ravi', phone: '+91 98400 00000' };
  const lawyer = { name: 'Sarah', role: 'Lawyer' };

  it('saves the helper as a contact, next to the ones already there, and reads it all back', () => {
    const first = originParts(o, [lawyer]);
    expect(first.contacts).toEqual([lawyer, { name: 'Ravi', role: 'Can help in India', phone: '+91 98400 00000' }]);
    expect(detail(first.fields, 'country')).toBe('India');
    expect(helperOf(first.contacts)?.name).toBe('Ravi');
    expect(originParts({ ...o, helper: 'Meena' }, first.contacts).contacts).toHaveLength(2);
    expect(withoutOrigin([...first.fields, { label: 'Nationality', value: 'Indian' }])).toEqual([{ label: 'Nationality', value: 'Indian' }]);
  });

  it('a document from home keeps no overseas details', () => {
    expect(originParts({ ...o, country: 'Australia' }, [lawyer, { name: 'Ravi', role: 'Can help in India' }])).toEqual({ fields: [], contacts: [lawyer] });
    expect(originParts({ ...o, country: 'Australia', label: true }, undefined)).toEqual({ fields: [{ label: 'Country', value: 'Australia' }], contacts: undefined });
  });

  const scans: Array<[string, string[]]> = [
    ['India', ['CENTRAL BOARD OF SECONDARY EDUCATION', 'MARKS STATEMENT CUM CERTIFICATE', 'SECONDARY SCHOOL EXAMINATION']],
    ['India', ['FORM NO. 16', 'Certificate under the Income-tax Act for tax deducted at source on salary']],
    ['United Kingdom', ['P60 End of Year Certificate', 'Tax year to 5 April 2026']],
    ['United Kingdom', ['Pearson Edexcel', 'General Certificate of Secondary Education']],
    ['United States', ['Form W-2 Wage and Tax Statement', '2025']],
    ['Singapore', ['REPUBLIC OF SINGAPORE', 'IDENTITY CARD NO. S1234567D']],
    ['Singapore', ['2026 FORM IR8A', 'Return of employee remuneration']],
  ];
  for (const [country, lines] of scans) {
    it(`reads ${lines[0]} as ${country}`, () => expect(suggestFromText(lines)?.country).toBe(country));
  }
  it('does not call Australian papers foreign', () => {
    for (const l of [['Higher School Certificate'], ['Medicare', 'VALID TO 05/2028'], ['PAYSLIP', 'Acme Pty Ltd']]) expect(['Australia', undefined]).toContain(suggestFromText(l)?.country);
  });
});
