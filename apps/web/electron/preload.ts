import { contextBridge, ipcRenderer } from 'electron';

export interface DesktopCapabilities {
  platform: string;
  arch: string;
  nativeFfmpeg: boolean;
  ffmpegVersion?: string;
  nativeCli: boolean;
  cliVersion?: string;
}

export interface NativeFfmpegRequest {
  inputBytes: Uint8Array;
  inputName: string;
  outputName: string;
  /** FFmpeg arguments using exact tokens "__INPUT__" and "__OUTPUT__" for safe temp paths */
  args: string[];
}

contextBridge.exposeInMainWorld('ogunDesktop', {
  getCapabilities: (): Promise<DesktopCapabilities> =>
    ipcRenderer.invoke('ogun-desktop:capabilities'),
  runNativeFfmpeg: (req: NativeFfmpegRequest): Promise<{ bytes: Uint8Array }> =>
    ipcRenderer.invoke('ogun-desktop:run-ffmpeg', req),
});
