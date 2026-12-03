import { createContext, useContext } from 'react';

export const ThemeContext = createContext(null);

/** Like useTheme, but returns null instead of throwing when there is no ThemeProvider. */
export function useOptionalTheme() {
  return useContext(ThemeContext);
}
