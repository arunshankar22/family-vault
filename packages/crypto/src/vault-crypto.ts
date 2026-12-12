import { fromBase64, toBase64, utf8 } from './encoding';
import { toRecoveryKey, fromRecoveryKey } from './recovery-key';
import type { Sodium } from './sodium';
import type {
  AccountKeyBundle,
  AccountKeys,
  EncryptedItem,
  ItemContext,
  KdfParams,
  SealedBox,
} from './types';

export const MIN_PASSPHRASE_LENGTH = 12;

export interface KdfOptions {
  opsLimit?: number;
  memLimit?: number;
}

/** Defaults sized for mid-range phones: Argon2id, 3 passes, 64 MiB. */
export const DEFAULT_KDF: Required<KdfOptions> = {
  opsLimit: 3,
  memLimit: 64 * 1024 * 1024,
};

export class PassphraseTooWeakError extends Error {
  constructor() {
    super(`Use at least ${MIN_PASSPHRASE_LENGTH} characters. A short sentence works well.`);
    this.name = 'PassphraseTooWeakError';
  }
}

export class DecryptionError extends Error {
  constructor(what: string) {
    super(`Could not unlock ${what}. It may be the wrong key, or the data was changed.`);
    this.name = 'DecryptionError';
  }
}

/**
 * The vault's encryption core. Everything here runs on the user's device; the
 * server only ever receives the outputs (public keys, ciphertext, wrapped keys).
 *
 * Key hierarchy:
 *   passphrase --Argon2id--> passphrase key --AEAD--> account private key
 *   recovery key (random, printed) --------------AEAD--> account private key
 *   layer key (one per vault per layer) --sealed box--> each member's public key
 *   item key (one per item) --AEAD under layer key--> stored with the item
 *   item content (JSON incl. title and category) --AEAD under item key, AAD = vault/item/layer
 */
export class VaultCrypto {
  constructor(private readonly sodium: Sodium) {}

  // ---------- account keys ----------

  createAccountKeys(passphrase: string, kdf: KdfOptions = {}): AccountKeys {
    this.assertPassphrase(passphrase);
    const s = this.sodium;
    const { publicKey, privateKey } = s.crypto_box_keypair();
    const params: KdfParams = {
      alg: 'argon2id13',
      salt: toBase64(s.randombytes_buf(s.crypto_pwhash_SALTBYTES)),
      opsLimit: kdf.opsLimit ?? DEFAULT_KDF.opsLimit,
      memLimit: kdf.memLimit ?? DEFAULT_KDF.memLimit,
    };
    const passphraseKey = this.derivePassphraseKey(passphrase, params);
    const recoveryBytes = s.randombytes_buf(s.crypto_aead_xchacha20poly1305_ietf_KEYBYTES);
    const pk = toBase64(publicKey);
    const bundle: AccountKeyBundle = {
      version: 1,
      publicKey: pk,
      kdf: params,
      privateKeyByPassphrase: this.seal(privateKey, passphraseKey, `account:${pk}:passphrase`),
      privateKeyByRecoveryKey: this.seal(privateKey, recoveryBytes, `account:${pk}:recovery`),
    };
    return { bundle, publicKey, privateKey, recoveryKey: toRecoveryKey(recoveryBytes) };
  }

  unlockWithPassphrase(passphrase: string, bundle: AccountKeyBundle): Uint8Array {
    const key = this.derivePassphraseKey(passphrase, bundle.kdf);
    return this.open(bundle.privateKeyByPassphrase, key, `account:${bundle.publicKey}:passphrase`, 'your vault');
  }

  unlockWithRecoveryKey(recoveryKey: string, bundle: AccountKeyBundle): Uint8Array {
    const key = fromRecoveryKey(recoveryKey);
    return this.open(bundle.privateKeyByRecoveryKey, key, `account:${bundle.publicKey}:recovery`, 'your vault');
  }

