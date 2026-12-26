import * as SecureStore from 'expo-secure-store';
import { useSyncExternalStore } from 'react';
import { packFor, type CountryPack } from './countries';

/**
 * The country the person lives in, as set in Settings. Never taken from the phone's location.
 * Kept on this phone. (It must not start a vault "settings" entry: having one changes who can open
 * sign-in steps, see access.ts.)
 */
const KEY = 'fv.country';
let current = packFor(null);
const listeners = new Set<() => void>();

const use = (code: string | null) => {
  current = packFor(code);
  listeners.forEach((l) => l());
};

void SecureStore.getItemAsync(KEY).then(use, () => undefined);

export const country = (): CountryPack => current;

export function setCountry(code: string): void {
  use(code);
  void SecureStore.setItemAsync(KEY, code).catch(() => undefined);
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
export const useCountry = (): CountryPack => useSyncExternalStore(subscribe, country);
