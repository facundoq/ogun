import { Capacitor, registerPlugin } from '@capacitor/core';

/**
 * Threshold above which native Capacitor iOS/Android builds route file operations
 * directly to the UniFFI Rust streaming plugin (`@ogun/capacitor-ogun-native`) to
 * avoid iOS WKWebView Jetsam RAM limits.
 */
export const MOBILE_NATIVE_THRESHOLD_BYTES = 200 * 1024 * 1024; // 200 MB

export interface NativeStreamingBridge {
  hashFilePath(opts: {
    path: string;
    algorithm: string;
  }): Promise<{ algorithm: string; hex: string; byteLength: number }>;
  encryptFilePath(opts: {
    inputPath: string;
    outputPath: string;
    passphrase: string;
    algorithm: string;
  }): Promise<{ outputPath: string; bytesWritten: number }>;
  decryptFilePath(opts: {
    inputPath: string;
    outputPath: string;
    passphrase: string;
  }): Promise<{ outputPath: string; bytesWritten: number }>;
  compressArchivePaths(opts: {
    inputPaths: string[];
    outputPath: string;
    format: string;
  }): Promise<{ outputPath: string; bytesWritten: number }>;
  extractArchivePath(opts: {
    archivePath: string;
    entryPath: string;
    outputPath: string;
  }): Promise<{ outputPath: string; bytesWritten: number }>;
}

const OgunNative = registerPlugin<NativeStreamingBridge>('OgunNative');

export function isNativeMobileRuntime(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('OgunNative');
  } catch {
    return false;
  }
}

export function shouldUseNativeStreaming(byteSize: number): boolean {
  return isNativeMobileRuntime() && byteSize > MOBILE_NATIVE_THRESHOLD_BYTES;
}

export function getNativeStreamingBridge(): NativeStreamingBridge | null {
  return isNativeMobileRuntime() ? OgunNative : null;
}
