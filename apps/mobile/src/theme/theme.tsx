import { createContext, useContext, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';
import { palette, type Colors } from './tokens';

const ThemeContext = createContext<{ colors: Colors; dark: boolean }>({ colors: palette.light, dark: false });

export function ThemeProvider({ children }: { children: ReactNode }) {
  const dark = useColorScheme() === 'dark';
  return (
    <ThemeContext.Provider value={{ colors: dark ? palette.dark : palette.light, dark }}>{children}</ThemeContext.Provider>
  );
}

export const useTheme = () => useContext(ThemeContext);
