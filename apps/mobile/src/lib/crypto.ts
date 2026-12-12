import sodium from 'react-native-libsodium';
import { VaultCrypto, type Sodium } from '@familyvault/crypto';

/**
 * Native libsodium on iOS and Android (JSI), libsodium.js on web.
 * Requires a development build: Expo Go does not include this native module.
 */
let instance: VaultCrypto | null = null;

export async function getCrypto(): Promise<VaultCrypto> {
  if (!instance) {
    await sodium.ready;
    instance = new VaultCrypto(sodium as unknown as Sodium);
  }
  return instance;
}
