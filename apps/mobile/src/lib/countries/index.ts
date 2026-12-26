import type { Contact, Field } from '../model';
import { AU } from './au';
import { CN } from './cn';
import { GB } from './gb';
import { IN } from './in';
import { SG } from './sg';
import { US } from './us';
import type { CountryPack, DocCountry, DocKind, DocOption } from './types';

export type { CountryPack, DocCountry, DocKind, DocOption } from './types';

const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Countries people can say they live in. The first is what everyone starts with. */
export const COUNTRIES: CountryPack[] = [AU];

export const packFor = (code: string | null | undefined): CountryPack => COUNTRIES.find((c) => c.code === code) ?? COUNTRIES[0];

/** The last choice in every document list. */
export const SOMETHING_ELSE = 'Something else';

const ofPack = (p: CountryPack): DocCountry => ({
  code: p.code,
  name: p.name,
  kinds: Object.fromEntries(Object.entries(p.documents).map(([t, d]) => [t, d.kinds])) as DocCountry['kinds'],
});

/** Every country with its own document lists. Any other country is typed in, and its documents by name. */
export const DOC_COUNTRIES: DocCountry[] = [...COUNTRIES.map(ofPack), IN, CN, SG, GB, US];

/** The listed country someone means, also for "UK" or "usa". */
export const docCountry = (name: string): DocCountry | undefined => {
  const n = plain(name);
  return n ? DOC_COUNTRIES.find((c) => [c.name, ...(c.aliases ?? [])].some((x) => plain(x) === n)) : undefined;
};

/** A typed country as we save it: the listed name when we know it. */
export const countryName = (typed: string) => docCountry(typed)?.name ?? typed.trim();

/** Details kept with a document from another country. They have their own boxes on the form. */
export const COUNTRY_LABEL = 'Country';
export const TRANSLATION_LABEL = 'English translation';
export const COPY_LABEL = 'How to get another copy';
export const TRANSLATIONS = ['Not needed, already in English', 'I have one', 'Still to get'];
const same = (label: string, f: Field) => f.label.trim().toLowerCase() === label.toLowerCase();
export const detail = (fields: Field[], label: string) => fields.find((f) => same(label, f))?.value.trim() ?? '';
export const withoutOrigin = (fields: Field[]) => fields.filter((f) => ![COUNTRY_LABEL, TRANSLATION_LABEL, COPY_LABEL].some((l) => same(l, f)));

/** The person who can help the family in that country, kept among the record's contacts. */
const HELPER = /^Can help in /;
export const helperOf = (contacts: Contact[] | undefined) => contacts?.find((c) => HELPER.test(c.role));

/** Everything about where a document is from, as saved with the record. */
export function originParts(
  o: { country: string; home: string; label: boolean; translation: string; copy: string; helper: string; phone: string },
  contacts: Contact[] | undefined,
): { fields: Field[]; contacts: Contact[] | undefined } {
  const country = countryName(o.country);
  const abroad = !!country && country !== o.home;
  const fields = [
    ...(country && (abroad || o.label) ? [{ label: COUNTRY_LABEL, value: country }] : []),
    ...(abroad && o.translation ? [{ label: TRANSLATION_LABEL, value: o.translation }] : []),
    ...(abroad && o.copy.trim() ? [{ label: COPY_LABEL, value: o.copy.trim() }] : []),
  ];
  const others = (contacts ?? []).filter((c) => !HELPER.test(c.role));
  const helper = o.helper.trim() || o.phone.trim();
  const all = abroad && helper ? [...others, { name: o.helper.trim() || 'Contact', role: `Can help in ${country}`, phone: o.phone.trim() || undefined }] : others;
  return { fields, contacts: all.length ? all : undefined };
}

/** "Higher School Certificate (HSC)" can be found as either half. */
const names = (title: string) => {
  const m = title.match(/^(.*?)\s*\(([^)]+)\)(.*)$/);
  return m ? [title, (m[1] + m[3]).trim(), ...(/[A-Z]{2}/.test(m[2]) ? [m[2]] : [])] : [title];
};

/** Which listed document a name belongs to, for example "NSW driver licence". The longest match wins. */
export function findKind(kinds: DocKind[], title: string): { kind: DocKind; option?: DocOption } | null {
  const t = ` ${plain(title)} `;
  let best: { kind: DocKind; option?: DocOption } | null = null;
  let length = 0;
  for (const kind of kinds) {
    for (const option of [undefined, ...(kind.options?.list ?? [])]) {
      for (const n of names(option?.title ?? kind.name)) {
        const p = plain(n);
        if (p.length > length && t.includes(` ${p} `)) {
          best = { kind, option };
          length = p.length;
        }
      }
    }
  }
  return best;
}
