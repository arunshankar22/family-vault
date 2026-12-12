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
  version: 1;
  publicKey: B64;
  kdf: KdfParams;
  privateKeyByPassphrase: SealedBox;
  privateKeyByRecoveryKey: SealedBox;
}

export interface AccountKeys {
  bundle: AccountKeyBundle;
  publicKey: Uint8Array;
  privateKey: Uint8Array;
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
