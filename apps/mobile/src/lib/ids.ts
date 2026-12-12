import { randomUUID } from 'expo-crypto';

/** Item and file ids are chosen on the device because they are bound into the ciphertext. */
export const newId = (): string => randomUUID();
