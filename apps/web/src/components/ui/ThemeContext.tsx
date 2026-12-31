import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  applyLocalePreference,
  detectSystemLocale,
  readStoredLocalePreference,
  resolveEffectiveLocale,
  type LocaleCode,
  type LocalePreference,
} from '../../i18n';
import { applyFullscreenMode } from '../../platform/ogunSystem';
import {
  DEFAULT_RECENT_FILES_MAX_MB,
  getRecentFilesMaxMb,
  setRecentFilesMaxMb as persistRecentFilesMaxMb,
} from '../../platform/recentFiles';

export type ThemeMode = 'light' | 'dark' | 'system';

interface ThemeContextValue {
  mode: ThemeMode;
  resolved: 'light' | 'dark';
  setMode: (mode: ThemeMode) => void;
  cycleMode: () => void;
  showCliCommand: boolean;
  setShowCliCommand: (show: boolean) => void;
  backgroundPreload: boolean;
  setBackgroundPreload: (enabled: boolean) => void;
  fullscreen: boolean;
  setFullscreen: (enabled: boolean) => void;
  toggleFullscreen: () => void;
  recentFilesMaxMb: number;
  setRecentFilesMaxMb: (mb: number) => void;
  locale: LocalePreference;
  effectiveLocale: LocaleCode;
  setLocale: (pref: LocalePreference) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);
const STORAGE_KEY = 'ogun-theme';
const SHOW_CLI_STORAGE_KEY = 'ogun-show-cli-command-v2';
const BG_PRELOAD_STORAGE_KEY = 'ogun-bg-preload';

function getSystemDark(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<ThemeMode>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === 'light' || saved === 'dark' || saved === 'system') return saved;
    } catch {
      // ignore storage errors
    }
    return 'system';
  });

  const [systemDark, setSystemDark] = useState<boolean>(getSystemDark);
  const [showCliCommand, setShowCliCommandState] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SHOW_CLI_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const [backgroundPreload, setBackgroundPreloadState] = useState<boolean>(() => {
    try {
      return localStorage.getItem(BG_PRELOAD_STORAGE_KEY) !== 'false';
    } catch {
      return true;
    }
  });

  const [fullscreen, setFullscreenState] = useState<boolean>(false);
  const [recentFilesMaxMb, setRecentFilesMaxMbState] = useState<number>(() => {
    try {
      return getRecentFilesMaxMb();
    } catch {
      return DEFAULT_RECENT_FILES_MAX_MB;
    }
  });
  const [locale, setLocaleState] = useState<LocalePreference>(() => {
    if (typeof window !== 'undefined' && import.meta.env?.MODE === 'test') {
      return 'en';
    }
    return readStoredLocalePreference();
  });
  const effectiveLocale =
    typeof window !== 'undefined' && import.meta.env?.MODE === 'test' && locale === 'system'
      ? detectSystemLocale([])
      : resolveEffectiveLocale(locale);
  const hasEnteredFullscreenRef = useRef(false);
  const browserFullscreenActiveRef = useRef(false);

  useEffect(() => {
    if (fullscreen) {
      hasEnteredFullscreenRef.current = true;
    }
    if (!hasEnteredFullscreenRef.current && !fullscreen) return;
    void applyFullscreenMode(fullscreen);
  }, [fullscreen]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onFullscreenChange = () => {
      if (document.fullscreenElement) {
        browserFullscreenActiveRef.current = true;
      } else if (browserFullscreenActiveRef.current) {
        browserFullscreenActiveRef.current = false;
        setFullscreenState(false);
      }
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  useEffect(() => {
    if (!fullscreen || typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      setFullscreenState(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [fullscreen]);

  useEffect(() => {
    try {
      localStorage.setItem(SHOW_CLI_STORAGE_KEY, String(showCliCommand));
    } catch {
      // ignore storage errors
    }
  }, [showCliCommand]);

  useEffect(() => {
    try {
      localStorage.setItem(BG_PRELOAD_STORAGE_KEY, String(backgroundPreload));
    } catch {
      // ignore storage errors
    }
  }, [backgroundPreload]);

  useEffect(() => {
    if (!window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  const resolved: 'light' | 'dark' =
    mode === 'dark' || (mode === 'system' && systemDark) ? 'dark' : 'light';

  useEffect(() => {
    document.documentElement.classList.toggle('dark', resolved === 'dark');
    document.documentElement.dataset.theme = mode;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', resolved === 'dark' ? '#09090B' : '#F8FAFC');
    }
    try {
      localStorage.setItem(STORAGE_KEY, mode);
    } catch {
      // ignore
    }
  }, [mode, resolved]);

  const setMode = (next: ThemeMode) => setModeState(next);
  const cycleMode = () => {
    setModeState((prev) => (prev === 'system' ? 'light' : prev === 'light' ? 'dark' : 'system'));
  };
  const setShowCliCommand = (show: boolean) => setShowCliCommandState(show);
  const setBackgroundPreload = (enabled: boolean) => setBackgroundPreloadState(enabled);
  const setFullscreen = (enabled: boolean) => setFullscreenState(enabled);
  const toggleFullscreen = () => setFullscreenState((prev) => !prev);
  const setRecentFilesMaxMb = (mb: number) => {
    const next = persistRecentFilesMaxMb(mb);
    setRecentFilesMaxMbState(next);
  };
  const setLocale = (pref: LocalePreference) => {
    setLocaleState(pref);
    void applyLocalePreference(pref);
  };

  return (
    <ThemeContext.Provider
      value={{
        mode,
        resolved,
        setMode,
        cycleMode,
        showCliCommand,
        setShowCliCommand,
        backgroundPreload,
        setBackgroundPreload,
        fullscreen,
        setFullscreen,
        toggleFullscreen,
        recentFilesMaxMb,
        setRecentFilesMaxMb,
        locale,
        effectiveLocale,
        setLocale,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used inside ThemeProvider');
  }
  return ctx;
}

export function useOnlineStatus(): boolean {
  const [online, setOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  return online;
}

export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState<boolean>(() =>
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false,
  );

  useEffect(() => {
    if (!window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const handler = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  return reduced;
}
