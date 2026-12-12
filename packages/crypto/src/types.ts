/** All binary values cross the network as base64url strings. */
export type B64 = string;

/** Information layers from the requirements: 1 what & where, 2 how to get in, 3 take over or transfer. */
export type Layer = 1 | 2 | 3;
export const LAYERS: readonly Layer[] = [1, 2, 3] as const;

export interface KdfParams {
  alg: 'argon2id13';
  salt: B64;
  opsLimit: number;
  memLimit: number;
}

export interface SealedBox {
  nonce: B64;
  ciphertext: B64;
}

/**
 * What the server stores for an account. It holds the public key and the private
 * key encrypted twice: once under the passphrase, once under the recovery key.
 * Neither secret ever leaves the device.
 */
export interface AccountKeyBundle {
  /** 1 = X25519 only (early test accounts). 2 = adds the post-quantum key below. */
  version: 1 | 2;
  publicKey: B64;
  kdf: KdfParams;
  privateKeyByPassphrase: SealedBox;
  privateKeyByRecoveryKey: SealedBox;
  pq?: PqKeyBundle;
}

/**
 * Post-quantum key for sharing (version 2 accounts). X-Wing is the hybrid KEM that
 * combines ML-KEM-768 with X25519: a wrapped key stays safe unless both are broken,
 * which protects shared keys against "harvest now, decrypt later" by a future
 * quantum computer. The secret is a 32-byte seed, locked like the X25519 key.
 */
export interface PqKeyBundle {
  alg: 'x-wing';
  publicKey: B64;
  seedByPassphrase: SealedBox;
  seedByRecoveryKey: SealedBox;
}

/** Someone a key can be shared with: their public keys as the server lists them. */
export interface RecipientKeys {
  publicKey: B64;
  pqPublicKey?: B64 | null;
}

/** An unlocked account, held in memory only. */
export interface AccountSecrets {
  publicKey: Uint8Array;
  privateKey: Uint8Array;
  /** X-Wing seed; null for version 1 accounts that have not been upgraded yet. */
  pqSeed: Uint8Array | null;
}

export interface AccountKeys extends AccountSecrets {
  bundle: AccountKeyBundle;
  /** Human-readable recovery key for the printed recovery kit. Shown once, never sent. */
  recoveryKey: string;
}

/** Ownership context bound into every item's ciphertext so the server cannot swap or move records. */
export interface ItemContext {
  vaultId: string;
  itemId: string;
  layer: Layer;
}

/** Item as stored by the server: a per-item key wrapped by the layer key, and the content under the item key. */
export interface EncryptedItem {
  version: 1;
  wrappedItemKey: SealedBox;
  content: SealedBox;
}
