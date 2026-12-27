import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Link, MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BackButtonListenerEvent } from '@capacitor/app';

const mockState = vi.hoisted(() => ({
  isNative: true,
  platform: 'android',
  listener: null as ((event: BackButtonListenerEvent) => void) | null,
  removeSpy: vi.fn(async () => {}),
  addListenerSpy: vi.fn(),
  toggleSpy: vi.fn(async (_opts: { enabled: boolean }) => {}),
  exitSpy: vi.fn(async () => {}),
}));

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => mockState.isNative,
    getPlatform: () => mockState.platform,
  },
  registerPlugin: () => ({
    setFullscreen: vi.fn(async () => ({ fullscreen: false })),
    consumePendingShare: vi.fn(async () => ({ payload: null })),
    addListener: vi.fn(async () => ({ remove: vi.fn(async () => {}) })),
  }),
}));

vi.mock('@capacitor/app', () => ({
  App: {
    addListener: (...args: unknown[]) => mockState.addListenerSpy(...args),
    toggleBackButtonHandler: (opts: { enabled: boolean }) => mockState.toggleSpy(opts),
    exitApp: () => mockState.exitSpy(),
  },
}));

import capacitorConfig from '../../capacitor.config';
import { ThemeProvider, useTheme } from '../components/ui/ThemeContext';
import { AndroidBackButtonHandler, isHomeRoute } from '../platform/androidBackButton';

function TestApp({ initialEntries = ['/'] }: { initialEntries?: string[] }) {
  return (
    <ThemeProvider>
      <MemoryRouter initialEntries={initialEntries}>
        <AndroidBackButtonHandler />
        <Routes>
          <Route path="/" element={<HomeView />} />
          <Route path="/pdf-diff" element={<DiffView />} />
          <Route path="/pdf-viewer" element={<ViewerView />} />
        </Routes>
      </MemoryRouter>
    </ThemeProvider>
  );
}

function PathIndicator() {
  const location = useLocation();
  const { fullscreen, toggleFullscreen } = useTheme();
  return (
    <div>
      <div data-testid="path">{location.pathname}</div>
      <div data-testid="fullscreen">{String(fullscreen)}</div>
      <button type="button" onClick={toggleFullscreen}>
        Toggle Fullscreen
      </button>
    </div>
  );
}

function HomeView() {
  return (
    <div>
      <PathIndicator />
      <Link to="/pdf-diff">Go Diff</Link>
    </div>
  );
}

function DiffView() {
  return (
    <div>
      <PathIndicator />
      <Link to="/pdf-viewer">Go Viewer</Link>
      <Link to="/">Go Home</Link>
    </div>
  );
}

function ViewerView() {
  return (
    <div>
      <PathIndicator />
    </div>
  );
}

