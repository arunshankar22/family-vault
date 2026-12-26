import type { AccountKeyBundle, EncryptedItem, Layer, SealedBox } from '@familyvault/contract';

/**
 * Repository interface. API services talk only to this, so the database is
 * pluggable (PostgreSQL by default, in-memory for tests and quick demos).
 * Every vault payload here is ciphertext; there is nothing readable to index.
 */
export interface UserRecord {
  id: string;
  authSubject: string;
  keys: AccountKeyBundle | null;
  createdAt: Date;
}

export interface VaultRecord {
  id: string;
  ownerId: string;
  encryptedName: EncryptedItem;
  createdAt: Date;
  /** 'child': kept by a guardian for a minor, to be handed over when they are adult. */
  kind?: 'own' | 'child';
}

/** Our own refresh token after a Google/Apple/Microsoft sign-in. Only its hash is stored. */
export interface RefreshTokenRecord {
  hash: string;
  userId: string;
  subject: string;
  expiresAt: Date;
  createdAt: Date;
}

/** Handing a child's vault from the guardian to the (now adult) child. */
export interface HandoverRecord {
  id: string;
  vaultId: string;
  guardianId: string;
  status: 'invited' | 'accepted' | 'completed' | 'cancelled';
  inviteCodeHash: string;
  inviteExpiresAt: Date;
  childUserId: string | null;
  createdAt: Date;
  completedAt: Date | null;
}

export interface KeyGrantRecord {
  vaultId: string;
  layer: Layer;
  recipientUserId: string;
  wrappedKey: string;
}

export interface ItemRecord {
  id: string;
  vaultId: string;
  layer: Layer;
  item: EncryptedItem;
  fileIds: string[];
  updatedAt: Date;
}

export interface FileRecord {
  id: string;
  vaultId: string;
  layer: Layer;
  sizeBytes: number;
  createdAt: Date;
}

export type NomineeStatus = 'invited' | 'accepted' | 'ready';

export interface NomineeRecord {
  id: string;
  vaultId: string;
  status: NomineeStatus;
  layers: Layer[];
  encryptedLabel: EncryptedItem;
  /** SHA-256 of the invite code; the code itself is never stored. */
  inviteCodeHash: string;
  inviteExpiresAt: Date;
  userId: string | null;
  /** This nominee's waiting period, set by the Keeper. null = the standard period. */
  waitHours: number | null;
  createdAt: Date;
}

/** 'inactivity' is only ever set by the server, after the Keeper missed a check-in. */
export type EmergencyReason = 'death' | 'hospital' | 'incapacity' | 'other' | 'inactivity';

/** The Keeper's inactivity check-in for one vault. */
export interface CheckInRecord {
  vaultId: string;
  enabled: boolean;
  intervalHours: number;
  graceHours: number;
  lastCheckInAt: Date;
  /** When the Keeper was last reminded in the current cycle (null = not yet). */
  remindedAt: Date | null;
  /** When nominees were alerted in the current cycle (null = not yet). */
  triggeredAt: Date | null;
}
export type Verification = 'pending' | 'verified' | 'rejected';

export interface EmergencyRequestRecord {
  id: string;
  vaultId: string;
  nomineeId: string;
  reason: EmergencyReason;
  proofFileId: string | null;
  verification: Verification;
  verifiedAt: Date | null;
  createdAt: Date;
  waitUntil: Date;
  cancelledAt: Date | null;
}

export interface ItemShareRecord {
  vaultId: string;
  itemId: string;
  recipientUserId: string;
  /** The record's key sealed to the recipient. */
  wrappedItemKey: string;
  fileKeys: { fileId: string; wrappedKey: string }[];
  createdAt: Date;
}

export interface LinkRecord {
  id: string;
  vaultId: string;
  itemId: string;
  encryptedLabel: EncryptedItem;
  /** Sealed with a key that only exists in the link. Deleted on revoke. */
  package: SealedBox | null;
  createdAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
  openCount: number;
}

export interface LinkedSubjectRecord {
  subject: string;
  userId: string;
  createdAt: Date;
}

export interface ProofRecord {
  id: string;
  vaultId: string;
  nomineeId: string;
  sealedKey: string;
  content: SealedBox;
  createdAt: Date;
}

