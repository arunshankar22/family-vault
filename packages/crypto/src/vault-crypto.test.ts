import { beforeAll, describe, expect, it } from 'vitest';
import sodiumLib from 'libsodium-wrappers-sumo';
import {
  DecryptionError,
  PassphraseTooWeakError,
  isPostQuantumWrap,
  type AccountKeyBundle,
  VaultCrypto,
  fromBase64,
  fromRecoveryKey,
  toBase64,
  toRecoveryKey,
  utf8,
  type Sodium,
} from './index';

// Low KDF cost keeps tests fast; production uses DEFAULT_KDF.
const FAST = { opsLimit: 1, memLimit: 8 * 1024 * 1024 };
const PASS = 'correct horse battery staple';

let vc: VaultCrypto;
beforeAll(async () => {
  await sodiumLib.ready;
  vc = new VaultCrypto(sodiumLib as unknown as Sodium);
});

describe('encoding', () => {
  it('UTF-8 matches the platform encoder, including emoji and Tamil', () => {
    const text = 'Amma’s note: நன்றி 🙏 é';
    expect(utf8.encode(text)).toEqual(new Uint8Array(Buffer.from(text, 'utf8')));
    expect(utf8.decode(utf8.encode(text))).toBe(text);
  });

  it('round-trips base64url for every length', () => {
    for (let n = 0; n < 40; n++) {
      const bytes = Uint8Array.from({ length: n }, (_, i) => (i * 37 + n) & 0xff);
      expect(fromBase64(toBase64(bytes))).toEqual(bytes);
    }
  });

  it('matches libsodium base64url output', () => {
    const bytes = sodiumLib.randombytes_buf(33);
    expect(toBase64(bytes)).toBe(sodiumLib.to_base64(bytes, sodiumLib.base64_variants.URLSAFE_NO_PADDING));
  });

  it('round-trips recovery keys and tolerates misread characters', () => {
    const bytes = sodiumLib.randombytes_buf(32);
    const key = toRecoveryKey(bytes);
    expect(key).toMatch(/^([0-9A-HJKMNP-TV-Z]{4}-){12}[0-9A-HJKMNP-TV-Z]{4}$/);
    expect(fromRecoveryKey(key.toLowerCase().replace(/-/g, ' '))).toEqual(bytes);
  });
});

describe('account keys', () => {
  it('rejects short passphrases', () => {
    expect(() => vc.createAccountKeys('short', FAST)).toThrow(PassphraseTooWeakError);
  });

  it('unlocks with the passphrase and with the recovery key, never with a wrong one', () => {
    const keys = vc.createAccountKeys(PASS, FAST);
    const secrets = { publicKey: keys.publicKey, privateKey: keys.privateKey, pqSeed: keys.pqSeed };
    expect(vc.unlockWithPassphrase(PASS, keys.bundle)).toEqual(secrets);
    expect(vc.unlockWithRecoveryKey(keys.recoveryKey, keys.bundle)).toEqual(secrets);
    expect(() => vc.unlockWithPassphrase('wrong passphrase entirely', keys.bundle)).toThrow(DecryptionError);
  });

  it('server-side bundle contains no secret material', () => {
    const keys = vc.createAccountKeys(PASS, FAST);
    const json = JSON.stringify(keys.bundle);
    expect(json).not.toContain(toBase64(keys.privateKey));
    expect(json).not.toContain(toBase64(keys.pqSeed!));
    expect(json).not.toContain(PASS);
    expect(json).not.toContain(keys.recoveryKey);
  });

  it('changes passphrase without changing the key pair', () => {
    const keys = vc.createAccountKeys(PASS, FAST);
    const next = vc.changePassphrase(keys, keys.bundle, 'a brand new family passphrase');
    expect(next.publicKey).toBe(keys.bundle.publicKey);
    expect(vc.unlockWithPassphrase('a brand new family passphrase', next).pqSeed).toEqual(keys.pqSeed);
    expect(vc.unlockWithPassphrase('a brand new family passphrase', next).privateKey).toEqual(keys.privateKey);
    expect(vc.unlockWithRecoveryKey(keys.recoveryKey, next).pqSeed).toEqual(keys.pqSeed);
    expect(() => vc.unlockWithPassphrase(PASS, next)).toThrow(DecryptionError);
  });
});

