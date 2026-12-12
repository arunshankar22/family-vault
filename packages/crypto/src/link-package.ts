import type { B64 } from './types';

/**
 * What an outside-family link contains, before it is sealed on the phone.
 * The browser page that opens a link reads this shape.
 */
export interface LinkPackage {
  v: 1;
  title: string;
  /** Plain words, such as "Insurance". */
  category: string;
  /** Who sent it, as they wrote their name in the app. */
  sharedBy: string;
  /** Optional message to the person receiving the link. */
  message?: string;
  sections: { heading?: string; rows: { label: string; value: string }[] }[];
  files: { name: string; mime: string; data: B64 }[];
  createdAt: string;
}