/** Tester feedback or an app crash report. Plain text the tester wrote, never vault contents. */
export interface FeedbackRecord {
  id: string;
  userId: string | null;
  kind: string;
  message: string;
  screen: string | null;
  detail: string | null;
  app: Record<string, string>;
  createdAt: Date;
  /** Where the team is with it. The tester sees this (and the note) in the app. */
  status: FeedbackStatus;
  /** The team's short note to the tester, shown under their feedback. */
  teamNote: string | null;
  /** When the team last changed the status or note. */
  statusAt: Date | null;
  /** The tester's one reply under the team's note. */
  testerReply: string | null;
  testerReplyAt: Date | null;
  /** How many pictures the tester attached (kept in feedback_pictures). */
  pictureCount: number;
}

/** A screenshot or photo attached to feedback, metadata already removed. Not vault content. */
export interface FeedbackPicture {
  type: 'image/jpeg' | 'image/png';
  bytes: Uint8Array;
}

export const FEEDBACK_STATUSES = ['received', 'planned', 'shipped', 'not_now'] as const;
export type FeedbackStatus = (typeof FEEDBACK_STATUSES)[number];

/**
 * One usage event for the staff Activity page. Only a kind, a screen route pattern (for example
 * item/[id], never the record it showed) or a sign-in method, and a time. Never vault contents.
 */
export interface ActivityRecord {
  userId: string;
  installId: string | null;
  kind: 'app_open' | 'sign_in' | 'screen';
  /** Route pattern for 'screen', sign-in method for 'sign_in', null for 'app_open'. */
  name: string | null;
  platform: string | null;
  at: Date;
}

/** A copy of the app on one phone: a random id the app makes on first launch. */
export interface InstallRecord {
  installId: string;
  /** The last account that used this copy of the app, once someone signs in. */
  userId: string | null;
  platform: string | null;
  os: string | null;
  version: string | null;
  /** The first name the person gave in the app, so staff can tell testers apart. Kept only with activity. */
  displayName: string | null;
  firstSeen: Date;
  lastSeen: Date;
}

export interface Store {
  /** Runs fn atomically. Sharing and emergency access need this on every adapter. */
  transaction<T>(fn: (tx: Store) => Promise<T>): Promise<T>;

  findOrCreateUser(authSubject: string): Promise<UserRecord>;
  getUser(id: string): Promise<UserRecord | null>;
  /** The account whose main sign-in is this subject, without creating one. */
  findUserBySubject(authSubject: string): Promise<UserRecord | null>;
  /** Extra sign-ins linked to an account (e.g. Google added to an Apple account). */
  findUserByLinkedSubject(subject: string): Promise<UserRecord | null>;
  linkSubject(link: LinkedSubjectRecord): Promise<void>;
  linkedSubjects(userId: string): Promise<LinkedSubjectRecord[]>;
  unlinkSubject(userId: string, subject: string): Promise<void>;
  setUserKeys(id: string, keys: AccountKeyBundle): Promise<void>;

  createVault(vault: VaultRecord): Promise<void>;
  getVault(id: string): Promise<VaultRecord | null>;
  listVaultsByOwner(ownerId: string): Promise<VaultRecord[]>;
  /** Handover: the vault gets its new owner and becomes their own. */
  setVaultOwner(id: string, ownerId: string, kind: 'own' | 'child'): Promise<void>;

  putRefreshToken(t: RefreshTokenRecord): Promise<void>;
  /** Returns and deletes the token (each refresh token works once). */
  takeRefreshToken(hash: string): Promise<RefreshTokenRecord | null>;

  putHandover(h: HandoverRecord): Promise<void>;
  getHandover(id: string): Promise<HandoverRecord | null>;
  findHandoverByCode(inviteCodeHash: string): Promise<HandoverRecord | null>;
  /** The open (invited or accepted) handover of a vault, if any. */
  openHandoverForVault(vaultId: string): Promise<HandoverRecord | null>;
  listHandoversForChild(childUserId: string): Promise<HandoverRecord[]>;

  putKeyGrants(grants: KeyGrantRecord[]): Promise<void>;
  listKeyGrants(vaultId: string, recipientUserId: string): Promise<KeyGrantRecord[]>;
  deleteKeyGrants(vaultId: string, recipientUserId: string): Promise<void>;

  putItem(item: ItemRecord): Promise<void>;
  getItem(vaultId: string, id: string): Promise<ItemRecord | null>;
  listItems(vaultId: string, layers: Layer[]): Promise<ItemRecord[]>;
  deleteItem(vaultId: string, id: string): Promise<boolean>;