describe('items and sharing', () => {
  const ctx = { vaultId: 'v1', itemId: 'i1', layer: 1 as const };
  const record = { category: 'insurance', title: 'NRMA Home', note: 'Call NRMA first' };

  it('encrypts title and category; decrypts with the layer key', () => {
    const layerKey = vc.generateLayerKey();
    const enc = vc.encryptItem(record, layerKey, ctx);
    expect(JSON.stringify(enc)).not.toMatch(/NRMA|insurance/);
    expect(vc.decryptItem(enc, layerKey, ctx)).toEqual(record);
  });

  it('refuses an item moved to another vault, item id or layer', () => {
    const layerKey = vc.generateLayerKey();
    const enc = vc.encryptItem(record, layerKey, ctx);
    expect(() => vc.decryptItem(enc, layerKey, { ...ctx, vaultId: 'v2' })).toThrow(DecryptionError);
    expect(() => vc.decryptItem(enc, layerKey, { ...ctx, itemId: 'i2' })).toThrow(DecryptionError);
    expect(() => vc.decryptItem(enc, layerKey, { ...ctx, layer: 3 })).toThrow(DecryptionError);
  });

  it('a nominee can open a layer key wrapped to them, and only that layer', () => {
    const keeper = vc.createAccountKeys(PASS, FAST);
    const nominee = vc.createAccountKeys('nominee passphrase here', FAST);
    const layer1 = vc.generateLayerKey();
    const layer3 = vc.generateLayerKey();
    const enc1 = vc.encryptItem(record, layer1, ctx);
    const enc3 = vc.encryptItem(record, layer3, { ...ctx, itemId: 'i3', layer: 3 });

    const wrapped = vc.wrapKeyForRecipient(layer1, vc.recipientKeys(nominee.bundle));
    expect(isPostQuantumWrap(wrapped)).toBe(true);
    const opened = vc.unwrapKeyFromSender(wrapped, nominee);
    expect(vc.decryptItem(enc1, opened, ctx)).toEqual(record);
    expect(() => vc.decryptItem(enc3, opened, { ...ctx, itemId: 'i3', layer: 3 })).toThrow(DecryptionError);
    expect(() => vc.unwrapKeyFromSender(wrapped, keeper)).toThrow(DecryptionError);
  });

  it('encrypts files', () => {
    const layerKey = vc.generateLayerKey();
    const bytes = sodiumLib.randombytes_buf(5000);
    const fctx = { ...ctx, fileId: 'f1' };
    const enc = vc.encryptFile(bytes, layerKey, fctx);
    expect(vc.decryptFile(enc, layerKey, fctx)).toEqual(bytes);
    expect(() => vc.decryptFile(enc, layerKey, { ...fctx, fileId: 'f2' })).toThrow(DecryptionError);
  });
});

