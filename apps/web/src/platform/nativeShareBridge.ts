import { App } from '@capacitor/app';
import { Capacitor, type PluginListenerHandle } from '@capacitor/core';
import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import type { LoadedFile } from '../components/ui/FileDropzone';
import {
  dispatchIncomingShare,
  inferMimeFromFilename,
  readRawFilesToLoaded,
  setPendingHandoff,
  setSmartDropSnapshot,
} from './handoff';
import { OgunSystem } from './ogunSystem';
import { isSinglePdfPayload } from './smartDetect';

export interface NativeAndroidSharePayload {
  id?: number;
  text?: string;
  files?: {
    name: string;
    mimeType?: string;
    base64: string;
  }[];
}

interface LaunchParamsLike {
  files?: ReadonlyArray<{ getFile: () => Promise<File> }>;
}

interface LaunchQueueLike {
  setConsumer: (consumer: (params: LaunchParamsLike) => void | Promise<void>) => void;
}

declare global {
  interface Window {
    __OGUN_PENDING_ANDROID_SHARE__?: NativeAndroidSharePayload | null;
    launchQueue?: LaunchQueueLike;
  }
}

const MAX_TRACKED_SHARE_IDS = 200;
const handledShareIds = new Set<number>();

export function resetHandledNativeShareIds(): void {
  handledShareIds.clear();
}

function isNativeAndroid(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

function base64ToUint8Array(base64: string): Uint8Array {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

export function decodeNativeSharePayload(payload: NativeAndroidSharePayload): {
  text?: string;
  files?: LoadedFile[];
} | null {
  if (payload.files && payload.files.length > 0) {
    const files: LoadedFile[] = payload.files.map((item, idx) => {
      const bytes = base64ToUint8Array(item.base64);
      const name = item.name || `shared-file-${idx + 1}`;
      const type =
        item.mimeType &&
        item.mimeType !== 'application/octet-stream' &&
        !item.mimeType.includes('*')
          ? item.mimeType
          : inferMimeFromFilename(name);
      return {
        name,
        size: bytes.byteLength,
        type,
        bytes,
      };
    });
    return { files };
  }
  if (payload.text && payload.text.trim().length > 0) {
    return { text: payload.text.trim() };
  }
  return null;
}

/**
 * Listens for Android SEND / SEND_MULTIPLE / VIEW intents bridged from MainActivity.java
 * (via OgunSystem pull + push with ID deduplication) and PWA File Handling launchQueue events.
 * Single PDFs open directly in PDF Viewer; everything else routes into the Home Smart Drop Hub.
 */
export function NativeShareListener() {
  const navigate = useNavigate();
  const location = useLocation();
  const navigateRef = useRef(navigate);
  const pathnameRef = useRef(location.pathname);
  navigateRef.current = navigate;
  pathnameRef.current = location.pathname;

  useEffect(() => {
    let disposed = false;
    let shareAvailableHandle: PluginListenerHandle | null = null;
    let appStateHandle: PluginListenerHandle | null = null;

    const routeIncoming = (
      decoded: { text?: string; files?: LoadedFile[] },
      source: 'android-share' | 'share-target',
    ) => {
      if (isSinglePdfPayload(decoded.files)) {
        setSmartDropSnapshot({ text: '', files: decoded.files!, source });
        setPendingHandoff({
          targetToolId: 'pdf-viewer',
          files: decoded.files!,
          source,
        });
        if (pathnameRef.current !== '/pdf-viewer') {
          navigateRef.current('/pdf-viewer');
        }
        return;
      }

      dispatchIncomingShare({
        ...decoded,
        source,
      });
      if (pathnameRef.current !== '/') {
        navigateRef.current('/');
      }
    };

    const handlePayload = (raw: NativeAndroidSharePayload | null | undefined) => {
      if (!raw) return;
      if (typeof raw.id === 'number') {
        if (handledShareIds.has(raw.id)) return;
        if (handledShareIds.size >= MAX_TRACKED_SHARE_IDS) {
          const oldest = handledShareIds.values().next().value;
          if (oldest !== undefined) handledShareIds.delete(oldest);
        }
        handledShareIds.add(raw.id);
      }
      const decoded = decodeNativeSharePayload(raw);
      if (!decoded) return;
      routeIncoming(decoded, 'android-share');
    };

    const pullPendingShare = () => {
      if (!isNativeAndroid()) return;
      void OgunSystem.consumePendingShare()
        .then((res) => {
          if (!disposed && res?.payload) {
            handlePayload(res.payload);
          }
        })
        .catch(() => {
          // Ignore on shells without OgunSystem plugin
        });
    };

    if (window.__OGUN_PENDING_ANDROID_SHARE__) {
      const pending = window.__OGUN_PENDING_ANDROID_SHARE__;
      window.__OGUN_PENDING_ANDROID_SHARE__ = null;
      handlePayload(pending);
      if (isNativeAndroid() && typeof pending.id === 'number') {
        pullPendingShare();
      }
    }

    const onAndroidShare = (e: Event) => {
      const detail = (e as CustomEvent<NativeAndroidSharePayload>).detail;
      window.__OGUN_PENDING_ANDROID_SHARE__ = null;
      handlePayload(detail);
      if (isNativeAndroid() && typeof detail?.id === 'number') {
        pullPendingShare();
      }
    };

    window.addEventListener('ogun:android-share', onAndroidShare);

    if (isNativeAndroid()) {
      pullPendingShare();

      void OgunSystem.addListener('androidShareAvailable', () => {
        pullPendingShare();
      })
        .then((handle) => {
          if (disposed) {
            void handle.remove().catch(() => {});
          } else {
            shareAvailableHandle = handle;
          }
        })
        .catch(() => {});

      void App.addListener('appStateChange', ({ isActive }) => {
        if (isActive) {
          pullPendingShare();
        }
      })
        .then((handle) => {
          if (disposed) {
            void handle.remove().catch(() => {});
          } else {
            appStateHandle = handle;
          }
        })
        .catch(() => {});
    }

    if (typeof window.launchQueue?.setConsumer === 'function') {
      window.launchQueue.setConsumer((params) => {
        if (!params.files || params.files.length === 0) return;
        void Promise.all(params.files.map((handle) => handle.getFile()))
          .then((rawFiles) => readRawFilesToLoaded(rawFiles))
          .then((loaded) => {
            if (loaded.length > 0) {
              routeIncoming({ files: loaded }, 'share-target');
            }
          })
          .catch(() => {
            // Ignore unreadable launch handles gracefully
          });
      });
    }

    return () => {
      disposed = true;
      window.removeEventListener('ogun:android-share', onAndroidShare);
      if (shareAvailableHandle) {
        void shareAvailableHandle.remove().catch(() => {});
        shareAvailableHandle = null;
      }
      if (appStateHandle) {
        void appStateHandle.remove().catch(() => {});
        appStateHandle = null;
      }
    };
  }, []);

  return null;
}
