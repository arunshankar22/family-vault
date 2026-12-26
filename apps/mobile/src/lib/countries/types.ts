import type { CategoryId, DocType } from '../model';
import type { RecordForm } from '../record-forms';

/** One version of a document, for example the HSC under "Year 12 certificate". */
export interface DocOption {
  /** Saved as the document's name. An abbreviation goes in brackets at the end, so search finds both. */
  title: string;
  /** Shown in the list when it says more than the name, for example "HSC (NSW)". */
  label?: string;
  issuer?: string;
  tags?: string[];
}

/** One document people can pick instead of typing its name. */
export interface DocKind {
  name: string;
  /** Only where one body issues it everywhere in the country. */
  issuer?: string;
  /** What people call the number on it. */
  number: string;
  hint?: string;
  tags?: string[];
  /** A second question, where one entry covers several papers. */
  options?: { label: string; list: DocOption[] };
}

/** A country people can hold documents from, wherever they live now. One file each, listed in index.ts. */
export interface DocCountry {
  code: string;
  name: string;
  /** Other ways people type it. */
  aliases?: string[];
  /** False where papers are in English, so the form does not ask about a translation. */
  mayNeedTranslation?: boolean;
  kinds: Record<DocType, DocKind[]>;
}

/**
 * Everything that depends on the country a person lives in. A new country is one new file like au.ts,
 * added to COUNTRIES in index.ts. It only shapes lists, names and examples on the forms: saved records
 * keep their own names and labels, so they never change when the country does.
 */
export interface CountryPack {
  code: string;
  name: string;
  /** For dates and times shown in the app. */
  locale: string;
  documents: Record<DocType, { example: string; issuer: string; tags: string; number: string; kinds: DocKind[] }>;
  forms: Record<CategoryId, RecordForm>;
  /** One line per category on Add and the home checklist. */
  categoryExamples: Record<CategoryId, string>;
  searchExample: string;
}