describe('sharing one record, links and proof', () => {
  const ctx = { vaultId: 'v1', itemId: 'i1', layer: 2 as const };
  const record = { title: 'CommBank login', note: 'Card in the blue folder' };

  it('shares one record and its file with one person, without the layer key', () => {
    const recipient = vc.createAccountKeys('recipient passphrase', FAST);
    const stranger = vc.createAccountKeys('stranger passphrase!', FAST);
    const layerKey = vc.generateLayerKey();
    const enc = vc.encryptItem(record, layerKey, ctx);
    const other = vc.encryptItem({ title: 'not shared' }, layerKey, { ...ctx, itemId: 'i2' });
    const bytes = sodiumLib.randombytes_buf(300);
    const fctx = { ...ctx, fileId: 'f1' };
    const file = vc.encryptFile(bytes, layerKey, fctx);

    const sharedItemKey = vc.wrapKeyForRecipient(vc.openItemKey(enc, layerKey, ctx), vc.recipientKeys(recipient.bundle));
    const sharedFileKey = vc.wrapKeyForRecipient(vc.openFileKey(file, layerKey, fctx), vc.recipientKeys(recipient.bundle));

    const itemKey = vc.unwrapKeyFromSender(sharedItemKey, recipient);
    expect(vc.decryptItemWithKey(enc, itemKey, ctx)).toEqual(record);
    const fileKey = vc.unwrapKeyFromSender(sharedFileKey, recipient);
    expect(vc.decryptFileWithKey(file, fileKey, fctx)).toEqual(bytes);
    // The record key opens only that record.
    expect(() => vc.decryptItemWithKey(other, itemKey, { ...ctx, itemId: 'i2' })).toThrow(DecryptionError);
    expect(() => vc.unwrapKeyFromSender(sharedItemKey, stranger)).toThrow(DecryptionError);
  });

  it('link packages open only with the link key and the same link id', () => {
    const key = vc.generateLinkKey();
    const box = vc.encryptLinkPackage({ title: 'NRMA Home' }, key, 'link-1');
    expect(JSON.stringify(box)).not.toMatch(/NRMA/);
    expect(vc.decryptLinkPackage(box, key, 'link-1')).toEqual({ title: 'NRMA Home' });
    expect(() => vc.decryptLinkPackage(box, key, 'link-2')).toThrow(DecryptionError);
    expect(() => vc.decryptLinkPackage(box, vc.generateLinkKey(), 'link-1')).toThrow(DecryptionError);
  });

  it('proof documents open only with the verification team key', () => {
    const team = vc.createServiceKeyPair();
    const bytes = utf8.encode('death certificate (synthetic)');
    const proof = vc.encryptProof(bytes, team.publicKey, 'p1');
    expect(vc.decryptProof(proof, team, 'p1')).toEqual(bytes);
    const other = vc.createServiceKeyPair();
    expect(() => vc.decryptProof(proof, other, 'p1')).toThrow(DecryptionError);
    expect(() => vc.decryptProof(proof, team, 'p2')).toThrow(DecryptionError);
  });
});

