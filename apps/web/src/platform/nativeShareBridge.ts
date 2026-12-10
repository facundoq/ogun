import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import type { LoadedFile } from '../components/ui/FileDropzone';
import { dispatchIncomingShare, inferMimeFromFilename } from './handoff';

export interface NativeAndroidSharePayload {
  text?: string;
  files?: {
    name: string;
    mimeType?: string;
    base64: string;
  }[];
}

declare global {
  interface Window {
    __OGUN_PENDING_ANDROID_SHARE__?: NativeAndroidSharePayload | null;
  }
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
        item.mimeType && item.mimeType !== 'application/octet-stream'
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
 * and routes them into the Home Smart Drop Hub.
 */
export function NativeShareListener() {
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    const handlePayload = (raw: NativeAndroidSharePayload | null | undefined) => {
      if (!raw) return;
      const decoded = decodeNativeSharePayload(raw);
      if (!decoded) return;
      dispatchIncomingShare({
        ...decoded,
        source: 'android-share',
      });
      if (location.pathname !== '/') {
        navigate('/');
      }
    };

    if (window.__OGUN_PENDING_ANDROID_SHARE__) {
      const pending = window.__OGUN_PENDING_ANDROID_SHARE__;
      window.__OGUN_PENDING_ANDROID_SHARE__ = null;
      handlePayload(pending);
    }

    const onAndroidShare = (e: Event) => {
      const detail = (e as CustomEvent<NativeAndroidSharePayload>).detail;
      window.__OGUN_PENDING_ANDROID_SHARE__ = null;
      handlePayload(detail);
    };

    window.addEventListener('ogun:android-share', onAndroidShare);
    return () => window.removeEventListener('ogun:android-share', onAndroidShare);
  }, [navigate, location.pathname]);

  return null;
}
