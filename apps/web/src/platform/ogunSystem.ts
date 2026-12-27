import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import type { NativeAndroidSharePayload } from './nativeShareBridge';

export interface OgunSystemPlugin {
  consumePendingShare(): Promise<{ payload: NativeAndroidSharePayload | null }>;
  setFullscreen(options: { enabled: boolean }): Promise<{ fullscreen: boolean }>;
  addListener(
    eventName: 'androidShareAvailable',
    listenerFunc: () => void,
  ): Promise<PluginListenerHandle>;
}

export const OgunSystem = registerPlugin<OgunSystemPlugin>('OgunSystem');

function isMobileNative(): boolean {
  const platform = Capacitor.getPlatform();
  return Capacitor.isNativePlatform() && (platform === 'android' || platform === 'ios');
}

export async function applyFullscreenMode(enabled: boolean): Promise<void> {
  if (typeof document !== 'undefined') {
    if (enabled) {
      document.documentElement.dataset.fullscreen = 'true';
    } else {
      delete document.documentElement.dataset.fullscreen;
    }
  }

  if (isMobileNative()) {
    try {
      await OgunSystem.setFullscreen({ enabled });
    } catch {
      // Ignore on unsupported native shells
    }
    return;
  }

  if (typeof document === 'undefined') return;

  if (enabled) {
    if (
      !document.fullscreenElement &&
      typeof document.documentElement.requestFullscreen === 'function'
    ) {
      try {
        await document.documentElement.requestFullscreen();
      } catch {
        // CSS/in-app fullscreen stays active if browser rejects requestFullscreen
      }
    }
  } else if (document.fullscreenElement && typeof document.exitFullscreen === 'function') {
    try {
      await document.exitFullscreen();
    } catch {
      // Ignore exitFullscreen rejections
    }
  }
}
