import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RegisterSWOptions } from 'virtual:pwa-register';
import { AppUpdateOverlay, GlobalAppBar, ThemeProvider } from '../components/ui';
import {
  MODEL_CACHE_NAME,
  pruneStaleWasmCaches,
  TOOL_PLUGIN_CACHE,
  TOOL_PLUGIN_GLUE_CACHE,
} from '../platform/modelCache';
import {
  checkForAppUpdate,
  getAppUpdateState,
  initPwaUpdater,
  resetPwaUpdaterForTests,
} from '../platform/pwaUpdate';

function createMockSwEnv(options?: { hasController?: boolean; online?: boolean }) {
  const regListeners = new Map<string, Set<EventListener>>();
  const workerListeners = new Map<string, Set<EventListener>>();

  const worker = {
    state: 'installing' as ServiceWorkerState,
    addEventListener: vi.fn((type: string, fn: EventListener) => {
      if (!workerListeners.has(type)) workerListeners.set(type, new Set());
      workerListeners.get(type)!.add(fn);
    }),
    removeEventListener: vi.fn((type: string, fn: EventListener) => {
      workerListeners.get(type)?.delete(fn);
    }),
  } as unknown as ServiceWorker;

  const registration = {
    installing: null as ServiceWorker | null,
    waiting: null as ServiceWorker | null,
    active: null as ServiceWorker | null,
    update: vi.fn(async () => {}),
    addEventListener: vi.fn((type: string, fn: EventListener) => {
      if (!regListeners.has(type)) regListeners.set(type, new Set());
      regListeners.get(type)!.add(fn);
    }),
    removeEventListener: vi.fn((type: string, fn: EventListener) => {
      regListeners.get(type)?.delete(fn);
    }),
  } as unknown as ServiceWorkerRegistration;

  let capturedCallbacks: RegisterSWOptions | undefined;
  const mockRegisterSW = vi.fn((opts?: RegisterSWOptions) => {
    capturedCallbacks = opts;
    opts?.onRegisteredSW?.('/sw.js', registration);
    return async () => {};
  });

  const controllerObj = options?.hasController === false ? null : ({} as ServiceWorker);
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: {
      controller: controllerObj,
      register: vi.fn(),
    },
  });
  Object.defineProperty(navigator, 'onLine', {
    configurable: true,
    value: options?.online ?? true,
  });

  return {
    registration,
    worker,
    mockRegisterSW,
    triggerUpdateFound: () => {
      (registration as { installing: ServiceWorker | null }).installing = worker;
      for (const fn of regListeners.get('updatefound') ?? []) {
        fn(new Event('updatefound'));
      }
    },
    triggerNeedReload: () => {
      capturedCallbacks?.onNeedReload?.();
    },
  };
}