describe('post-quantum key sharing (X-Wing: ML-KEM-768 + X25519)', () => {
  /** A version 1 account as early test builds created it: X25519 only. */
  const legacy = (passphrase: string) => {
    const k = vc.createAccountKeys(passphrase, FAST);
    const { pq: _pq, ...rest } = k.bundle;
    const bundle: AccountKeyBundle = { ...rest, version: 1 };
    return { bundle, publicKey: k.publicKey, privateKey: k.privateKey, pqSeed: null, recoveryKey: k.recoveryKey };
  };

  it('new accounts are version 2 with an X-Wing public key', () => {
    const k = vc.createAccountKeys(PASS, FAST);
    expect(k.bundle.version).toBe(2);
    expect(k.bundle.pq?.alg).toBe('x-wing');
    expect(fromBase64(k.bundle.pq!.publicKey)).toHaveLength(1216);
    expect(k.pqSeed).toHaveLength(32);
  });

  it('wraps to a version 2 account use the hybrid format; both halves are needed to open', () => {
    const nominee = vc.createAccountKeys('nominee passphrase here', FAST);
    const key = vc.generateLayerKey();
    const wrapped = vc.wrapKeyForRecipient(key, vc.recipientKeys(nominee.bundle));
    expect(isPostQuantumWrap(wrapped)).toBe(true);
    expect(vc.unwrapKeyFromSender(wrapped, nominee)).toEqual(key);
    // The X25519 key alone cannot open it.
    expect(() => vc.unwrapKeyFromSender(wrapped, { ...nominee, pqSeed: null })).toThrow(DecryptionError);
    // Someone else's post-quantum key cannot open it.
    const other = vc.createAccountKeys('another family passphrase', FAST);
    expect(() => vc.unwrapKeyFromSender(wrapped, { ...nominee, pqSeed: other.pqSeed })).toThrow(DecryptionError);
    // Any change to the stored bytes is caught.
    const bytes = fromBase64(wrapped);
    for (const at of [10, 1100, 1130, 1160, bytes.length - 1]) {
      const bad = bytes.slice();
      bad[at] ^= 1;
      expect(() => vc.unwrapKeyFromSender(toBase64(bad), nominee)).toThrow(DecryptionError);
    }
  });

  it('version 1 accounts keep working: classic wraps to them, and they still open', () => {
    const old = legacy('an older test passphrase');
    const unlocked = vc.unlockWithPassphrase('an older test passphrase', old.bundle);
    expect(unlocked.pqSeed).toBeNull();
    const key = vc.generateLayerKey();
    const wrapped = vc.wrapKeyForRecipient(key, vc.recipientKeys(old.bundle));
    expect(isPostQuantumWrap(wrapped)).toBe(false);
    expect(vc.unwrapKeyFromSender(wrapped, unlocked)).toEqual(key);
  });

  it('upgrades a version 1 account: same X25519 key, new post-quantum key, new recovery key', () => {
    const old = legacy('an older test passphrase');
    const before = vc.wrapKeyForRecipient(vc.generateLayerKey(), old.bundle.publicKey);
    const up = vc.upgradeToPostQuantum(old, old.bundle, 'an older test passphrase');
    expect(up.bundle.version).toBe(2);
    expect(up.bundle.publicKey).toBe(old.bundle.publicKey);
    expect(up.recoveryKey).not.toBe(old.recoveryKey);
    const unlocked = vc.unlockWithPassphrase('an older test passphrase', up.bundle);
    expect(unlocked.pqSeed).toEqual(up.pqSeed);
    expect(vc.unlockWithRecoveryKey(up.recoveryKey, up.bundle)).toEqual(unlocked);
    expect(() => vc.unlockWithRecoveryKey(old.recoveryKey, up.bundle)).toThrow(DecryptionError);
    // Keys shared before the upgrade still open.
    expect(() => vc.unwrapKeyFromSender(before, unlocked)).not.toThrow();
    expect(() => vc.upgradeToPostQuantum(unlocked, up.bundle, 'an older test passphrase')).toThrow();
  });

  it('refuses a bundle whose post-quantum public key was swapped', () => {
    const k = vc.createAccountKeys(PASS, FAST);
    const other = vc.createAccountKeys('another family passphrase', FAST);
    const swapped = { ...k.bundle, pq: { ...k.bundle.pq!, publicKey: other.bundle.pq!.publicKey } };
    expect(() => vc.unlockWithPassphrase(PASS, swapped)).toThrow(DecryptionError);
  });

  it('verification team keys are X-Wing; an older X25519 team key still works', () => {
    const team = vc.createServiceKeyPair();
    expect(fromBase64(team.publicKey)).toHaveLength(1216);
    const bytes = utf8.encode('certificate');
    const proof = vc.encryptProof(bytes, team.publicKey, 'p1');
    expect(isPostQuantumWrap(proof.sealedKey)).toBe(true);
    expect(vc.decryptProof(proof, team, 'p1')).toEqual(bytes);

    const oldTeam = (sodiumLib as unknown as Sodium).crypto_box_keypair();
    const oldPair = { publicKey: toBase64(oldTeam.publicKey), privateKey: toBase64(oldTeam.privateKey) };
    const oldProof = vc.encryptProof(bytes, oldPair.publicKey, 'p2');
    expect(vc.decryptProof(oldProof, oldPair, 'p2')).toEqual(bytes);
  });
});
