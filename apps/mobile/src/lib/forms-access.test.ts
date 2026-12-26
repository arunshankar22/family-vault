import { describe, expect, it } from 'vitest';
import { defaultSees, isSecretLabel, layerFor, nomineeLayers, signInLayer, splitSecrets } from './access';
import { CATEGORIES } from './model';
import { packFor } from './countries';
import { autoTitle, joinFromForm, splitForForm, typeFromScan } from './record-forms';

const RECORD_FORMS = packFor('AU').forms;

describe('who can see what', () => {
  it('uses the vault choice, and keeps the old rules until the question is answered', () => {
    expect(layerFor('now')).toBe(1);
    expect(layerFor('afterEmergency')).toBe(2);
    expect(defaultSees(null)).toBe('now');
    expect(defaultSees({ kind: 'settings', familySees: 'afterEmergency' })).toBe('afterEmergency');
    expect(signInLayer(null)).toBe(2);
    expect(signInLayer({ kind: 'settings', familySees: 'now' })).toBe(3);
    expect(nomineeLayers(false)).toEqual([1, 2]);
  });

  it('knows passwords and PINs by name, and nothing else', () => {
    for (const l of ['PIN', 'Card PIN', 'pin number', 'Password', 'Wi-Fi password', 'Passcode', 'Security code', 'CVV', 'Recovery key', 'Safe combination', 'Alarm code'])
      expect(isSecretLabel(l), l).toBe(true);
    for (const l of ['Account number', 'BSB', 'Passport number', 'Policy number', 'PayID', 'Member number', 'Shipping address', 'IFSC code', 'Opinion'])
      expect(isSecretLabel(l), l).toBe(false);
  });

  it('separates secrets and drops empty or old shown/hidden marks', () => {
    expect(
      splitSecrets([
        { label: ' BSB ', value: '062-000' },
        { label: 'Account number', value: '1234 5678', secret: true },
        { label: 'PIN', value: '0000' },
        { label: '', value: 'x' },
        { label: 'PayID', value: ' ' },
      ]),
    ).toEqual({
      open: [{ label: 'BSB', value: '062-000' }, { label: 'Account number', value: '1234 5678' }],
      secret: [{ label: 'PIN', value: '0000' }],
    });
  });
});

describe('ready-made fields', () => {
  it('every category has a form with unique labels and no built-in password box', () => {
    for (const c of CATEGORIES) {
      const labels = RECORD_FORMS[c.id].fields.map((f) => f.label.toLowerCase());
      expect(new Set(labels).size, c.id).toBe(labels.length);
      expect(labels.some(isSecretLabel), c.id).toBe(false);
    }
  });

  it('banking asks for the Australian details', () => {
    expect([RECORD_FORMS.banking.provider.label, ...RECORD_FORMS.banking.fields.map((f) => f.label)]).toEqual([
      'Bank name', 'Account name', 'BSB', 'Account number', 'Account type', 'Bank phone number or branch',
    ]);
  });

  it('names records in plain words', () => {
    const type = (label: string, value: string) => [{ label, value }];
    expect(autoTitle(RECORD_FORMS.banking, 'banking', 'CommBank', type('Account type', 'Everyday'))).toBe('CommBank everyday account');
    expect(autoTitle(RECORD_FORMS.banking, 'banking', 'CommBank', [])).toBe('CommBank account');
    expect(autoTitle(RECORD_FORMS.banking, 'banking', 'ANZ', type('Account type', 'Credit card'))).toBe('ANZ credit card');
    expect(autoTitle(RECORD_FORMS.insurance, 'insurance', 'NRMA', type('Type of insurance', 'Car'))).toBe('NRMA car insurance');
    expect(autoTitle(RECORD_FORMS.insurance, 'insurance', 'NRMA', type('Type of insurance', 'Other'))).toBe('NRMA insurance');
    expect(autoTitle(RECORD_FORMS.bills, 'bills', 'Origin', type('Type of bill', 'Gas'))).toBe('Origin gas');
    expect(autoTitle(RECORD_FORMS.property, 'property', 'Westpac', [])).toBe('');
  });

  it('keeps every saved detail when a record is opened and saved again', () => {
    const saved = [
      { label: 'account NUMBER', value: '1' },
      { label: 'PayID', value: '0400' },
      { label: 'Account number', value: '2' },
    ];
    const { ready, others } = splitForForm(RECORD_FORMS.banking, saved);
    expect(ready).toEqual({ 'Account number': '1' });
    expect(joinFromForm(RECORD_FORMS.banking, ready, others)).toEqual([
      { label: 'Account number', value: '1' },
      { label: 'PayID', value: '0400' },
      { label: 'Account number', value: '2' },
    ]);
  });

  it('picks the type from a scan', () => {
    expect(typeFromScan(RECORD_FORMS.banking, 'banking', 'Savings account')).toEqual({ label: 'Account type', value: 'Savings' });
    expect(typeFromScan(RECORD_FORMS.insurance, 'insurance', 'Home insurance')).toEqual({ label: 'Type of insurance', value: 'Home and contents' });
    expect(typeFromScan(RECORD_FORMS.banking, 'banking', 'Bank account')).toBeNull();
  });
});