  /** Re-wrap the private key under a new passphrase (after recovery, or a voluntary change). */
  changePassphrase(
    privateKey: Uint8Array,
    bundle: AccountKeyBundle,
    newPassphrase: string,
    kdf: KdfOptions = {},
  ): AccountKeyBundle {
    this.assertPassphrase(newPassphrase);
    const params: KdfParams = {
      alg: 'argon2id13',
      salt: toBase64(this.sodium.randombytes_buf(this.sodium.crypto_pwhash_SALTBYTES)),
      opsLimit: kdf.opsLimit ?? bundle.kdf.opsLimit,
      memLimit: kdf.memLimit ?? bundle.kdf.memLimit,
    };
    const key = this.derivePassphraseKey(newPassphrase, params);
    return {
      ...bundle,
      kdf: params,
      privateKeyByPassphrase: this.seal(privateKey, key, `account:${bundle.publicKey}:passphrase`),
    };
  }

  // ---------- layer keys and sharing ----------

  generateLayerKey(): Uint8Array {
    return this.sodium.randombytes_buf(this.sodium.crypto_aead_xchacha20poly1305_ietf_KEYBYTES);
  }

  /** Encrypt a key to a family member's public key. Only their private key can open it. */
  wrapKeyForRecipient(key: Uint8Array, recipientPublicKey: string): string {
    return toBase64(this.sodium.crypto_box_seal(key, fromBase64(recipientPublicKey)));
  }

  unwrapKeyFromSender(wrapped: string, publicKey: Uint8Array, privateKey: Uint8Array): Uint8Array {
    try {
      return this.sodium.crypto_box_seal_open(fromBase64(wrapped), publicKey, privateKey);
    } catch {
      throw new DecryptionError('a shared key');
    }
  }

  // ---------- items ----------

  encryptItem<T>(content: T, layerKey: Uint8Array, ctx: ItemContext): EncryptedItem {
    const itemKey = this.sodium.randombytes_buf(this.sodium.crypto_aead_xchacha20poly1305_ietf_KEYBYTES);
    const aad = itemAad(ctx);
    return {
      version: 1,
      wrappedItemKey: this.seal(itemKey, layerKey, `${aad}:key`),
      content: this.seal(utf8.encode(JSON.stringify(content)), itemKey, `${aad}:content`),
    };
  }

  decryptItem<T>(item: EncryptedItem, layerKey: Uint8Array, ctx: ItemContext): T {
    const aad = itemAad(ctx);
    const itemKey = this.open(item.wrappedItemKey, layerKey, `${aad}:key`, 'this record');
    const plain = this.open(item.content, itemKey, `${aad}:content`, 'this record');
    return JSON.parse(utf8.decode(plain)) as T;
  }

  /** Files (photos, scans) use the same scheme, with raw bytes instead of JSON. */
  encryptFile(bytes: Uint8Array, layerKey: Uint8Array, ctx: ItemContext & { fileId: string }): EncryptedItem {
    const fileKey = this.sodium.randombytes_buf(this.sodium.crypto_aead_xchacha20poly1305_ietf_KEYBYTES);
    const aad = `${itemAad(ctx)}:file:${ctx.fileId}`;
    return {
      version: 1,
      wrappedItemKey: this.seal(fileKey, layerKey, `${aad}:key`),
      content: this.seal(bytes, fileKey, `${aad}:content`),
    };
  }

  decryptFile(file: EncryptedItem, layerKey: Uint8Array, ctx: ItemContext & { fileId: string }): Uint8Array {
    const aad = `${itemAad(ctx)}:file:${ctx.fileId}`;
    const fileKey = this.open(file.wrappedItemKey, layerKey, `${aad}:key`, 'this file');
    return this.open(file.content, fileKey, `${aad}:content`, 'this file');
  }

  // ---------- sharing one record ----------
  //
  // A record (and each of its files) has its own random key. To share just that
  // record, the owner's device opens the record key with the layer key and seals
  // it to the other person's public key. Nothing else in the vault is exposed.

  /** The record's own key, for sharing it with one person. */
  openItemKey(item: EncryptedItem, layerKey: Uint8Array, ctx: ItemContext): Uint8Array {
    return this.open(item.wrappedItemKey, layerKey, `${itemAad(ctx)}:key`, 'this record');
  }

  decryptItemWithKey<T>(item: EncryptedItem, itemKey: Uint8Array, ctx: ItemContext): T {
    const plain = this.open(item.content, itemKey, `${itemAad(ctx)}:content`, 'this record');
    return JSON.parse(utf8.decode(plain)) as T;
  }

