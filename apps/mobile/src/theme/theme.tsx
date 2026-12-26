import * as SecureStore from 'expo-secure-store';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AppState, useColorScheme } from 'react-native';
import { serverLook } from '../lib/api';
import { LOOKS, type Colors, type Look } from './tokens';

/** What the person picked in Settings: follow FamilyVault's choice, or always one look. */
export type LookChoice = 'default' | Look;

const CHOICE_KEY = 'fv.look.choice';
const DEFAULT_KEY = 'fv.look.default';
const isLook = (v: string | null): v is Look => !!v && v in LOOKS;

interface ThemeValue {
  colors: Colors;
  dark: boolean;
  look: Look;
  choice: LookChoice;
  setChoice: (choice: LookChoice) => void;
}

const ThemeContext = createContext<ThemeValue>({ colors: LOOKS.mono.light, dark: false, look: 'mono', choice: 'default', setChoice: () => undefined });

/**
 * Light or dark follows the phone. The look (black and white, or emerald and gold) is the person's own
 * choice, else the one staff set at /admin/appearance, remembered from last time so it does not flicker.
 */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const dark = useColorScheme() === 'dark';
  const [choice, setChoiceState] = useState<LookChoice>('default');
  const [fallback, setFallback] = useState<Look>('mono');
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let live = true;
    const update = async () => {
      const latest = await serverLook();
      if (!live || !isLook(latest)) return;
      setFallback(latest);
      await SecureStore.setItemAsync(DEFAULT_KEY, latest).catch(() => undefined);
    };
    (async () => {
      const [c, d] = await Promise.all([CHOICE_KEY, DEFAULT_KEY].map((k) => SecureStore.getItemAsync(k).catch(() => null)));
      if (!live) return;
      if (isLook(c)) setChoiceState(c);
      if (isLook(d)) setFallback(d);
      setLoaded(true);
      void update();
    })();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void update();
    });
    return () => {
      live = false;
      sub.remove();
    };
  }, []);

  const setChoice = useCallback((next: LookChoice) => {
    setChoiceState(next);
    void (next === 'default' ? SecureStore.deleteItemAsync(CHOICE_KEY) : SecureStore.setItemAsync(CHOICE_KEY, next)).catch(() => undefined);
  }, []);

  const look = choice === 'default' ? fallback : choice;
  const value = useMemo(() => ({ colors: LOOKS[look][dark ? 'dark' : 'light'], dark, look, choice, setChoice }), [look, dark, choice, setChoice]);
  if (!loaded) return null; // a moment behind the splash screen
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export const useTheme = () => useContext(ThemeContext);
