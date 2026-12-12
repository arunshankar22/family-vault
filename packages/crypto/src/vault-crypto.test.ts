import { beforeAll, describe, expect, it } from 'vitest';
import sodiumLib from 'libsodium-wrappers-sumo';
import {
  DecryptionError,
  PassphraseTooWeakError,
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
    expect(vc.unlockWithPassphrase(PASS, keys.bundle)).toEqual(keys.privateKey);
    expect(vc.unlockWithRecoveryKey(keys.recoveryKey, keys.bundle)).toEqual(keys.privateKey);
    expect(() => vc.unlockWithPassphrase('wrong passphrase entirely', keys.bundle)).toThrow(DecryptionError);
  });

  it('server-side bundle contains no secret material', () => {
    const keys = vc.createAccountKeys(PASS, FAST);
    const json = JSON.stringify(keys.bundle);
    expect(json).not.toContain(toBase64(keys.privateKey));
    expect(json).not.toContain(PASS);
    expect(json).not.toContain(keys.recoveryKey);
  });

  it('changes passphrase without changing the key pair', () => {
    const keys = vc.createAccountKeys(PASS, FAST);
    const next = vc.changePassphrase(keys.privateKey, keys.bundle, 'a brand new family passphrase');
    expect(next.publicKey).toBe(keys.bundle.publicKey);
    expect(vc.unlockWithPassphrase('a brand new family passphrase', next)).toEqual(keys.privateKey);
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

    const wrapped = vc.wrapKeyForRecipient(layer1, nominee.bundle.publicKey);
    const opened = vc.unwrapKeyFromSender(wrapped, nominee.publicKey, nominee.privateKey);
    expect(vc.decryptItem(enc1, opened, ctx)).toEqual(record);
    expect(() => vc.decryptItem(enc3, opened, { ...ctx, itemId: 'i3', layer: 3 })).toThrow(DecryptionError);
    expect(() => vc.unwrapKeyFromSender(wrapped, keeper.publicKey, keeper.privateKey)).toThrow(DecryptionError);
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

    const sharedItemKey = vc.wrapKeyForRecipient(vc.openItemKey(enc, layerKey, ctx), recipient.bundle.publicKey);
    const sharedFileKey = vc.wrapKeyForRecipient(vc.openFileKey(file, layerKey, fctx), recipient.bundle.publicKey);

    const itemKey = vc.unwrapKeyFromSender(sharedItemKey, recipient.publicKey, recipient.privateKey);
    expect(vc.decryptItemWithKey(enc, itemKey, ctx)).toEqual(record);
    const fileKey = vc.unwrapKeyFromSender(sharedFileKey, recipient.publicKey, recipient.privateKey);
    expect(vc.decryptFileWithKey(file, fileKey, fctx)).toEqual(bytes);
    // The record key opens only that record.
    expect(() => vc.decryptItemWithKey(other, itemKey, { ...ctx, itemId: 'i2' })).toThrow(DecryptionError);
    expect(() => vc.unwrapKeyFromSender(sharedItemKey, stranger.publicKey, stranger.privateKey)).toThrow(DecryptionError);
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
    expect(vc.decryptProof(proof, fromBase64(team.publicKey), fromBase64(team.privateKey), 'p1')).toEqual(bytes);
    const other = vc.createServiceKeyPair();
    expect(() => vc.decryptProof(proof, fromBase64(other.publicKey), fromBase64(other.privateKey), 'p1')).toThrow(DecryptionError);
    expect(() => vc.decryptProof(proof, fromBase64(team.publicKey), fromBase64(team.privateKey), 'p2')).toThrow(DecryptionError);
  });
});
