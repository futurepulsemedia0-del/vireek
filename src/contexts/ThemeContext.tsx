import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { applyThemeColor } from '@/lib/themeColor';
import { withThemeFreeze } from '@/lib/themeTransition';

export type Theme = 'light' | 'dark';
export type ThemePreference = Theme | 'system';

interface ThemeContextValue {
  theme: Theme;
  preference: ThemePreference;
  setThemePreference: (pref: ThemePreference) => void;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);
const STORAGE_KEY = 'vireek-theme';
// Written ONLY on an explicit user choice. Legacy builds auto-saved 'system' on every
// mount, so a stored 'system' without this marker is NOT an explicit choice.
const EXPLICIT_KEY = 'vireek-theme-explicit';
const DARK_QUERY = '(prefers-color-scheme: dark)';

// Server render / prerender: useLayoutEffect would warn there.
const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

function getSystemTheme(): Theme {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return 'light';
  return window.matchMedia(DARK_QUERY).matches ? 'dark' : 'light';
}

function readStoredPreference(): ThemePreference {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === 'light' || stored === 'dark') return stored;
    if (stored === 'system' && localStorage.getItem(EXPLICIT_KEY) === '1') return 'system';
  } catch {
    /* storage unavailable (private mode / blocked) → default */
  }
  return 'light';
}

/** The ONLY place that touches the DOM for theming: one class flip + the browser-chrome colour. */
function applyThemeToDom(theme: Theme): void {
  document.documentElement.classList.toggle('dark', theme === 'dark');
  applyThemeColor(theme);
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreference] = useState<ThemePreference>(readStoredPreference);
  const [systemTheme, setSystemTheme] = useState<Theme>(getSystemTheme);

  // Derived synchronously (no effect + second render): `theme` is correct in the very render that changes `preference`.
  const theme: Theme = preference === 'system' ? systemTheme : preference;

  // Initial mount and OS-driven changes. A user click has already applied the DOM below, so this is then a no-op.
  useIsoLayoutEffect(() => {
    const dark = document.documentElement.classList.contains('dark');
    if (dark === (theme === 'dark')) {
      applyThemeColor(theme);
      return;
    }
    withThemeFreeze(() => applyThemeToDom(theme));
  }, [theme]);

  useEffect(() => {
    if (preference !== 'system' || typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia(DARK_QUERY);
    const handleChange = () => setSystemTheme(media.matches ? 'dark' : 'light');
    handleChange();
    media.addEventListener('change', handleChange);
    return () => media.removeEventListener('change', handleChange);
  }, [preference]);

  const setThemePreference = useCallback((pref: ThemePreference) => {
    // DOM first and synchronously: the page switches in this tick, React state follows.
    withThemeFreeze(() => applyThemeToDom(pref === 'system' ? getSystemTheme() : pref));
    setPreference(pref);
    try {
      localStorage.setItem(STORAGE_KEY, pref);
      localStorage.setItem(EXPLICIT_KEY, '1');
    } catch {
      /* non-critical */
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setThemePreference(document.documentElement.classList.contains('dark') ? 'light' : 'dark');
  }, [setThemePreference]);

  const value = useMemo(
    () => ({ theme, preference, setThemePreference, toggleTheme }),
    [theme, preference, setThemePreference, toggleTheme],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) throw new Error('useTheme must be used within a ThemeProvider');
  return context;
}
