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
  jobId?: string;
  inputBytes: Uint8Array;
  inputName: string;
  outputName: string;
  /** FFmpeg arguments using exact tokens "__INPUT__" and "__OUTPUT__" for safe temp paths */
  args: string[];
}

export interface NativeFfmpegProgressEvent {
  jobId: string;
  durationSeconds?: number;
  timeSeconds?: number;
}

contextBridge.exposeInMainWorld('ogunDesktop', {
  getCapabilities: (): Promise<DesktopCapabilities> =>
    ipcRenderer.invoke('ogun-desktop:capabilities'),
  runNativeFfmpeg: (req: NativeFfmpegRequest): Promise<{ bytes: Uint8Array }> =>
    ipcRenderer.invoke('ogun-desktop:run-ffmpeg', req),
  onFfmpegProgress: (listener: (ev: NativeFfmpegProgressEvent) => void): (() => void) => {
    const handler = (_event: Electron.IpcRendererEvent, payload: NativeFfmpegProgressEvent) => {
      listener(payload);
    };
    ipcRenderer.on('ogun-desktop:ffmpeg-progress', handler);
    return () => {
      ipcRenderer.removeListener('ogun-desktop:ffmpeg-progress', handler);
    };
  },
});
