/**
 * The subset of libsodium this package needs.
 *
 * Both `libsodium-wrappers-sumo` (Node, tests, web) and `react-native-libsodium`
 * (iOS / Android, native) implement it, so the app injects whichever fits the
 * platform. Keeping the surface small makes the crypto core easy to audit.
 *
 * Additional data is passed as a string because react-native-libsodium's native
 * AEAD only accepts string AAD (libsodium-wrappers encodes strings as UTF-8, so
 * both produce identical ciphertext).
 */
export interface Sodium {
  crypto_pwhash_ALG_ARGON2ID13: number;
  crypto_pwhash_SALTBYTES: number;
  crypto_aead_xchacha20poly1305_ietf_KEYBYTES: number;
  crypto_aead_xchacha20poly1305_ietf_NPUBBYTES: number;

  randombytes_buf(length: number): Uint8Array;

  crypto_pwhash(
    keyLength: number,
    password: string | Uint8Array,
    salt: Uint8Array,
    opsLimit: number,
    memLimit: number,
    algorithm: number,
  ): Uint8Array;

  crypto_box_keypair(): { publicKey: Uint8Array; privateKey: Uint8Array; keyType?: string };
  crypto_box_seal(message: Uint8Array, publicKey: Uint8Array): Uint8Array;
  crypto_box_seal_open(ciphertext: Uint8Array, publicKey: Uint8Array, privateKey: Uint8Array): Uint8Array;

  crypto_aead_xchacha20poly1305_ietf_encrypt(
    message: Uint8Array,
    additionalData: string,
    secretNonce: null,
    publicNonce: Uint8Array,
    key: Uint8Array,
  ): Uint8Array;
  crypto_aead_xchacha20poly1305_ietf_decrypt(
    secretNonce: null,
    ciphertext: Uint8Array,
    additionalData: string,
    publicNonce: Uint8Array,
    key: Uint8Array,
  ): Uint8Array;
}