describe('AndroidBackButtonHandler', () => {
  beforeEach(() => {
    mockState.isNative = true;
    mockState.platform = 'android';
    mockState.listener = null;
    mockState.removeSpy.mockClear();
    mockState.toggleSpy.mockClear();
    mockState.exitSpy.mockClear();
    mockState.addListenerSpy.mockReset();
    mockState.addListenerSpy.mockImplementation(
      async (eventName: string, cb: (event: BackButtonListenerEvent) => void) => {
        if (eventName === 'backButton') {
          mockState.listener = cb;
        }
        return { remove: mockState.removeSpy };
      },
    );
    window.history.replaceState(null, '', '/');
  });

  afterEach(() => {
    cleanup();
    window.history.replaceState(null, '', '/');
  });

  it('defaults Capacitor App.disableBackButtonHandler to true for cold start and predictive back', () => {
    expect(capacitorConfig.plugins?.App?.disableBackButtonHandler).toBe(true);
    expect(isHomeRoute('/')).toBe(true);
    expect(isHomeRoute('')).toBe(true);
    expect(isHomeRoute('/pdf-viewer')).toBe(false);
  });

  it('does nothing on web or non-Android native platforms', () => {
    mockState.isNative = false;
    mockState.platform = 'web';
    const view = render(<TestApp />);
    expect(mockState.addListenerSpy).not.toHaveBeenCalled();
    expect(mockState.toggleSpy).not.toHaveBeenCalled();
    view.unmount();

    mockState.isNative = true;
    mockState.platform = 'ios';
    render(<TestApp />);
    expect(mockState.addListenerSpy).not.toHaveBeenCalled();
    expect(mockState.toggleSpy).not.toHaveBeenCalled();
  });

  it('disables native interception on Home and exits app if backButton still fires (even when canGoBack is true)', async () => {
    render(<TestApp initialEntries={['/']} />);

    await waitFor(() => {
      expect(mockState.addListenerSpy).toHaveBeenCalledWith('backButton', expect.any(Function));
      expect(mockState.toggleSpy).toHaveBeenCalledWith({ enabled: false });
    });

    act(() => {
      mockState.listener?.({ canGoBack: true });
    });
    expect(mockState.exitSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('path')).toHaveTextContent('/');
  });

  it('navigates back through tool routes before re-disabling interception on Home', async () => {
    render(<TestApp initialEntries={['/']} />);

    await waitFor(() => {
      expect(mockState.toggleSpy).toHaveBeenLastCalledWith({ enabled: false });
    });

    fireEvent.click(screen.getByText('Go Diff'));
    await waitFor(() => {
      expect(screen.getByTestId('path')).toHaveTextContent('/pdf-diff');
      expect(mockState.toggleSpy).toHaveBeenLastCalledWith({ enabled: true });
    });

    fireEvent.click(screen.getByText('Go Viewer'));
    await waitFor(() => {
      expect(screen.getByTestId('path')).toHaveTextContent('/pdf-viewer');
      expect(mockState.toggleSpy).toHaveBeenLastCalledWith({ enabled: true });
    });

    act(() => {
      mockState.listener?.({ canGoBack: true });
    });
    await waitFor(() => {
      expect(screen.getByTestId('path')).toHaveTextContent('/pdf-diff');
    });
    expect(mockState.exitSpy).not.toHaveBeenCalled();

    act(() => {
      mockState.listener?.({ canGoBack: true });
    });
    await waitFor(() => {
      expect(screen.getByTestId('path')).toHaveTextContent('/');
      expect(mockState.toggleSpy).toHaveBeenLastCalledWith({ enabled: false });
    });
    expect(mockState.exitSpy).not.toHaveBeenCalled();
  });

  it('exits instead of returning to prior tool after navigating back to Home via Link', async () => {
    render(<TestApp initialEntries={['/']} />);

    await waitFor(() => {
      expect(mockState.listener).not.toBeNull();
    });

    fireEvent.click(screen.getByText('Go Diff'));
    await waitFor(() => {
      expect(screen.getByTestId('path')).toHaveTextContent('/pdf-diff');
      expect(mockState.toggleSpy).toHaveBeenLastCalledWith({ enabled: true });
    });

    fireEvent.click(screen.getByText('Go Home'));
    await waitFor(() => {
      expect(screen.getByTestId('path')).toHaveTextContent('/');
      expect(mockState.toggleSpy).toHaveBeenLastCalledWith({ enabled: false });
    });

    act(() => {
      mockState.listener?.({ canGoBack: true });
    });
    expect(mockState.exitSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('path')).toHaveTextContent('/');
  });

  it('redirects to Home with replace when Back is pressed on a direct sub-route with no history', async () => {
    window.history.replaceState({ idx: 0 }, '', '/pdf-viewer');
    render(<TestApp initialEntries={['/pdf-viewer']} />);

    await waitFor(() => {
      expect(mockState.toggleSpy).toHaveBeenLastCalledWith({ enabled: true });
      expect(mockState.listener).not.toBeNull();
    });

    act(() => {
      mockState.listener?.({ canGoBack: false });
    });

    await waitFor(() => {
      expect(screen.getByTestId('path')).toHaveTextContent('/');
      expect(mockState.toggleSpy).toHaveBeenLastCalledWith({ enabled: false });
    });
    expect(mockState.exitSpy).not.toHaveBeenCalled();
  });

  it('removes the Capacitor listener cleanly on unmount', async () => {
    const view = render(<TestApp initialEntries={['/']} />);
    await waitFor(() => {
      expect(mockState.listener).not.toBeNull();
    });
    view.unmount();
    expect(mockState.removeSpy).toHaveBeenCalledTimes(1);
  });

  it('exits fullscreen before exiting the app or navigating back on Home', async () => {
    render(<TestApp initialEntries={['/']} />);

    await waitFor(() => {
      expect(mockState.listener).not.toBeNull();
      expect(mockState.toggleSpy).toHaveBeenLastCalledWith({ enabled: false });
    });

    fireEvent.click(screen.getByText('Toggle Fullscreen'));
    await waitFor(() => {
      expect(screen.getByTestId('fullscreen')).toHaveTextContent('true');
      expect(mockState.toggleSpy).toHaveBeenLastCalledWith({ enabled: true });
    });

    act(() => {
      mockState.listener?.({ canGoBack: true });
    });
    await waitFor(() => {
      expect(screen.getByTestId('fullscreen')).toHaveTextContent('false');
      expect(mockState.toggleSpy).toHaveBeenLastCalledWith({ enabled: false });
    });
    expect(mockState.exitSpy).not.toHaveBeenCalled();

    act(() => {
      mockState.listener?.({ canGoBack: true });
    });
    expect(mockState.exitSpy).toHaveBeenCalledTimes(1);
  });
});
