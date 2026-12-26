import { describe, expect, it } from 'vitest';
import { CATEGORIES, DOC_TYPES } from '../model';
import { suggestFromText } from '../scan-parse';
import { suggestRecordFromText } from '../scan-records';
import { autoTitle, splitForForm } from '../record-forms';
import { COUNTRIES, findKind, packFor } from './index';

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
          expect(findKind(c, t.id, k.name)?.kind, k.name).toBe(k);
          for (const o of k.options?.list ?? []) expect(findKind(c, t.id, o.title)?.option, o.title).toBe(o);
        }
      }
    }
  });

  it('shows no Indian examples on Australian forms', () => {
    expect(JSON.stringify({ d: AU.documents, s: AU.searchExample })).not.toMatch(/10th|12th|marksheet|CBSE|Infosys|roll number/i);
  });

  it('recognises names people and scans give', () => {
    expect(findKind(AU, 'identity', 'NSW driver licence')?.kind.name).toBe('Driver licence');
    expect(findKind(AU, 'education', 'Certificate III in Individual Support')?.option?.title).toBe('Certificate III');
    expect(findKind(AU, 'education', 'My HSC')?.kind.name).toBe('Year 12 certificate');
    expect(findKind(AU, 'identity', 'Indian passport')).toBeNull();
    expect(findKind(AU, 'other', "William's papers")).toBeNull();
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
      expect(findKind(AU, s.docType!, s.title!), s.title).not.toBeNull();
    });
  }

  it('still reads a super statement with a product USI as super', () => {
    expect(suggestRecordFromText(['AustralianSuper', 'Member statement', 'Member number 1234567', 'USI STA0100AU'])).toMatchObject({ category: 'investments', kind: 'Super' });
  });
});
