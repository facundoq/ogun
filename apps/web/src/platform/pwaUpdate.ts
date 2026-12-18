import { useSyncExternalStore } from 'react';
import { registerSW, type RegisterSWOptions } from 'virtual:pwa-register';
import { isNativePlatform } from './index';
import { pruneStaleWasmCaches } from './modelCache';

export type AppUpdatePhase =
  | 'idle'
  | 'checking'
  | 'updating'
  | 'applying'
  | 'ready'
  | 'up-to-date'
  | 'offline';

export interface AppUpdateState {
  supported: boolean;
  phase: AppUpdatePhase;
  blocking: boolean;
  canSkip: boolean;
  errorMessage?: string;
}

export interface InitPwaUpdaterOptions {
  startupWindowMs?: number;
  skipDelayMs?: number;
  blockingTimeoutMs?: number;
  reloadCooldownMs?: number;
  minCheckIntervalMs?: number;
  pollIntervalMs?: number;
  statusBannerDurationMs?: number;
  isNative?: () => boolean;
  registerSW?: (options?: RegisterSWOptions) => (reloadPage?: boolean) => Promise<void>;
  reload?: () => void;
  now?: () => number;
}

const DEFAULT_STARTUP_WINDOW_MS = 10_000;
const DEFAULT_SKIP_DELAY_MS = 4_000;
const DEFAULT_BLOCKING_TIMEOUT_MS = 15_000;
const DEFAULT_RELOAD_COOLDOWN_MS = 20_000;
const DEFAULT_MIN_CHECK_INTERVAL_MS = 60_000;
const DEFAULT_POLL_INTERVAL_MS = 15 * 60_000;
const DEFAULT_STATUS_BANNER_DURATION_MS = 3_000;
const LAST_RELOAD_STORAGE_KEY = 'ogun-sw-last-reload';

const INITIAL_STATE: AppUpdateState = {
  supported: false,
  phase: 'idle',
  blocking: false,
  canSkip: false,
};

let state: AppUpdateState = { ...INITIAL_STATE };
const listeners = new Set<() => void>();

let initialized = false;
let skipped = false;
let manualCheckActive = false;
let startedAt = 0;
let lastAutoCheckAt = 0;
let swUrl = '/sw.js';
let swRegistration: ServiceWorkerRegistration | null = null;
let inFlightCheck: Promise<'checked' | 'offline' | 'unsupported'> | null = null;

let skipTimer: ReturnType<typeof setTimeout> | null = null;
let blockingTimer: ReturnType<typeof setTimeout> | null = null;
let statusResetTimer: ReturnType<typeof setTimeout> | null = null;
let pollTimer: ReturnType<typeof setInterval> | null = null;
const cleanups: Array<() => void> = [];
const observedWorkers = new WeakSet<ServiceWorker>();

let config: Required<InitPwaUpdaterOptions> = {
  startupWindowMs: DEFAULT_STARTUP_WINDOW_MS,
  skipDelayMs: DEFAULT_SKIP_DELAY_MS,
  blockingTimeoutMs: DEFAULT_BLOCKING_TIMEOUT_MS,
  reloadCooldownMs: DEFAULT_RELOAD_COOLDOWN_MS,
  minCheckIntervalMs: DEFAULT_MIN_CHECK_INTERVAL_MS,
  pollIntervalMs: DEFAULT_POLL_INTERVAL_MS,
  statusBannerDurationMs: DEFAULT_STATUS_BANNER_DURATION_MS,
  isNative: isNativePlatform,
  registerSW,
  reload: () => {
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  },
  now: () => Date.now(),
};

function emit(): void {
  for (const listener of listeners) {
    listener();
  }
}

function setState(next: AppUpdateState): void {
  state = next;
  emit();
}

function clearBlockingTimers(): void {
  if (skipTimer !== null) {
    clearTimeout(skipTimer);
    skipTimer = null;
  }
  if (blockingTimer !== null) {
    clearTimeout(blockingTimer);
    blockingTimer = null;
  }
}

function clearStatusResetTimer(): void {
  if (statusResetTimer !== null) {
    clearTimeout(statusResetTimer);
    statusResetTimer = null;
  }
}

function scheduleStatusReset(expectedPhase: AppUpdatePhase): void {
  clearStatusResetTimer();
  statusResetTimer = setTimeout(() => {
    statusResetTimer = null;
    if (state.phase === expectedPhase) {
      setState({
        ...state,
        phase: 'idle',
        blocking: false,
        canSkip: false,
      });
    }
  }, config.statusBannerDurationMs);
}

function readLastReloadAt(): number {
  try {
    if (typeof sessionStorage === 'undefined') return 0;
    const raw = sessionStorage.getItem(LAST_RELOAD_STORAGE_KEY);
    const parsed = raw ? Number(raw) : 0;
    return Number.isFinite(parsed) ? parsed : 0;
  } catch {
    return 0;
  }
}

function writeLastReloadAt(ts: number): void {
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(LAST_RELOAD_STORAGE_KEY, String(ts));
    }
  } catch {
    // Ignore restricted storage
  }
}