  openFileKey(file: EncryptedItem, layerKey: Uint8Array, ctx: ItemContext & { fileId: string }): Uint8Array {
    return this.open(file.wrappedItemKey, layerKey, `${itemAad(ctx)}:file:${ctx.fileId}:key`, 'this file');
  }

  decryptFileWithKey(file: EncryptedItem, fileKey: Uint8Array, ctx: ItemContext & { fileId: string }): Uint8Array {
    return this.open(file.content, fileKey, `${itemAad(ctx)}:file:${ctx.fileId}:content`, 'this file');
  }

  // ---------- links for people outside the family ----------
  //
  // The link key lives only in the link itself (after #, which browsers never send
  // to the server). The server stores a sealed package it cannot open.

  generateLinkKey(): Uint8Array {
    return this.generateLayerKey();
  }

  encryptLinkPackage<T>(content: T, linkKey: Uint8Array, linkId: string): SealedBox {
    return this.seal(utf8.encode(JSON.stringify(content)), linkKey, `fv1:link:${linkId}`);
  }

  decryptLinkPackage<T>(box: SealedBox, linkKey: Uint8Array, linkId: string): T {
    return JSON.parse(utf8.decode(this.open(box, linkKey, `fv1:link:${linkId}`, 'this shared link'))) as T;
  }

  // ---------- emergency proof for the verification team ----------

  /** Encrypt a proof document so only the verification team's private key can open it. */
  encryptProof(bytes: Uint8Array, verifierPublicKey: string, proofId: string): { sealedKey: string; content: SealedBox } {
    const key = this.generateLayerKey();
    return {
      sealedKey: this.wrapKeyForRecipient(key, verifierPublicKey),
      content: this.seal(bytes, key, `fv1:proof:${proofId}`),
    };
  }

  decryptProof(
    proof: { sealedKey: string; content: SealedBox },
    verifierPublicKey: Uint8Array,
    verifierPrivateKey: Uint8Array,
    proofId: string,
  ): Uint8Array {
    const key = this.unwrapKeyFromSender(proof.sealedKey, verifierPublicKey, verifierPrivateKey);
    return this.open(proof.content, key, `fv1:proof:${proofId}`, 'this proof document');
  }

  /** A key pair for a service such as the verification team. */
  createServiceKeyPair(): { publicKey: string; privateKey: string } {
    const { publicKey, privateKey } = this.sodium.crypto_box_keypair();
    return { publicKey: toBase64(publicKey), privateKey: toBase64(privateKey) };
  }

  // ---------- primitives ----------

  private derivePassphraseKey(passphrase: string, kdf: KdfParams): Uint8Array {
    const s = this.sodium;
    return s.crypto_pwhash(
      s.crypto_aead_xchacha20poly1305_ietf_KEYBYTES,
      passphrase.normalize('NFKC'),
      fromBase64(kdf.salt),
      kdf.opsLimit,
      kdf.memLimit,
      s.crypto_pwhash_ALG_ARGON2ID13,
    );
  }

  private seal(message: Uint8Array, key: Uint8Array, aad: string): SealedBox {
    const s = this.sodium;
    const nonce = s.randombytes_buf(s.crypto_aead_xchacha20poly1305_ietf_NPUBBYTES);
    const ciphertext = s.crypto_aead_xchacha20poly1305_ietf_encrypt(message, aad, null, nonce, key);
    return { nonce: toBase64(nonce), ciphertext: toBase64(ciphertext) };
  }

  private open(box: SealedBox, key: Uint8Array, aad: string, what: string): Uint8Array {
    try {
      return this.sodium.crypto_aead_xchacha20poly1305_ietf_decrypt(
        null,
        fromBase64(box.ciphertext),
        aad,
        fromBase64(box.nonce),
        key,
      );
    } catch {
      throw new DecryptionError(what);
    }
  }

  private assertPassphrase(passphrase: string): void {
    if ([...passphrase.trim()].length < MIN_PASSPHRASE_LENGTH) throw new PassphraseTooWeakError();
  }
}

function itemAad(ctx: ItemContext): string {
  return `fv1:vault:${ctx.vaultId}:item:${ctx.itemId}:layer:${ctx.layer}`;
}
