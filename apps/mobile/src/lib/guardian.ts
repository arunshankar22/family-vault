import { sha256 } from '@noble/hashes/sha2.js';
import type { AccountKeyBundle } from '@familyvault/contract';

/** What a guardian keeps about a child, inside the vault's encrypted name (Layer 1). The server never sees it. */
export interface ChildInfo {
  name: string;
  /** YYYY-MM-DD */
  birthday: string;
}

export const ADULT_AGE = 18;

const parse = (ymd: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(y, mo - 1, d);
  if (date.getFullYear() !== y || date.getMonth() !== mo - 1 || date.getDate() !== d) return null;
  return { y, mo, d };
};

/** Accepts YYYY-MM-DD or DD/MM/YYYY and returns YYYY-MM-DD, or null if it is not a real past date. */
export function normaliseBirthday(input: string, today = new Date()): string | null {
  const s = input.trim();
  const dmy = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s);
  const ymd = dmy ? `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}` : s;
  const p = parse(ymd);
  if (!p) return null;
  if (new Date(p.y, p.mo - 1, p.d).getTime() > today.getTime()) return null;
  if (today.getFullYear() - p.y > 120) return null;
  return ymd;
}

/** The day the child turns 18, as a local date. A 29 February birthday counts from 1 March in other years. */
export function adultOn(birthday: string): Date {
  const p = parse(birthday)!;
  return new Date(p.y + ADULT_AGE, p.mo - 1, p.d);
}

export function ageOn(birthday: string, today = new Date()): number {
  const p = parse(birthday)!;
  let age = today.getFullYear() - p.y;
  if (today.getMonth() < p.mo - 1 || (today.getMonth() === p.mo - 1 && today.getDate() < p.d)) age -= 1;
  return age;
}

export const isAdult = (birthday: string, today = new Date()) => ageOn(birthday, today) >= ADULT_AGE;

/**
 * A short code both phones show for the child's account keys. The guardian compares it with the
 * one on the child's phone before handing over, so a swapped key (even by our own server) is caught.
 */
export function safetyCode(keys: Pick<AccountKeyBundle, 'publicKey' | 'pq'>): string {
  const input = new TextEncoder().encode(`fv-safety-v1|${keys.publicKey}|${keys.pq?.publicKey ?? ''}`);
  const h = sha256(input);
  const groups: string[] = [];
  for (let i = 0; i < 4; i++) {
    const n = ((h[i * 3] << 16) | (h[i * 3 + 1] << 8) | h[i * 3 + 2]) % 1000;
    groups.push(String(n).padStart(3, '0'));
  }
  return groups.join(' ');
}

/** The 18th birthday as YYYY-MM-DD, for display. */
export const adultYmd = (birthday: string) => `${Number(birthday.slice(0, 4)) + ADULT_AGE}${birthday.slice(4)}`;
