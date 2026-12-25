import { Capacitor, registerPlugin } from '@capacitor/core';
import { Clipboard } from '@capacitor/clipboard';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { Share } from '@capacitor/share';
import { notifyFileSaved } from './saveFeedback';

interface OgunFileSaverPlugin {
  saveFile(options: {
    cacheUri: string;
    filename: string;
    mimeType: string;
  }): Promise<{
    saved: boolean;
    cancelled?: boolean;
    uri?: string;
    displayName?: string;
  }>;
}

const OgunFileSaver = registerPlugin<OgunFileSaverPlugin>('OgunFileSaver');

export function isNativePlatform(): boolean {
  return Capacitor.isNativePlatform();
}

export function isMobileNativePlatform(): boolean {
  const platform = Capacitor.getPlatform();
  return Capacitor.isNativePlatform() && (platform === 'android' || platform === 'ios');
}

export function isDesktopElectronPlatform(): boolean {
  if (Capacitor.getPlatform() === 'electron') return true;
  if (typeof window !== 'undefined' && Boolean((window as Window & { ogunDesktop?: unknown }).ogunDesktop)) {
    return true;
  }
  return typeof navigator !== 'undefined' && /\belectron\b/i.test(navigator.userAgent || '');
}

export function isWebPlatform(): boolean {
  return !isNativePlatform() && !isDesktopElectronPlatform();
}

export function isAndroidPlatform(): boolean {
  if (Capacitor.getPlatform() === 'android') return true;
  if (typeof navigator === 'undefined') return false;
  const uaDataPlatform = (navigator as Navigator & { userAgentData?: { platform?: string } })
    .userAgentData?.platform;
  if (typeof uaDataPlatform === 'string' && /android/i.test(uaDataPlatform)) {
    return true;
  }
  return /android/i.test(navigator.userAgent || '');
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = bytes / 1024;
  let idx = 0;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx++;
  }
  return `${value.toFixed(value >= 100 ? 0 : value >= 10 ? 1 : 2)} ${units[idx]}`;
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export async function hapticImpact(style: 'light' | 'medium' | 'heavy' = 'light'): Promise<void> {
  if (!isMobileNativePlatform()) return;
  try {
    const mapped =
      style === 'heavy'
        ? ImpactStyle.Heavy
        : style === 'medium'
          ? ImpactStyle.Medium
          : ImpactStyle.Light;
    await Haptics.impact({ style: mapped });
  } catch {
    // Haptics may be unsupported on simulators/devices without motor
  }
}

export async function copyText(text: string): Promise<boolean> {
  try {
    if (isMobileNativePlatform()) {
      await Clipboard.write({ string: text });
    } else if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
    } else {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    await hapticImpact('light');
    return true;
  } catch {
    return false;
  }
}

export async function saveFile(
  bytes: Uint8Array,
  filename: string,
  mimeType: string,
): Promise<void> {
  if (isMobileNativePlatform()) {
    const base64 = uint8ToBase64(bytes);

    if (Capacitor.getPlatform() === 'android') {
      const safeName = filename.replace(/[^a-zA-Z0-9._-]+/g, '_') || 'ogun-output';
      const tempPath = `__ogun_save_tmp/${Date.now()}_${safeName}`;
      try {
        const written = await Filesystem.writeFile({
          path: tempPath,
          data: base64,
          directory: Directory.Cache,
          recursive: true,
        });
        const res = await OgunFileSaver.saveFile({
          cacheUri: written.uri,
          filename,
          mimeType,
        });
        if (res.cancelled) {
          return;
        }
        if (res.saved) {
          await hapticImpact('medium');
          notifyFileSaved({ filename: res.displayName || filename });
          return;
        }
      } catch {
        // Fall through to Documents fallback if SAF picker is unavailable
      }
    }

    await Filesystem.writeFile({
      path: filename,
      data: base64,
      directory: Directory.Documents,
      recursive: true,
    });
    await hapticImpact('medium');
    notifyFileSaved({ filename, location: 'Documents' });
    return;
  }

  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], { type: mimeType });
  const url = URL.createObjectURL(blob);
  try {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

export async function shareFile(
  bytes: Uint8Array,
  filename: string,
  mimeType: string,
  title?: string,
): Promise<boolean> {
  if (isMobileNativePlatform()) {
    const base64 = uint8ToBase64(bytes);
    const written = await Filesystem.writeFile({
      path: filename,
      data: base64,
      directory: Directory.Cache,
      recursive: true,
    });
    await Share.share({
      title: title ?? filename,
      files: [written.uri],
    });
    await hapticImpact('light');
    return true;
  }

  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const file = new File([copy.buffer], filename, { type: mimeType });
  if (navigator.canShare?.({ files: [file] }) && navigator.share) {
    await navigator.share({
      title: title ?? filename,
      files: [file],
    });
    return true;
  }

  await saveFile(bytes, filename, mimeType);
  return false;
}

export * from './handoff';
export * from './saveFeedback';
export * from './smartDetect';