describe('PWA Updater, Startup Overlay & Versioned WASM Cache', () => {
  const origServiceWorker = Object.getOwnPropertyDescriptor(navigator, 'serviceWorker');
  const origOnLine = Object.getOwnPropertyDescriptor(navigator, 'onLine');
  const origFetch = globalThis.fetch;
  const origCaches = Object.getOwnPropertyDescriptor(globalThis, 'caches');

  afterEach(() => {
    cleanup();
    resetPwaUpdaterForTests();
    vi.useRealTimers();
    sessionStorage.clear();
    if (origServiceWorker) {
      Object.defineProperty(navigator, 'serviceWorker', origServiceWorker);
    } else {
      delete (navigator as unknown as Record<string, unknown>).serviceWorker;
    }
    if (origOnLine) {
      Object.defineProperty(navigator, 'onLine', origOnLine);
    }
    if (origCaches) {
      Object.defineProperty(globalThis, 'caches', origCaches);
    } else {
      delete (globalThis as unknown as Record<string, unknown>).caches;
    }
    globalThis.fetch = origFetch;
    vi.restoreAllMocks();
  });

  it('prunes legacy and older versioned WASM caches while preserving current caches', async () => {
    const names = new Set([
      'ogun-wasm-packs',
      'ogun-wasm-glue',
      'ogun-wasm-packs-0.4.23-old',
      'ogun-wasm-glue-0.4.23-old',
      TOOL_PLUGIN_CACHE,
      TOOL_PLUGIN_GLUE_CACHE,
      MODEL_CACHE_NAME,
    ]);

    Object.defineProperty(globalThis, 'caches', {
      configurable: true,
      value: {
        keys: vi.fn(async () => Array.from(names)),
        delete: vi.fn(async (key: string) => names.delete(key)),
      },
    });

    const removed = await pruneStaleWasmCaches();
    expect(removed).toBe(4);
    expect(Array.from(names).sort()).toEqual(
      [TOOL_PLUGIN_CACHE, TOOL_PLUGIN_GLUE_CACHE, MODEL_CACHE_NAME].sort(),
    );
  });

  it('does not show updating overlay on first-ever visit (no controller)', async () => {
    const env = createMockSwEnv({ hasController: false });
    globalThis.fetch = vi.fn(async () => new Response('', { status: 200 })) as unknown as typeof fetch;

    render(
      <ThemeProvider>
        <AppUpdateOverlay />
      </ThemeProvider>,
    );

    const reload = vi.fn();
    await act(async () => {
      initPwaUpdater({
        isNative: () => false,
        registerSW: env.mockRegisterSW,
        reload,
      });
    });

    act(() => {
      env.triggerUpdateFound();
    });

    expect(getAppUpdateState().phase).toBe('idle');
    expect(getAppUpdateState().blocking).toBe(false);
    expect(screen.queryByRole('status')).toBeNull();
    expect(reload).not.toHaveBeenCalled();
  });

  it('shows blocking Updating animation during startup update and reloads on activation', async () => {
    vi.useFakeTimers();
    let nowMs = 1_000_000;
    const env = createMockSwEnv({ hasController: true });
    globalThis.fetch = vi.fn(async () => new Response('', { status: 200 })) as unknown as typeof fetch;
    const reload = vi.fn();

    render(
      <ThemeProvider>
        <AppUpdateOverlay />
      </ThemeProvider>,
    );

    await act(async () => {
      initPwaUpdater({
        startupWindowMs: 10_000,
        skipDelayMs: 4_000,
        blockingTimeoutMs: 15_000,
        isNative: () => false,
        registerSW: env.mockRegisterSW,
        reload,
        now: () => nowMs,
      });
    });

    act(() => {
      env.triggerUpdateFound();
    });

    const overlay = screen.getByRole('status', { name: /Updating Ogun Tools/i });
    expect(overlay).toHaveTextContent('Updating Ogun Tools…');
    expect(screen.queryByRole('button', { name: /Continue without waiting/i })).toBeNull();

    // After skipDelayMs, skip button appears
    act(() => {
      vi.advanceTimersByTime(4_100);
    });
    expect(
      screen.getByRole('button', { name: /Continue without waiting/i }),
    ).toBeInTheDocument();

    // When new SW activates, transitions to Restarting and reloads once
    nowMs += 5_000;
    act(() => {
      env.triggerNeedReload();
    });

    expect(reload).toHaveBeenCalledTimes(1);
    expect(getAppUpdateState().phase).toBe('applying');
    expect(screen.getByRole('status', { name: /Restarting Ogun Tools/i })).toHaveTextContent(
      'Restarting Ogun Tools…',
    );
  });

  it('prevents reload loops via sessionStorage cooldown and falls back to Reload pill', async () => {
    const nowMs = 5_000_000;
    sessionStorage.setItem('ogun-sw-last-reload', String(nowMs - 3_000));
    const env = createMockSwEnv({ hasController: true });
    globalThis.fetch = vi.fn(async () => new Response('', { status: 200 })) as unknown as typeof fetch;
    const reload = vi.fn();

    render(
      <ThemeProvider>
        <AppUpdateOverlay />
      </ThemeProvider>,
    );

    await act(async () => {
      initPwaUpdater({
        reloadCooldownMs: 20_000,
        isNative: () => false,
        registerSW: env.mockRegisterSW,
        reload,
        now: () => nowMs,
      });
    });

    act(() => {
      env.triggerUpdateFound();
      env.triggerNeedReload();
    });

    expect(reload).not.toHaveBeenCalled();
    expect(getAppUpdateState().phase).toBe('ready');
    const pill = screen.getByRole('status');
    expect(pill).toHaveTextContent('New version ready');
    expect(within(pill).getByRole('button', { name: 'Reload' })).toBeInTheDocument();
  });

  it('shows non-blocking pill mid-session and lets user trigger Reload manually', async () => {
    vi.useFakeTimers();
    let nowMs = 2_000_000;
    const env = createMockSwEnv({ hasController: true });
    globalThis.fetch = vi.fn(async () => new Response('', { status: 200 })) as unknown as typeof fetch;
    const reload = vi.fn();

    render(
      <ThemeProvider>
        <AppUpdateOverlay />
      </ThemeProvider>,
    );

    await act(async () => {
      initPwaUpdater({
        startupWindowMs: 10_000,
        isNative: () => false,
        registerSW: env.mockRegisterSW,
        reload,
        now: () => nowMs,
      });
    });

    // Advance past startup window
    nowMs += 30_000;
    act(() => {
      env.triggerUpdateFound();
    });

    expect(getAppUpdateState().phase).toBe('updating');
    expect(getAppUpdateState().blocking).toBe(false);
    expect(screen.getByRole('status')).toHaveTextContent('Updating Ogun Tools…');
    expect(screen.queryByRole('button', { name: /Continue without waiting/i })).toBeNull();

    act(() => {
      env.triggerNeedReload();
    });

    expect(reload).not.toHaveBeenCalled();
    expect(getAppUpdateState().phase).toBe('ready');
    fireEvent.click(screen.getByRole('button', { name: 'Reload' }));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('allows skipping the blocking startup overlay without auto-reloading', async () => {
    vi.useFakeTimers();
    const env = createMockSwEnv({ hasController: true });
    globalThis.fetch = vi.fn(async () => new Response('', { status: 200 })) as unknown as typeof fetch;
    const reload = vi.fn();

    render(
      <ThemeProvider>
        <AppUpdateOverlay />
      </ThemeProvider>,
    );

    await act(async () => {
      initPwaUpdater({
        skipDelayMs: 4_000,
        isNative: () => false,
        registerSW: env.mockRegisterSW,
        reload,
      });
    });

    act(() => {
      env.triggerUpdateFound();
      vi.advanceTimersByTime(4_100);
    });

    fireEvent.click(screen.getByRole('button', { name: /Continue without waiting/i }));
    expect(getAppUpdateState().blocking).toBe(false);

    act(() => {
      env.triggerNeedReload();
    });

    expect(reload).not.toHaveBeenCalled();
    expect(getAppUpdateState().phase).toBe('ready');
  });

  it('supports manual update checks in Config panel and handles up-to-date / offline states', async () => {
    vi.useFakeTimers();
    const env = createMockSwEnv({ hasController: true, online: true });
    globalThis.fetch = vi.fn(async () => new Response('', { status: 200 })) as unknown as typeof fetch;

    await act(async () => {
      initPwaUpdater({
        isNative: () => false,
        registerSW: env.mockRegisterSW,
      });
    });

    render(
      <ThemeProvider>
        <MemoryRouter initialEntries={['/']}>
          <GlobalAppBar />
        </MemoryRouter>
      </ThemeProvider>,
    );

    fireEvent.click(
      within(screen.getByRole('banner')).getByRole('button', { name: /Configuration/i }),
    );
    const configPanel = screen.getByRole('region', { name: 'Configuration' });
    const checkBtn = within(configPanel).getByRole('button', { name: /Check for updates/i });

    await act(async () => {
      fireEvent.click(checkBtn);
    });

    expect(getAppUpdateState().phase).toBe('up-to-date');
    expect(checkBtn).toHaveTextContent('Up to date');

    act(() => {
      vi.advanceTimersByTime(3_100);
    });
    expect(getAppUpdateState().phase).toBe('idle');

    // Offline manual check
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
    const status = await checkForAppUpdate({ manual: true });
    expect(status).toBe('offline');
    expect(getAppUpdateState().phase).toBe('offline');
  });
});
