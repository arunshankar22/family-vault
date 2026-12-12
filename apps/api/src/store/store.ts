import type { AccountKeyBundle, EncryptedItem, Layer } from '@familyvault/contract';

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
  createdAt: Date;
}

export type EmergencyReason = 'death' | 'hospital' | 'incapacity' | 'other';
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

export interface Store {
  /** Runs fn atomically. Sharing and emergency access need this on every adapter. */
  transaction<T>(fn: (tx: Store) => Promise<T>): Promise<T>;

  findOrCreateUser(authSubject: string): Promise<UserRecord>;
  getUser(id: string): Promise<UserRecord | null>;
  setUserKeys(id: string, keys: AccountKeyBundle): Promise<void>;

  createVault(vault: VaultRecord): Promise<void>;
  getVault(id: string): Promise<VaultRecord | null>;
  listVaultsByOwner(ownerId: string): Promise<VaultRecord[]>;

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
}

export const STORE = Symbol('Store');
