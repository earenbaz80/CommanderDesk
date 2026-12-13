import { useEffect, useState } from 'react';

export type ThemePreference = 'auto' | 'dark' | 'light';
export type ColorScheme =
  | 'phosphor'
  | 'amber'
  | 'phosphor-red'
  | 'eink'
  | 'norton'
  | 'solarized';

export interface ColorSchemeOption {
  id: ColorScheme;
  label: string;
  shortLabel: string;
  category: 'phosphor' | 'classic';
  swatchBg: string;
  swatchFg: string;
  swatchAccent?: string;
  swatchAccent2?: string;
}

export const COLOR_SCHEMES: ColorSchemeOption[] = [
  {
    id: 'phosphor',
    label: 'Fósforo Verde',
    shortLabel: 'Fósforo',
    category: 'phosphor',
    swatchBg: '#030603',
    swatchFg: '#64ff2e',
    swatchAccent: '#ffb300',
    swatchAccent2: '#ff453a',
  },
  {
    id: 'amber',
    label: 'Fósforo Ámbar',
    shortLabel: 'Ámbar',
    category: 'phosphor',
    swatchBg: '#080500',
    swatchFg: '#ffb300',
  },
  {
    id: 'phosphor-red',
    label: 'Fósforo Rojo',
    shortLabel: 'Rojo',
    category: 'phosphor',
    swatchBg: '#080202',
    swatchFg: '#ff453a',
  },
  {
    id: 'eink',
    label: 'E-Ink B/N',
    shortLabel: 'E-Ink',
    category: 'classic',
    swatchBg: '#f4f4ef',
    swatchFg: '#111111',
  },
  {
    id: 'norton',
    label: 'Norton Cmd',
    shortLabel: 'Norton',
    category: 'classic',
    swatchBg: '#000084',
    swatchFg: '#ffff55',
    swatchAccent: '#66ffff',
  },
  {
    id: 'solarized',
    label: 'Solarized',
    shortLabel: 'Solarized',
    category: 'classic',
    swatchBg: '#002b36',
    swatchFg: '#2aa198',
  },
];

const THEME_STORAGE_KEY = 'phosphordesk_theme_pref';
const SCHEME_STORAGE_KEY = 'phosphordesk_color_scheme';

function isValidScheme(value: string | null): value is ColorScheme {
  return (
    value === 'phosphor' ||
    value === 'amber' ||
    value === 'phosphor-red' ||
    value === 'eink' ||
    value === 'norton' ||
    value === 'solarized'
  );
}

export function useAutoTheme() {
  const [preference, setPreference] = useState<ThemePreference>(() => {
    if (typeof window === 'undefined') return 'auto';
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'light' || saved === 'auto') {
      return saved;
    }
    return 'auto';
  });

  const [colorScheme, setColorScheme] = useState<ColorScheme>(() => {
    if (typeof window === 'undefined') return 'phosphor';
    const saved = window.localStorage.getItem(SCHEME_STORAGE_KEY);
    if (isValidScheme(saved)) {
      return saved;
    }
    return 'phosphor';
  });

  const [systemDark, setSystemDark] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  useEffect(() => {
    const mql = window.matchMedia('(prefers-color-scheme: dark)');
    setSystemDark(mql.matches);
    const listener = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mql.addEventListener('change', listener);
    return () => mql.removeEventListener('change', listener);
  }, []);

  const resolvedTheme: 'dark' | 'light' =
    preference === 'auto' ? (systemDark ? 'dark' : 'light') : preference;

  useEffect(() => {
    const root = document.documentElement;
    if (resolvedTheme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    root.setAttribute('data-scheme', colorScheme);
    window.localStorage.setItem(THEME_STORAGE_KEY, preference);
    window.localStorage.setItem(SCHEME_STORAGE_KEY, colorScheme);
  }, [preference, resolvedTheme, colorScheme]);

  return {
    preference,
    setPreference,
    colorScheme,
    setColorScheme,
    resolvedTheme,
    systemDark,
  };
}
