import { ml_kem768_x25519 } from '@noble/post-quantum/hybrid.js';
import { fromBase64, toBase64, utf8 } from './encoding';
import { toRecoveryKey, fromRecoveryKey } from './recovery-key';
import type { Sodium } from './sodium';
import type {
  AccountKeyBundle,
  AccountKeys,
  AccountSecrets,
  RecipientKeys,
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
 *   X-Wing seed (post-quantum, version 2) --AEAD--> under the same two secrets
 *   layer key (one per vault per layer) --X-Wing hybrid (ML-KEM-768 + X25519)--> each member
 *     (version 1 accounts that have not upgraded yet: X25519 sealed box)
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
    const pqSeed = s.randombytes_buf(XWING.lengths.seed!);
    return this.lockAccount({ publicKey, privateKey, pqSeed }, passphrase, kdf);
  }

  /** Unlock with the passphrase. Version 1 accounts come back with pqSeed null. */
  unlockWithPassphrase(passphrase: string, bundle: AccountKeyBundle): AccountSecrets {
    const key = this.derivePassphraseKey(passphrase, bundle.kdf);
    return this.openAccount(bundle, key, 'passphrase');
  }

  unlockWithRecoveryKey(recoveryKey: string, bundle: AccountKeyBundle): AccountSecrets {
    return this.openAccount(bundle, fromRecoveryKey(recoveryKey), 'recovery');
  }

  /** Re-wrap the account under a new passphrase (after recovery, or a voluntary change). */
  changePassphrase(
    secrets: AccountSecrets,
    bundle: AccountKeyBundle,
    newPassphrase: string,
    kdf: KdfOptions = {},
  ): AccountKeyBundle {
    this.assertPassphrase(newPassphrase);
    const params = this.newKdfParams({ opsLimit: kdf.opsLimit ?? bundle.kdf.opsLimit, memLimit: kdf.memLimit ?? bundle.kdf.memLimit });
    const key = this.derivePassphraseKey(newPassphrase, params);
    const pk = bundle.publicKey;
    return {
      ...bundle,
      kdf: params,
      privateKeyByPassphrase: this.seal(secrets.privateKey, key, `account:${pk}:passphrase`),
      ...(bundle.pq && secrets.pqSeed
        ? { pq: { ...bundle.pq, seedByPassphrase: this.seal(secrets.pqSeed, key, `account:${pk}:pq:passphrase`) } }
        : {}),
    };
  }

  /**
   * Give a version 1 account its post-quantum key. The recovery key also locks the
   * new secret, and the old recovery key is not on the device, so this issues a
   * new recovery key: the person must save the new recovery kit.
   */
  upgradeToPostQuantum(secrets: AccountSecrets, bundle: AccountKeyBundle, passphrase: string): AccountKeys {
    if (bundle.pq) throw new Error('This account already has a post-quantum key.');
    const pqSeed = this.sodium.randombytes_buf(XWING.lengths.seed!);
    return this.lockAccount({ ...secrets, pqSeed }, passphrase, { opsLimit: bundle.kdf.opsLimit, memLimit: bundle.kdf.memLimit });
  }

  /** The public keys others use to share with this account. */
  recipientKeys(bundle: AccountKeyBundle): RecipientKeys {
    return { publicKey: bundle.publicKey, pqPublicKey: bundle.pq?.publicKey ?? null };
  }

  // ---------- layer keys and sharing ----------

  generateLayerKey(): Uint8Array {
    return this.sodium.randombytes_buf(this.sodium.crypto_aead_xchacha20poly1305_ietf_KEYBYTES);
  }

  /**
   * Encrypt a key to a family member. Only their private key can open it.
   * When they have a post-quantum key (version 2 accounts) this uses the X-Wing
   * hybrid (ML-KEM-768 + X25519). A plain X25519 public key string is still
   * accepted for version 1 accounts.
   */
  wrapKeyForRecipient(key: Uint8Array, recipient: RecipientKeys | string): string {
    const r = typeof recipient === 'string' ? { publicKey: recipient } : recipient;
    if (r.pqPublicKey) return this.wrapHybrid(key, fromBase64(r.pqPublicKey));
    return toBase64(this.sodium.crypto_box_seal(key, fromBase64(r.publicKey)));
  }

  /** Open a key shared with this account, in either format. */
  unwrapKeyFromSender(wrapped: string, secrets: AccountSecrets): Uint8Array {
    try {
      const bytes = fromBase64(wrapped);
      if (isHybridBytes(bytes)) {
        if (!secrets.pqSeed) throw new Error('no post-quantum key');
        return this.unwrapHybrid(bytes, secrets.pqSeed);
      }
      return this.sodium.crypto_box_seal_open(bytes, secrets.publicKey, secrets.privateKey);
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

  /**
   * Encrypt a proof document so only the verification team's private key can open it.
   * New verifier keys are X-Wing (post-quantum hybrid); an older 32-byte X25519 key still works.
   */
  encryptProof(bytes: Uint8Array, verifierPublicKey: string, proofId: string): { sealedKey: string; content: SealedBox } {
    const key = this.generateLayerKey();
    const pk = fromBase64(verifierPublicKey);
    return {
      sealedKey: pk.length === XWING.lengths.publicKey ? this.wrapHybrid(key, pk) : this.wrapKeyForRecipient(key, verifierPublicKey),
      content: this.seal(bytes, key, `fv1:proof:${proofId}`),
    };
  }

  /** Open a proof with the verification team's key pair, as createServiceKeyPair made it. */
  decryptProof(
    proof: { sealedKey: string; content: SealedBox },
    verifier: { publicKey: string; privateKey: string },
    proofId: string,
  ): Uint8Array {
    const pk = fromBase64(verifier.publicKey);
    const sk = fromBase64(verifier.privateKey);
    const secrets: AccountSecrets =
      pk.length === XWING.lengths.publicKey
        ? { publicKey: new Uint8Array(32), privateKey: new Uint8Array(32), pqSeed: sk }
        : { publicKey: pk, privateKey: sk, pqSeed: null };
    const key = this.unwrapKeyFromSender(proof.sealedKey, secrets);
    return this.open(proof.content, key, `fv1:proof:${proofId}`, 'this proof document');
  }

  /** An X-Wing (post-quantum hybrid) key pair for a service such as the verification team. */
  createServiceKeyPair(): { publicKey: string; privateKey: string } {
    const seed = this.sodium.randombytes_buf(XWING.lengths.seed!);
    return { publicKey: toBase64(XWING.getPublicKey(seed)), privateKey: toBase64(seed) };
  }

  // ---------- primitives ----------

  private lockAccount(secrets: AccountSecrets & { pqSeed: Uint8Array }, passphrase: string, kdf: KdfOptions): AccountKeys {
    this.assertPassphrase(passphrase);
    const params = this.newKdfParams(kdf);
    const passphraseKey = this.derivePassphraseKey(passphrase, params);
    const recoveryBytes = this.sodium.randombytes_buf(this.sodium.crypto_aead_xchacha20poly1305_ietf_KEYBYTES);
    const pk = toBase64(secrets.publicKey);
    const bundle: AccountKeyBundle = {
      version: 2,
      publicKey: pk,
      kdf: params,
      privateKeyByPassphrase: this.seal(secrets.privateKey, passphraseKey, `account:${pk}:passphrase`),
      privateKeyByRecoveryKey: this.seal(secrets.privateKey, recoveryBytes, `account:${pk}:recovery`),
      pq: {
        alg: 'x-wing',
        publicKey: toBase64(XWING.getPublicKey(secrets.pqSeed)),
        seedByPassphrase: this.seal(secrets.pqSeed, passphraseKey, `account:${pk}:pq:passphrase`),
        seedByRecoveryKey: this.seal(secrets.pqSeed, recoveryBytes, `account:${pk}:pq:recovery`),
      },
    };
    return { ...secrets, bundle, recoveryKey: toRecoveryKey(recoveryBytes) };
  }

  private openAccount(bundle: AccountKeyBundle, key: Uint8Array, by: 'passphrase' | 'recovery'): AccountSecrets {
    const pk = bundle.publicKey;
    const privateKey = this.open(
      by === 'passphrase' ? bundle.privateKeyByPassphrase : bundle.privateKeyByRecoveryKey,
      key,
      `account:${pk}:${by}`,
      'your vault',
    );
    const pqSeed = bundle.pq
      ? this.open(by === 'passphrase' ? bundle.pq.seedByPassphrase : bundle.pq.seedByRecoveryKey, key, `account:${pk}:pq:${by}`, 'your vault')
      : null;
    if (pqSeed && toBase64(XWING.getPublicKey(pqSeed)) !== bundle.pq!.publicKey) throw new DecryptionError('your vault');
    return { publicKey: fromBase64(pk), privateKey, pqSeed };
  }

  private newKdfParams(kdf: KdfOptions): KdfParams {
    return {
      alg: 'argon2id13',
      salt: toBase64(this.sodium.randombytes_buf(this.sodium.crypto_pwhash_SALTBYTES)),
      opsLimit: kdf.opsLimit ?? DEFAULT_KDF.opsLimit,
      memLimit: kdf.memLimit ?? DEFAULT_KDF.memLimit,
    };
  }

  /** Hybrid wrap: header || X-Wing ciphertext || nonce || XChaCha20-Poly1305(key) under the shared secret. */
  private wrapHybrid(key: Uint8Array, pqPublicKey: Uint8Array): string {
    const s = this.sodium;
    const { cipherText, sharedSecret } = XWING.encapsulate(pqPublicKey, s.randombytes_buf(XWING.lengths.msgRand!));
    const nonce = s.randombytes_buf(s.crypto_aead_xchacha20poly1305_ietf_NPUBBYTES);
    const sealed = s.crypto_aead_xchacha20poly1305_ietf_encrypt(key, HYBRID_AAD, null, nonce, sharedSecret);
    sharedSecret.fill(0);
    return toBase64(concat(HYBRID_HEADER, cipherText, nonce, sealed));
  }

  private unwrapHybrid(bytes: Uint8Array, pqSeed: Uint8Array): Uint8Array {
    const ctEnd = HYBRID_HEADER.length + XWING.lengths.cipherText!;
    const nonceEnd = ctEnd + this.sodium.crypto_aead_xchacha20poly1305_ietf_NPUBBYTES;
    const shared = XWING.decapsulate(bytes.subarray(HYBRID_HEADER.length, ctEnd), pqSeed);
    try {
      return this.sodium.crypto_aead_xchacha20poly1305_ietf_decrypt(null, bytes.subarray(nonceEnd), HYBRID_AAD, bytes.subarray(ctEnd, nonceEnd), shared);
    } finally {
      shared.fill(0);
    }
  }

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

/** X-Wing: ML-KEM-768 + X25519 hybrid KEM (IETF draft-connolly-cfrg-xwing-kem). */
const XWING = ml_kem768_x25519;
/** "FVQ" + format version 1. In base64url every hybrid wrap starts with "RlZR". */
const HYBRID_HEADER = new Uint8Array([0x46, 0x56, 0x51, 0x01]);
const HYBRID_AAD = 'fv1:wrap:x-wing';

function isHybridBytes(bytes: Uint8Array): boolean {
  return bytes.length > HYBRID_HEADER.length + XWING.lengths.cipherText! && HYBRID_HEADER.every((b, i) => bytes[i] === b);
}

/** True when a wrapped key uses the post-quantum hybrid format. The format is not secret. */
export function isPostQuantumWrap(wrapped: string): boolean {
  return wrapped.startsWith(HYBRID_WRAP_PREFIX) && isHybridBytes(fromBase64(wrapped));
}
export const HYBRID_WRAP_PREFIX = 'RlZR';

function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

function itemAad(ctx: ItemContext): string {
  return `fv1:vault:${ctx.vaultId}:item:${ctx.itemId}:layer:${ctx.layer}`;
}
