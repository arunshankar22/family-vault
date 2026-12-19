import { describe, expect, it, vi } from 'vitest';

vi.mock('expo', () => ({ requireOptionalNativeModule: () => null }));
vi.mock('react-native', () => ({ Platform: { OS: 'ios' } }));

const { parseAiAnswer } = await import('./ai-extract');
const { mergeDocument, mergeRecord } = await import('./ai-merge');
const { suggestFromText, mrzCheck } = await import('./scan-parse');
const { suggestRecordFromText } = await import('./scan-records');

// A made-up card whose layout the rules do not know.
const text = ['KINGDOM OF SAMPLELAND', 'FOREIGN WORKER CARD', 'Holder: TEST PERSON', 'Sponsor: SAMPLE CO', 'Card ID: FW-2231-889', 'Valid thru 31 Aug 2029'];

describe('on-device AI answers', () => {
  it('accepts a good answer, even wrapped in a code fence', () => {
    const raw =
      '```json\n' +
      JSON.stringify({
        kind: 'Foreign worker card',
        category: 'documents',
        docType: 'identity',
        title: 'Samplelandic foreign worker card',
        issuer: 'Kingdom of Sampleland',
        documentNumber: 'FW-2231-889',
        expiryDate: '2029-08-31',
        tags: ['work', 'visa'],
        details: [
          { label: 'Holder', value: 'TEST PERSON', sensitive: false },
          { label: 'Sponsor', value: 'SAMPLE CO', sensitive: false },
        ],
      }) +
      '\n```';
    const ai = parseAiAnswer(raw, text.join('\n'));
    expect(ai).toMatchObject({ category: 'documents', docType: 'identity', docNumber: 'FW-2231-889', expiresOn: '2029-08-31' });
    expect(ai!.details).toHaveLength(2);
  });

  it('drops numbers and details that are not in the scanned text, unknown categories and bad dates', () => {
    const raw = JSON.stringify({
      kind: 'Card',
      category: 'spaceships',
      docType: 'alien',
      title: 'Card',
      documentNumber: 'INVENTED-123',
      expiryDate: '31/08/2029',
      details: [{ label: 'Blood group', value: 'O+', sensitive: true }],
    });
    const ai = parseAiAnswer(raw, text.join('\n'));
    expect(ai).toMatchObject({ title: 'Card' });
    expect(ai!.category).toBeUndefined();
    expect(ai!.docType).toBeUndefined();
    expect(ai!.docNumber).toBeUndefined();
    expect(ai!.expiresOn).toBeUndefined();
    expect(ai!.details).toEqual([]);
  });

  it('returns null for an answer that is not JSON', () => {
    expect(parseAiAnswer('Sorry, I cannot help with that.', 'x')).toBeNull();
  });
});

describe('merging AI with the built-in rules', () => {
  it('keeps the check-digit verified passport number over the model', () => {
    const line2 = `PA9876543${mrzCheck('PA9876543')}AUS850101${mrzCheck('850101')}F330630${mrzCheck('330630')}`.padEnd(42, '<') + '<0';
    const rules = suggestFromText(['P<AUSCITIZEN<<SAMPLE<<<<<<<<<<<<<<<<<<<<<<<<<', line2]);
    expect(rules?.title).toBe('Australian passport');
    const ai = parseAiAnswer(
      JSON.stringify({ kind: 'Passport', category: 'documents', docType: 'identity', title: 'Passport', issuer: 'Australian Passport Office', documentNumber: 'PA9876543', expiryDate: '2033-06-30' }),
      'PA9876543',
    );
    const m = mergeDocument(rules, ai);
    expect(m).toMatchObject({ method: 'ai', title: 'Australian passport', docNumber: 'PA9876543', expiresOn: '2033-06-30' });
  });

  it('uses the model for a card the rules do not know, in Add record', () => {
    const ai = parseAiAnswer(
      JSON.stringify({ kind: 'Foreign worker card', category: 'documents', docType: 'identity', title: 'Foreign worker card', issuer: 'Kingdom of Sampleland', documentNumber: 'FW-2231-889', expiryDate: '2029-08-31', details: [{ label: 'Sponsor', value: 'SAMPLE CO', sensitive: false }] }),
      text.join('\n'),
    );
    const m = mergeRecord(suggestRecordFromText(text), ai);
    expect(m).toMatchObject({ method: 'ai', category: 'documents', title: 'Foreign worker card', personal: { docType: 'identity', docNumber: 'FW-2231-889' } });
    expect(m!.fields[0]).toEqual({ label: 'Document number', value: 'FW-2231-889', secret: true });
  });

  it('labels the number by category for a policy', () => {
    const src = 'Sample Insurer\nPolicy POL-55443\nCover until 01/02/2028\nPremium $900.00';
    const ai = parseAiAnswer(JSON.stringify({ kind: 'Home insurance', category: 'insurance', title: 'Home insurance with Sample Insurer', issuer: 'Sample Insurer', documentNumber: 'POL-55443', expiryDate: '2028-02-01', details: [{ label: 'Premium', value: '$900.00', sensitive: false }] }), src);
    const m = mergeRecord(suggestRecordFromText(src.split('\n')), ai);
    expect(m!.fields.slice(0, 3)).toEqual([
      { label: 'Policy number', value: 'POL-55443', secret: false },
      { label: 'Cover ends', value: '01/02/2028', secret: false },
      { label: 'Premium', value: '$900.00', secret: false },
    ]);
  });

  it('falls back to the rules when there is no model', () => {
    expect(mergeDocument(suggestFromText(['MEDICARE', 'VALID TO 05/2028']), null)).toMatchObject({ method: 'rules', kind: 'Medicare card' });
  });
});
