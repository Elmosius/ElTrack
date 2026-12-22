import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

export type ThemeMode = 'auto' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

const themeStorageKey = 'theme';
const themeModes = ['auto', 'light', 'dark'] as const;

function isThemeMode(value: unknown): value is ThemeMode {
  return typeof value === 'string' && themeModes.includes(value as ThemeMode);
}

function getSystemTheme(): ResolvedTheme {
  try {
    return typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

function getStoredThemeMode(): ThemeMode {
  try {
    if (typeof window === 'undefined') return 'auto';

    const stored = window.localStorage.getItem(themeStorageKey);
    return isThemeMode(stored) ? stored : 'auto';
  } catch {
    return 'auto';
  }
}

function syncThemeDom(mode: ThemeMode, systemTheme: ResolvedTheme) {
  if (typeof document === 'undefined') return;

  const resolved = mode === 'auto' ? systemTheme : mode;
  const root = document.documentElement;

  root.classList.remove('light', 'dark');
  root.classList.add(resolved);
  root.style.colorScheme = resolved;

  if (mode === 'auto') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', mode);
}

export function resolveThemeMode(mode: ThemeMode): ResolvedTheme {
  return mode === 'auto' ? getSystemTheme() : mode;
}

export function applyThemeMode(mode: ThemeMode) {
  if (typeof document === 'undefined') return;

  syncThemeDom(mode, getSystemTheme());

  try {
    if (typeof window === 'undefined') return;
    if (mode === 'auto') window.localStorage.removeItem(themeStorageKey);
    else window.localStorage.setItem(themeStorageKey, mode);
  } catch {
    // Storage can be unavailable in restricted browser contexts.
  }
}

export function useTheme() {
  const [mode, setModeState] = useState<ThemeMode>('auto');
  const [systemTheme, setSystemTheme] = useState<ResolvedTheme>('light');
  const activeModeRef = useRef<ThemeMode>('auto');
  const setMode = useCallback((nextMode: ThemeMode) => {
    activeModeRef.current = nextMode;
    setModeState(nextMode);
    applyThemeMode(nextMode);
  }, []);

  useEffect(() => {
    let currentSystemTheme = getSystemTheme();
    const initialMode = getStoredThemeMode();
    activeModeRef.current = initialMode;
    setModeState(initialMode);
    setSystemTheme(currentSystemTheme);
    syncThemeDom(initialMode, currentSystemTheme);

    let mediaQuery: MediaQueryList | undefined;
    try {
      if (typeof window.matchMedia === 'function') mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    } catch {
      // Keep the light fallback when media queries are unavailable.
    }
    const handleSystemThemeChange = (event: MediaQueryListEvent) => {
      const nextSystemTheme = event.matches ? 'dark' : 'light';
      currentSystemTheme = nextSystemTheme;
      setSystemTheme(nextSystemTheme);

      if (activeModeRef.current === 'auto') {
        syncThemeDom('auto', nextSystemTheme);
      }
    };

    mediaQuery?.addEventListener('change', handleSystemThemeChange);
    const handleStorageChange = (event: StorageEvent) => {
      if (event.key !== themeStorageKey && event.key !== null) return;

      const nextMode = getStoredThemeMode();
      activeModeRef.current = nextMode;
      setModeState(nextMode);
      syncThemeDom(nextMode, currentSystemTheme);
    };
    window.addEventListener('storage', handleStorageChange);

    return () => {
      mediaQuery?.removeEventListener('change', handleSystemThemeChange);
      window.removeEventListener('storage', handleStorageChange);
    };
  }, []);

  return useMemo(
    () => ({
      mode,
      resolvedTheme: mode === 'auto' ? systemTheme : mode,
      setMode,
    }),
    [mode, systemTheme, setMode],
  );
}
