import { xchacha20poly1305 } from '@noble/ciphers/chacha.js';
import { hsalsa, secretbox } from '@noble/ciphers/salsa.js';
import { x25519 } from '@noble/curves/ed25519.js';
import { argon2id } from '@noble/hashes/argon2.js';
import { blake2b } from '@noble/hashes/blake2.js';
import { utf8 } from './encoding';
import type { Sodium } from './sodium';

/**
 * Pure-JavaScript implementation of the libsodium subset in `Sodium`, built on the
 * audited @noble libraries. It produces byte-for-byte the same output as libsodium
 * (see noble-sodium.test.ts), so data written by one opens with the other.
 *
 * Used where native libsodium is unavailable, such as Expo Go during prototype
 * testing. It is slower than native code, especially Argon2id, so callers should
 * use lighter KDF settings with it (see EXPO_GO_KDF).
 */
export function createNobleSodium(randomBytes: (n: number) => Uint8Array): Sodium {
  const box = (message: Uint8Array, nonce: Uint8Array, publicKey: Uint8Array, privateKey: Uint8Array) =>
    secretbox(beforenm(publicKey, privateKey), nonce).seal(message);
  const boxOpen = (ciphertext: Uint8Array, nonce: Uint8Array, publicKey: Uint8Array, privateKey: Uint8Array) =>
    secretbox(beforenm(publicKey, privateKey), nonce).open(ciphertext);

  return {
    crypto_pwhash_ALG_ARGON2ID13: 2,
    crypto_pwhash_SALTBYTES: 16,
    crypto_aead_xchacha20poly1305_ietf_KEYBYTES: 32,
    crypto_aead_xchacha20poly1305_ietf_NPUBBYTES: 24,

    randombytes_buf: (n) => randomBytes(n),

    crypto_pwhash(keyLength, password, salt, opsLimit, memLimit, algorithm) {
      if (algorithm !== 2) throw new Error('Only Argon2id is supported');
      const pw = typeof password === 'string' ? utf8.encode(password) : password;
      // libsodium: memlimit in bytes, parallelism 1, version 0x13.
      return argon2id(pw, salt, { t: opsLimit, m: Math.floor(memLimit / 1024), p: 1, dkLen: keyLength, maxmem: memLimit + 1024 * 1024 });
    },

    crypto_box_keypair() {
      const privateKey = randomBytes(32);
      return { publicKey: x25519.getPublicKey(privateKey), privateKey, keyType: 'x25519' };
    },

    // Sealed box: ephemeral key pair, nonce = BLAKE2b-192(ephemeralPk || recipientPk).
    crypto_box_seal(message, publicKey) {
      const esk = randomBytes(32);
      const epk = x25519.getPublicKey(esk);
      const nonce = blake2b(concat(epk, publicKey), { dkLen: 24 });
      const sealed = box(message, nonce, publicKey, esk);
      esk.fill(0);
      return concat(epk, sealed);
    },

    crypto_box_seal_open(ciphertext, publicKey, privateKey) {
      if (ciphertext.length < 48) throw new Error('ciphertext too short');
      const epk = ciphertext.subarray(0, 32);
      const nonce = blake2b(concat(epk, publicKey), { dkLen: 24 });
      return boxOpen(ciphertext.subarray(32), nonce, epk, privateKey);
    },

    crypto_aead_xchacha20poly1305_ietf_encrypt(message, additionalData, _secretNonce, publicNonce, key) {
      return xchacha20poly1305(key, publicNonce, utf8.encode(additionalData)).encrypt(message);
    },

    crypto_aead_xchacha20poly1305_ietf_decrypt(_secretNonce, ciphertext, additionalData, publicNonce, key) {
      return xchacha20poly1305(key, publicNonce, utf8.encode(additionalData)).decrypt(ciphertext);
    },
  };
}

/** Lighter Argon2id settings for the pure-JS path (prototype only). Stored in the key bundle. */
export const EXPO_GO_KDF = { opsLimit: 2, memLimit: 16 * 1024 * 1024 };

// crypto_box_beforenm: HSalsa20(X25519(sk, pk), zero nonce).
const SIGMA = new Uint32Array([0x61707865, 0x3320646e, 0x79622d32, 0x6b206574]);
function beforenm(publicKey: Uint8Array, privateKey: Uint8Array): Uint8Array {
  const shared = x25519.getSharedSecret(privateKey, publicKey);
  const out = new Uint32Array(8);
  hsalsa(SIGMA, u32(shared), new Uint32Array(4), out);
  shared.fill(0);
  return toLE(out);
}

function u32(bytes: Uint8Array): Uint32Array {
  const out = new Uint32Array(bytes.length / 4);
  for (let i = 0; i < out.length; i++) {
    out[i] = bytes[i * 4] | (bytes[i * 4 + 1] << 8) | (bytes[i * 4 + 2] << 16) | (bytes[i * 4 + 3] << 24);
  }
  return out;
}

function toLE(words: Uint32Array): Uint8Array {
  const out = new Uint8Array(words.length * 4);
  words.forEach((w, i) => {
    out[i * 4] = w & 0xff;
    out[i * 4 + 1] = (w >>> 8) & 0xff;
    out[i * 4 + 2] = (w >>> 16) & 0xff;
    out[i * 4 + 3] = (w >>> 24) & 0xff;
  });
  return out;
}

function concat(a: Uint8Array, b: Uint8Array): Uint8Array {
  const out = new Uint8Array(a.length + b.length);
  out.set(a);
  out.set(b, a.length);
  return out;
}