  putFile(file: FileRecord): Promise<void>;
  getFile(vaultId: string, id: string): Promise<FileRecord | null>;

  createNominee(nominee: NomineeRecord): Promise<void>;
  getNominee(vaultId: string, id: string): Promise<NomineeRecord | null>;
  findNomineeByInviteHash(hash: string): Promise<NomineeRecord | null>;
  findNomineeByUser(vaultId: string, userId: string): Promise<NomineeRecord | null>;
  listNominees(vaultId: string): Promise<NomineeRecord[]>;
  listNominationsForUser(userId: string): Promise<NomineeRecord[]>;
  updateNominee(nominee: NomineeRecord): Promise<void>;
  deleteNominee(vaultId: string, id: string): Promise<void>;

  createEmergencyRequest(req: EmergencyRequestRecord): Promise<void>;
  getEmergencyRequest(id: string): Promise<EmergencyRequestRecord | null>;
  listEmergencyRequests(vaultId: string): Promise<EmergencyRequestRecord[]>;
  listEmergencyRequestsByVerification(verification: Verification): Promise<EmergencyRequestRecord[]>;
  updateEmergencyRequest(req: EmergencyRequestRecord): Promise<void>;

  /** Replaces every share of one record. */
  replaceItemShares(vaultId: string, itemId: string, shares: ItemShareRecord[]): Promise<void>;
  listItemShares(vaultId: string): Promise<ItemShareRecord[]>;
  listSharesForRecipient(userId: string): Promise<ItemShareRecord[]>;
  /** Removes shares between a vault and one person (when a nominee is removed). */
  deleteSharesForRecipient(vaultId: string, userId: string): Promise<void>;

  createLink(link: LinkRecord): Promise<void>;
  getLink(id: string): Promise<LinkRecord | null>;
  listLinks(vaultId: string): Promise<LinkRecord[]>;
  updateLink(link: LinkRecord): Promise<void>;

  /** Push tokens: one account per token (signing in as someone else on the phone moves it). */
  putPushToken(userId: string, token: string): Promise<void>;
  deletePushToken(token: string): Promise<void>;
  listPushTokens(userId: string): Promise<string[]>;

  getCheckIn(vaultId: string): Promise<CheckInRecord | null>;
  putCheckIn(checkIn: CheckInRecord): Promise<void>;
  listEnabledCheckIns(): Promise<CheckInRecord[]>;

  createProof(proof: ProofRecord): Promise<void>;
  getProof(id: string): Promise<ProofRecord | null>;

  /** Saves the feedback and its pictures together (pictureCount must match). */
  addFeedback(feedback: FeedbackRecord, pictures?: FeedbackPicture[]): Promise<void>;
  /** Picture n (from 0) of a piece of feedback. */
  getFeedbackPicture(feedbackId: string, n: number): Promise<FeedbackPicture | null>;
  /** Newest first. */
  listFeedback(limit: number): Promise<FeedbackRecord[]>;
  countFeedbackSince(userId: string, since: Date): Promise<number>;
  getFeedback(id: string): Promise<FeedbackRecord | null>;
  /** This tester's feedback (not crash reports), newest first. */
  listFeedbackForUser(userId: string, limit: number): Promise<FeedbackRecord[]>;
  setFeedbackStatus(id: string, status: FeedbackStatus, teamNote: string | null, at: Date): Promise<void>;
  /** Saves the tester's reply only if there is none yet. False if they already replied. */
  setFeedbackReply(id: string, reply: string, at: Date): Promise<boolean>;

  /** App-wide settings chosen by staff (for example the look the app starts with). */
  getSetting(key: string): Promise<string | null>;
  putSetting(key: string, value: string): Promise<void>;

  /** Every account (for the staff Activity page). */
  listUsers(): Promise<UserRecord[]>;
  /** Adds the install, or updates its user, app details and last seen (first seen never changes). */
  upsertInstall(install: InstallRecord): Promise<void>;
  listInstalls(): Promise<InstallRecord[]>;
  addActivity(events: ActivityRecord[]): Promise<void>;
  /** Oldest first. */
  listActivitySince(since: Date): Promise<ActivityRecord[]>;
  /** Newest first. */
  listUserActivity(userId: string, limit: number): Promise<ActivityRecord[]>;
  /** Removes events, and installs not seen, since before `before`. Returns how many events went. */
  pruneActivity(before: Date): Promise<number>;
}

export const STORE = Symbol('Store');
