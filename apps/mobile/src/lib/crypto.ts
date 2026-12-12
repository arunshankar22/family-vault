import Constants, { ExecutionEnvironment } from 'expo-constants';
import { getRandomBytes } from 'expo-crypto';
import { createNobleSodium, DEFAULT_KDF, EXPO_GO_KDF, VaultCrypto, type KdfOptions, type Sodium } from '@familyvault/crypto';

/**
 * Development and store builds use native libsodium (react-native-libsodium, JSI).
 * Expo Go does not include that native module, so there we fall back to the
 * pure-JS implementation, which tests show is byte-compatible with libsodium.
 */
export const usingJsCrypto = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

/** Argon2id settings for new passphrases. Lighter in Expo Go because pure-JS Argon2 is slow. */
export const kdfForThisDevice: KdfOptions = usingJsCrypto ? EXPO_GO_KDF : DEFAULT_KDF;

let instance: VaultCrypto | null = null;

export async function getCrypto(): Promise<VaultCrypto> {
  if (instance) return instance;
  let sodium: Sodium;
  if (usingJsCrypto) {
    sodium = createNobleSodium((n) => getRandomBytes(n));
  } else {
    // Loaded lazily so Expo Go never touches the missing native module.
    const native = require('react-native-libsodium').default;
    await native.ready;
    sodium = native as Sodium;
  }
  instance = new VaultCrypto(sodium);
  return instance;
}
