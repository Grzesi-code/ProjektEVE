import { createContext, useContext, useMemo, type ReactNode } from 'react';

export type FontScale = 'small' | 'default' | 'large';

const SCALES: Record<FontScale, number> = { small: 0.92, default: 1, large: 1.14 };

type ThemeValue = { fontScale: FontScale; scale: number };

const ThemeContext = createContext<ThemeValue>({ fontScale: 'default', scale: 1 });

export function EveThemeProvider({ fontScale = 'default', children }: { fontScale?: FontScale; children: ReactNode }) {
  const value = useMemo(() => ({ fontScale, scale: SCALES[fontScale] ?? 1 }), [fontScale]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useEveTheme(): ThemeValue {
  return useContext(ThemeContext);
}

export function useScaled(v: number): number {
  return Math.round(v * useEveTheme().scale);
}

export { SCALES };
