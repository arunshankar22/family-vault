import { randomBytes } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import lib from 'libsodium-wrappers-sumo';
import { VaultCrypto, createNobleSodium, type Sodium } from './index';

const noble = createNobleSodium((n) => new Uint8Array(randomBytes(n)));
const FAST = { opsLimit: 2, memLimit: 8 * 1024 * 1024 };

let native: Sodium;
beforeAll(async () => {
  await lib.ready;
  native = lib as unknown as Sodium;
});

/** The pure-JS fallback must be interchangeable with libsodium in both directions. */
describe('noble fallback is byte-compatible with libsodium', () => {
  it('Argon2id gives identical keys', () => {
    const salt = new Uint8Array(randomBytes(16));
    const a = native.crypto_pwhash(32, 'our blue kettle sings', salt, 2, 8 * 1024 * 1024, 2);
    const b = noble.crypto_pwhash(32, 'our blue kettle sings', salt, 2, 8 * 1024 * 1024, 2);
    expect(b).toEqual(a);
  });

  it('XChaCha20-Poly1305 ciphertext is identical and opens either way', () => {
    const key = new Uint8Array(randomBytes(32));
    const nonce = new Uint8Array(randomBytes(24));
    const msg = new Uint8Array(randomBytes(300));
    const a = native.crypto_aead_xchacha20poly1305_ietf_encrypt(msg, 'aad:1', null, nonce, key);
    const b = noble.crypto_aead_xchacha20poly1305_ietf_encrypt(msg, 'aad:1', null, nonce, key);
    expect(b).toEqual(a);
    expect(noble.crypto_aead_xchacha20poly1305_ietf_decrypt(null, a, 'aad:1', nonce, key)).toEqual(msg);
    expect(() => noble.crypto_aead_xchacha20poly1305_ietf_decrypt(null, a, 'aad:2', nonce, key)).toThrow();
  });

  it('sealed boxes open across implementations', () => {
    const n = native.crypto_box_keypair();
    const j = noble.crypto_box_keypair();
    const msg = new Uint8Array(randomBytes(32));
    expect(noble.crypto_box_seal_open(native.crypto_box_seal(msg, j.publicKey), j.publicKey, j.privateKey)).toEqual(msg);
    expect(native.crypto_box_seal_open(noble.crypto_box_seal(msg, n.publicKey), n.publicKey, n.privateKey)).toEqual(msg);
    expect(noble.crypto_box_seal_open(noble.crypto_box_seal(msg, j.publicKey), j.publicKey, j.privateKey)).toEqual(msg);
  });

  it('a Keeper on native libsodium can share with a nominee on the JS fallback', () => {
    const keeperVc = new VaultCrypto(native);
    const nomineeVc = new VaultCrypto(noble);
    const nominee = nomineeVc.createAccountKeys('nominee family passphrase', FAST);
    expect(keeperVc.unlockWithPassphrase('nominee family passphrase', nominee.bundle).pqSeed).toEqual(nominee.pqSeed);

    const layerKey = keeperVc.generateLayerKey();
    const ctx = { vaultId: 'v', itemId: 'i', layer: 1 as const };
    const item = keeperVc.encryptItem({ title: 'NRMA Home' }, layerKey, ctx);
    // Post-quantum hybrid wrap, and the classic one for version 1 accounts.
    for (const to of [keeperVc.recipientKeys(nominee.bundle), nominee.bundle.publicKey]) {
      const wrapped = keeperVc.wrapKeyForRecipient(layerKey, to);
      const opened = nomineeVc.unwrapKeyFromSender(wrapped, nominee);
      expect(nomineeVc.decryptItem(item, opened, ctx)).toEqual({ title: 'NRMA Home' });
    }
  });
});
