import { describe, expect, it } from 'vitest';
import { adultOn, ageOn, isAdult, normaliseBirthday, safetyCode } from './guardian';

const today = new Date(2026, 11, 14);

describe('child birthdays', () => {
  it('reads both date styles and refuses bad or future dates', () => {
    expect(normaliseBirthday('2009-03-07', today)).toBe('2009-03-07');
    expect(normaliseBirthday('7/3/2009', today)).toBe('2009-03-07');
    expect(normaliseBirthday('31/02/2010', today)).toBeNull();
    expect(normaliseBirthday('2030-01-01', today)).toBeNull();
    expect(normaliseBirthday('next year', today)).toBeNull();
  });

  it('works out the 18th birthday and age', () => {
    expect(adultOn('2009-03-07')).toEqual(new Date(2027, 2, 7));
    expect(ageOn('2008-12-14', today)).toBe(18);
    expect(ageOn('2008-12-15', today)).toBe(17);
    expect(isAdult('2008-12-14', today)).toBe(true);
    expect(isAdult('2008-12-15', today)).toBe(false);
  });
});

describe('safety code', () => {
  it('is stable and changes when either key changes', () => {
    const a = safetyCode({ publicKey: 'AAAA', pq: undefined });
    expect(a).toMatch(/^\d{3} \d{3} \d{3} \d{3}$/);
    expect(safetyCode({ publicKey: 'AAAA' })).toBe(a);
    expect(safetyCode({ publicKey: 'AAAB' })).not.toBe(a);
    const pq = { alg: 'X-Wing', publicKey: 'PQ', seedByPassphrase: {}, seedByRecoveryKey: {} } as never;
    expect(safetyCode({ publicKey: 'AAAA', pq })).not.toBe(a);
  });
});
