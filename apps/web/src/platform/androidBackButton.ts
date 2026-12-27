import { App, type BackButtonListenerEvent } from '@capacitor/app';
import { Capacitor, type PluginListenerHandle } from '@capacitor/core';
import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTheme } from '../components/ui/ThemeContext';

function isNativeAndroid(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export function isHomeRoute(pathname: string): boolean {
  return pathname === '/' || pathname === '';
}

function hasInAppHistory(): boolean {
  if (typeof window === 'undefined') return false;
  const state = window.history.state as { idx?: unknown } | null;
  return typeof state?.idx === 'number' && state.idx > 0;
}

/**
 * Coordinates Android hardware/gesture back navigation with Capacitor's `@capacitor/app` plugin:
 * - While fullscreen mode is active, intercepts back to exit fullscreen first.
 * - On the Home route (`/`), disables Capacitor's native interception so Android exits/backgrounds
 *   the app cleanly (including predictive back animations on Android 14–16), with `App.exitApp()`
 *   as a fallback if a `backButton` event still fires.
 * - On tool/sub-pages, enables interception and navigates back within React Router (or replaces
 *   to `/` when opened directly on a sub-route with no prior history).
 */
export function AndroidBackButtonHandler() {
  const navigate = useNavigate();
  const location = useLocation();
  const { fullscreen, setFullscreen } = useTheme();
  const pathnameRef = useRef(location.pathname);
  const navigateRef = useRef(navigate);
  const fullscreenRef = useRef(fullscreen);
  const setFullscreenRef = useRef(setFullscreen);
  pathnameRef.current = location.pathname;
  navigateRef.current = navigate;
  fullscreenRef.current = fullscreen;
  setFullscreenRef.current = setFullscreen;

  useEffect(() => {
    if (!isNativeAndroid()) return;
    const shouldIntercept = fullscreen || !isHomeRoute(location.pathname);
    void App.toggleBackButtonHandler({ enabled: shouldIntercept }).catch(() => {});
  }, [location.pathname, fullscreen]);

  useEffect(() => {
    if (!isNativeAndroid()) return;

    let disposed = false;
    let handle: PluginListenerHandle | null = null;

    void App.addListener('backButton', (event: BackButtonListenerEvent) => {
      if (fullscreenRef.current) {
        setFullscreenRef.current(false);
        return;
      }

      if (isHomeRoute(pathnameRef.current)) {
        void App.exitApp().catch(() => {});
        return;
      }

      if (hasInAppHistory() || event.canGoBack) {
        navigateRef.current(-1);
      } else {
        navigateRef.current('/', { replace: true });
      }
    })
      .then((registered) => {
        if (disposed) {
          void registered.remove().catch(() => {});
        } else {
          handle = registered;
        }
      })
      .catch(() => {});

    return () => {
      disposed = true;
      if (handle) {
        void handle.remove().catch(() => {});
        handle = null;
      }
    };
  }, []);

  return null;
}