function isInReloadCooldown(): boolean {
  const last = readLastReloadAt();
  if (!last) return false;
  return config.now() - last < config.reloadCooldownMs;
}

function isInStartupWindow(): boolean {
  return !skipped && config.now() - startedAt <= config.startupWindowMs;
}

function hasServiceWorkerController(): boolean {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return false;
  return Boolean(navigator.serviceWorker.controller);
}

function triggerReload(): void {
  clearBlockingTimers();
  clearStatusResetTimer();
  writeLastReloadAt(config.now());
  setState({
    ...state,
    phase: 'applying',
    blocking: true,
    canSkip: false,
  });
  config.reload();
}

function beginUpdating(blocking: boolean): void {
  clearStatusResetTimer();
  clearBlockingTimers();

  setState({
    ...state,
    phase: 'updating',
    blocking,
    canSkip: false,
    errorMessage: undefined,
  });

  if (blocking) {
    skipTimer = setTimeout(() => {
      skipTimer = null;
      if (state.phase === 'updating' && state.blocking) {
        setState({
          ...state,
          canSkip: true,
        });
      }
    }, config.skipDelayMs);

    blockingTimer = setTimeout(() => {
      blockingTimer = null;
      if (state.phase === 'updating' && state.blocking) {
        skipped = true;
        setState({
          ...state,
          blocking: false,
          canSkip: false,
        });
      }
    }, config.blockingTimeoutMs);
  }
}

function handleInstallingWorker(worker: ServiceWorker | null | undefined): void {
  if (!worker || observedWorkers.has(worker)) return;
  if (!hasServiceWorkerController()) {
    // First-ever install should never interrupt the user with an updating screen.
    return;
  }

  observedWorkers.add(worker);
  const shouldBlock = manualCheckActive || isInStartupWindow();
  beginUpdating(shouldBlock);

  const onStateChange = () => {
    if (worker.state === 'redundant') {
      clearBlockingTimers();
      manualCheckActive = false;
      if (state.phase === 'updating') {
        setState({
          ...state,
          phase: 'idle',
          blocking: false,
          canSkip: false,
        });
      }
      worker.removeEventListener('statechange', onStateChange);
    } else if (worker.state === 'activated') {
      worker.removeEventListener('statechange', onStateChange);
    }
  };

  worker.addEventListener('statechange', onStateChange);
  cleanups.push(() => worker.removeEventListener('statechange', onStateChange));
}

function handleNeedReload(): void {
  clearBlockingTimers();
  clearStatusResetTimer();

  const shouldAutoReload =
    (manualCheckActive || isInStartupWindow()) && !isInReloadCooldown();
  manualCheckActive = false;

  if (shouldAutoReload) {
    triggerReload();
    return;
  }

  setState({
    ...state,
    phase: 'ready',
    blocking: false,
    canSkip: false,
  });
}

export function getAppUpdateState(): AppUpdateState {
  return state;
}

export function subscribeAppUpdateState(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useAppUpdateState(): AppUpdateState {
  return useSyncExternalStore(subscribeAppUpdateState, getAppUpdateState, () => INITIAL_STATE);
}

export function initPwaUpdater(options: InitPwaUpdaterOptions = {}): void {
  if (initialized) return;
  initialized = true;

  config = {
    startupWindowMs: options.startupWindowMs ?? DEFAULT_STARTUP_WINDOW_MS,
    skipDelayMs: options.skipDelayMs ?? DEFAULT_SKIP_DELAY_MS,
    blockingTimeoutMs: options.blockingTimeoutMs ?? DEFAULT_BLOCKING_TIMEOUT_MS,
    reloadCooldownMs: options.reloadCooldownMs ?? DEFAULT_RELOAD_COOLDOWN_MS,
    minCheckIntervalMs: options.minCheckIntervalMs ?? DEFAULT_MIN_CHECK_INTERVAL_MS,
    pollIntervalMs: options.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS,
    statusBannerDurationMs: options.statusBannerDurationMs ?? DEFAULT_STATUS_BANNER_DURATION_MS,
    isNative: options.isNative ?? isNativePlatform,
    registerSW: options.registerSW ?? registerSW,
    reload:
      options.reload ??
      (() => {
        if (typeof window !== 'undefined') {
          window.location.reload();
        }
      }),
    now: options.now ?? (() => Date.now()),
  };

  startedAt = config.now();
  skipped = false;
  manualCheckActive = false;
  lastAutoCheckAt = 0;

  void pruneStaleWasmCaches();

  const supported =
    typeof window !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    'serviceWorker' in navigator &&
    !config.isNative();

  setState({
    supported,
    phase: 'idle',
    blocking: false,
    canSkip: false,
  });

  if (!supported) return;

  const onPreloadError = () => {
    if (!isInReloadCooldown()) {
      triggerReload();
    } else {
      setState({
        ...state,
        phase: 'ready',
        blocking: false,
        canSkip: false,
      });
    }
  };
  window.addEventListener('vite:preloadError', onPreloadError);
  cleanups.push(() => window.removeEventListener('vite:preloadError', onPreloadError));

  const onVisibilityChange = () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
      void checkForAppUpdate({ manual: false });
    }
  };
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibilityChange);
    cleanups.push(() => document.removeEventListener('visibilitychange', onVisibilityChange));
  }

  pollTimer = setInterval(() => {
    if (typeof document === 'undefined' || document.visibilityState === 'visible') {
      void checkForAppUpdate({ manual: false });
    }
  }, config.pollIntervalMs);

  config.registerSW({
    immediate: true,
    onNeedReload: () => {
      handleNeedReload();
    },
    onRegisteredSW: (url, registration) => {
      swUrl = url || '/sw.js';
      swRegistration = registration ?? null;
      if (!registration) return;

      const onUpdateFound = () => {
        handleInstallingWorker(registration.installing);
      };
      registration.addEventListener('updatefound', onUpdateFound);
      cleanups.push(() => registration.removeEventListener('updatefound', onUpdateFound));

      if (registration.installing) {
        handleInstallingWorker(registration.installing);
      }

      if (typeof navigator === 'undefined' || navigator.onLine) {
        void checkForAppUpdate({ manual: false });
      }
    },
    onRegisterError: (err) => {
      if (state.phase === 'updating' || state.phase === 'checking') {
        clearBlockingTimers();
        manualCheckActive = false;
        setState({
          ...state,
          phase: 'idle',
          blocking: false,
          canSkip: false,
          errorMessage: err instanceof Error ? err.message : String(err),
        });
      }
    },
  });
}

