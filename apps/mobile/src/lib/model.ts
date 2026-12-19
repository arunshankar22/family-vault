import type { Layer } from '@familyvault/crypto';

/**
 * Everything in this file is plaintext that only ever exists on a device.
 * It is encrypted with @familyvault/crypto before it reaches the API.
 */

export type CategoryId =
  | 'banking'
  | 'insurance'
  | 'investments'
  | 'property'
  | 'bills'
  | 'children'
  | 'care'
  | 'overseas'
  | 'digital'
  | 'documents';

export interface Category {
  id: CategoryId;
  title: string;
  icon: string; // MaterialIcons name
  /** Why it matters, shown to the Keeper while adding. */
  why: string;
  /** Prompt for a one-line entry. */
  example: string;
}

export const CATEGORIES: Category[] = [
  { id: 'banking', title: 'Banking', icon: 'account-balance', why: 'Your family will need to know which banks to call and whether they are already authorised.', example: 'Everyday account with CommBank' },
  { id: 'insurance', title: 'Insurance', icon: 'health-and-safety', why: 'Your family will need this to make a claim and keep cover active.', example: 'Home insurance with NRMA' },
  { id: 'investments', title: 'Investments and super', icon: 'savings', why: 'Super and investments often have nominated beneficiaries and their own claim steps.', example: 'Super with AustralianSuper' },
  { id: 'property', title: 'Property', icon: 'home-work', why: 'Titles, mortgages and agents are hard to find without a starting point.', example: 'Home mortgage with Westpac' },
  { id: 'bills', title: 'Household bills', icon: 'receipt-long', why: 'Bills keep running. Your family needs to know what to pay, cancel or transfer.', example: 'Electricity with Origin Energy' },
  { id: 'children', title: "Children's assets", icon: 'child-care', why: 'Guardians need to know what they can do now and what transfers to the child later.', example: 'Education fund for Anika' },
  { id: 'care', title: 'Care plans', icon: 'volunteer-activism', why: 'A guardian should be able to follow the plan from day one.', example: "Dev's therapy routine" },
  { id: 'overseas', title: 'Overseas assets', icon: 'public', why: 'Records in another country are the hardest to trace after a loss.', example: 'SBI savings account in Chennai' },
  { id: 'digital', title: 'Core digital accounts', icon: 'devices', why: 'Email and cloud accounts unlock almost everything else.', example: 'Main Google account (Inactive Account Manager set)' },
  { id: 'documents', title: 'Personal documents', icon: 'folder-open', why: 'IDs, certificates, work records and wills are needed by lawyers, banks and employers.', example: 'Australian passport' },
];

export const categoryById = (id: CategoryId) => CATEGORIES.find((c) => c.id === id)!;

export interface Contact {
  name: string;
  role: string;
  phone?: string;
  why?: string;
}

export interface Field {
  label: string;
  value: string;
  /** Hidden until the reader taps Show. */
  secret?: boolean;
}

export interface Attachment {
  fileId: string;
  name: string;
  mime: string;
  sizeBytes: number;
}

/** Kinds of personal document, shown as tabs on the Personal documents screen. */
export type DocType = 'identity' | 'education' | 'work' | 'other';

export const DOC_TYPES: Array<{ id: DocType; title: string; tab: string; section: string; icon: string; example: string }> = [
  { id: 'identity', title: 'Identity & ID', tab: 'IDs', section: 'Identity & IDs', icon: 'badge', example: 'Australian passport' },
  { id: 'education', title: 'Education', tab: 'Education', section: 'Education & certificates', icon: 'school', example: '10th & 12th marksheets' },
  { id: 'work', title: 'Work & career', tab: 'Work', section: 'Work & career', icon: 'work-history', example: 'Current resume (CV)' },
  { id: 'other', title: 'Other personal', tab: 'Other', section: 'Other personal', icon: 'folder-open', example: 'Will and power of attorney' },
];

export const docTypeById = (id: DocType | undefined) => DOC_TYPES.find((d) => d.id === (id ?? 'other'))!;

/** A record. Most are Layer 1 (what and where); personal documents can be kept in Layer 2. */
export interface RecordContent {
  kind: 'record';
  category: CategoryId;
  /** Personal documents only: which tab it sits under. */
  docType?: DocType;
  /** Personal documents only: expiry date (YYYY-MM-DD), for a reminder before it lapses. */
  expiresOn?: string;
  title: string;
  /** Who it is with. For personal documents: who issued it (e.g. "Australian Passport Office"). */
  provider?: string;
  /** Personal documents only: passport, licence or certificate number. Masked until tapped. */
  docNumber?: string;
  /** Free words to find it by (e.g. "travel", "visa", "school"). Searched on this phone only. */
  tags?: string[];
  summary?: string;
  noteToFamily?: string;
  fields: Field[];
  contacts?: Contact[];
  attachments?: Attachment[];
}

/** Layer 2: how to get in. Linked to a layer 1 record. */
export interface AccessContent {
  kind: 'access';
  parentId: string;
  signIn: string;
}

/** Layer 3: take over or transfer. Linked to a layer 1 record. */
export interface TransferContent {
  kind: 'transfer';
  parentId: string;
  steps: string[];
}

/** Layer 1: the single-page emergency summary that onboarding starts with. */
export interface SummaryContent {
  kind: 'summary';
  callFirst: Contact[];
  firstWeek: Array<{ title: string; detail?: string }>;
}

/**
 * The primary account holder's personal welcome note to family. Encrypted on the phone like every entry.
 * Saved in Layer 1 when family may read it now, or Layer 2 when it should only open after emergency access
 * (Layer 2 keys reach a nominee only once their request is released).
 */
export interface NoteContent {
  kind: 'note';
  text: string;
}

/** Where the welcome note is saved: the layer decides when family can read it. */
export const NOTE_LAYER = { now: 1, afterEmergency: 2 } as const;

export type EntryContent = RecordContent | AccessContent | TransferContent | SummaryContent | NoteContent;

export interface Entry<T extends EntryContent = EntryContent> {
  id: string;
  layer: Layer;
  content: T;
  fileIds: string[];
  updatedAt: string;
  /** User ids this entry is shared with (owner's view only). */
  sharedWith: string[];
}

export const LAYER_LABELS: Record<Layer, { short: string; badge: string }> = {
  1: { short: 'What and where', badge: 'Visible to family' },
  2: { short: 'How to get in', badge: 'Needs verification' },
  3: { short: 'Take over or transfer', badge: 'Released after emergency' },
};

/** "Essentials" used for the Keeper's completeness meter. */
export const ESSENTIALS: CategoryId[] = CATEGORIES.map((c) => c.id);
