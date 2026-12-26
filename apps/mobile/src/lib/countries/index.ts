import type { DocType, Field } from '../model';
import { AU } from './au';
import type { CountryPack, DocKind, DocOption } from './types';

export type { CountryPack, DocKind, DocOption } from './types';

/** Countries people can say they live in. The first is what everyone starts with. */
export const COUNTRIES: CountryPack[] = [AU];

export const packFor = (code: string | null | undefined): CountryPack => COUNTRIES.find((c) => c.code === code) ?? COUNTRIES[0];

/** The last two choices in every document list. */
export const ANOTHER_COUNTRY = 'From another country';
export const SOMETHING_ELSE = 'Something else';

/** The detail that says which country a document is from. */
export const COUNTRY_LABEL = 'Country';
export const isCountryField = (f: Field) => f.label.trim().toLowerCase() === COUNTRY_LABEL.toLowerCase();

/** "Higher School Certificate (HSC)" can be found as either half. */
const names = (title: string) => {
  const m = title.match(/^(.*?)\s*\(([^)]+)\)(.*)$/);
  return m ? [title, (m[1] + m[3]).trim(), ...(/[A-Z]{2}/.test(m[2]) ? [m[2]] : [])] : [title];
};

/** Which listed document a name belongs to, for example "NSW driver licence". The longest match wins. */
export function findKind(pack: CountryPack, docType: DocType, title: string): { kind: DocKind; option?: DocOption } | null {
  const t = ` ${plain(title)} `;
  let best: { kind: DocKind; option?: DocOption } | null = null;
  let length = 0;
  for (const kind of pack.documents[docType].kinds) {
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

const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