export async function checkForAppUpdate(
  options: { manual?: boolean } = {},
): Promise<'checked' | 'offline' | 'unsupported'> {
  const manual = options.manual ?? false;
  if (!state.supported) return 'unsupported';

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    if (manual) {
      setState({
        ...state,
        phase: 'offline',
        blocking: false,
        canSkip: false,
      });
      scheduleStatusReset('offline');
    }
    return 'offline';
  }

  if (!manual && lastAutoCheckAt > 0 && config.now() - lastAutoCheckAt < config.minCheckIntervalMs) {
    return 'checked';
  }

  if (!manual && inFlightCheck) {
    return inFlightCheck;
  }

  if (!manual) {
    lastAutoCheckAt = config.now();
  } else {
    clearStatusResetTimer();
    manualCheckActive = true;
    skipped = false;
    setState({
      ...state,
      phase: 'checking',
      blocking: false,
      canSkip: false,
      errorMessage: undefined,
    });
  }

  const runCheck = (async (): Promise<'checked' | 'offline' | 'unsupported'> => {
    try {
      if (typeof fetch !== 'undefined') {
        const resp = await fetch(swUrl, {
          cache: 'no-store',
          headers: {
            cache: 'no-store',
            'cache-control': 'no-cache',
          },
        });
        if (resp?.ok && swRegistration) {
          await swRegistration.update();
        }
      } else if (swRegistration) {
        await swRegistration.update();
      }

      if (swRegistration?.installing) {
        handleInstallingWorker(swRegistration.installing);
      } else if (manual && state.phase === 'checking') {
        manualCheckActive = false;
        setState({
          ...state,
          phase: 'up-to-date',
          blocking: false,
          canSkip: false,
        });
        scheduleStatusReset('up-to-date');
      }
      return 'checked';
    } catch {
      if (manual && state.phase === 'checking') {
        manualCheckActive = false;
        const offline = typeof navigator !== 'undefined' && !navigator.onLine;
        const nextPhase: AppUpdatePhase = offline ? 'offline' : 'idle';
        setState({
          ...state,
          phase: nextPhase,
          blocking: false,
          canSkip: false,
        });
        if (nextPhase === 'offline') {
          scheduleStatusReset('offline');
        }
      }
      return typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'checked';
    } finally {
      inFlightCheck = null;
    }
  })();

  inFlightCheck = runCheck;
  return runCheck;
}

export function applyPendingUpdate(): void {
  if (!state.supported) return;
  triggerReload();
}

export function skipBlockingUpdate(): void {
  skipped = true;
  manualCheckActive = false;
  clearBlockingTimers();
  if (state.blocking) {
    setState({
      ...state,
      blocking: false,
      canSkip: false,
    });
  }
}

export function dismissUpdateBanner(): void {
  clearStatusResetTimer();
  if (
    !state.blocking &&
    (state.phase === 'ready' || state.phase === 'up-to-date' || state.phase === 'offline')
  ) {
    setState({
      ...state,
      phase: 'idle',
      blocking: false,
      canSkip: false,
    });
  }
}

export function resetPwaUpdaterForTests(): void {
  clearBlockingTimers();
  clearStatusResetTimer();
  if (pollTimer !== null) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
  while (cleanups.length > 0) {
    const fn = cleanups.pop();
    fn?.();
  }
  initialized = false;
  skipped = false;
  manualCheckActive = false;
  startedAt = 0;
  lastAutoCheckAt = 0;
  swUrl = '/sw.js';
  swRegistration = null;
  inFlightCheck = null;
  state = { ...INITIAL_STATE };
  emit();
}
