import { FFmpeg } from '@ffmpeg/ffmpeg';
import { toBlobURL } from '@ffmpeg/util';
import type { BinaryResult, ToolExecutionOptions } from './types';

export type VideoOutputFormat = 'mp4' | 'webm' | 'mov' | 'mkv' | 'avi' | 'wmv' | 'gif';
export type AudioOutputFormat = 'mp3' | 'wav' | 'ogg' | 'flac' | 'm4a';
export type VideoCodec =
  | 'auto'
  | 'libx264'
  | 'libx265'
  | 'libvpx-vp9'
  | 'libvpx'
  | 'mpeg4'
  | 'copy';

export const COMPATIBLE_VIDEO_CODECS: Record<VideoOutputFormat, readonly VideoCodec[]> = {
  mp4: ['auto', 'libx264', 'libx265', 'mpeg4', 'copy'],
  mkv: ['auto', 'libx264', 'libx265', 'libvpx-vp9', 'libvpx', 'mpeg4', 'copy'],
  mov: ['auto', 'libx264', 'libx265', 'mpeg4', 'copy'],
  webm: ['auto', 'libvpx-vp9', 'libvpx', 'copy'],
  avi: ['auto', 'libx264', 'mpeg4', 'copy'],
  wmv: ['auto', 'mpeg4', 'copy'],
  gif: ['auto'],
};

export interface VideoConvertOptions {
  outputFormat: VideoOutputFormat;
  /** Video encoder (when omitted or 'auto', FFmpeg picks the container default) */
  videoCodec?: VideoCodec;
  /** Optional social preset or resize width */
  aspectPreset?: 'original' | '16:9' | '1:1' | '9:16';
  scaleWidth?: number;
  /** Custom output width in pixels (paired with customHeight or auto-scaled with -2) */
  customWidth?: number;
  /** Custom output height in pixels (paired with customWidth or auto-scaled with -2) */
  customHeight?: number;
  /** Downscale-only maximum output height in pixels (e.g. 1080, 720, 480, 360) */
  maxHeight?: number;
  /** Strip audio tracks completely (-an) */
  removeAudio?: boolean;
  startSeconds?: number;
  durationSeconds?: number;
  targetSizeMb?: number;
}

function toEvenDimension(px: number): number {
  const clamped = Math.max(16, Math.min(7680, Math.round(px)));
  return Math.max(16, Math.floor(clamped / 2) * 2);
}

export function buildVideoConvertArgs(
  inFile: string,
  outFile: string,
  options: VideoConvertOptions,
): string[] {
  const args: string[] = [];
  if (options.startSeconds && options.startSeconds > 0) {
    args.push('-ss', String(options.startSeconds));
  }
  args.push('-i', inFile);
  if (options.durationSeconds && options.durationSeconds > 0) {
    args.push('-t', String(options.durationSeconds));
  }

  const vfParts: string[] = [];
  if (options.aspectPreset && options.aspectPreset !== 'original') {
    const cropExpr =
      options.aspectPreset === '1:1'
        ? "crop='min(iw,ih)':'min(iw,ih)'"
        : options.aspectPreset === '9:16'
          ? "crop='min(iw,ih*9/16)':'min(ih,iw*16/9)'"
          : "crop='min(iw,ih*16/9)':'min(ih,iw*9/16)'";
    vfParts.push(cropExpr);
  }
  const customW =
    options.customWidth && options.customWidth > 0 ? toEvenDimension(options.customWidth) : 0;
  const customH =
    options.customHeight && options.customHeight > 0 ? toEvenDimension(options.customHeight) : 0;

  if (customW > 0 && customH > 0) {
    vfParts.push(`scale=${customW}:${customH}`);
  } else if (customW > 0) {
    vfParts.push(`scale=${customW}:-2`);
  } else if (customH > 0) {
    vfParts.push(`scale=-2:${customH}`);
  } else if (options.scaleWidth && options.scaleWidth > 0) {
    vfParts.push(`scale=${toEvenDimension(options.scaleWidth)}:-2`);
  } else if (options.maxHeight && options.maxHeight > 0) {
    vfParts.push(`scale=-2:'min(ih,${toEvenDimension(options.maxHeight)})'`);
  }

  if (vfParts.length > 0) {
    args.push('-vf', vfParts.join(','));
  }

  const codec = options.videoCodec ?? 'auto';
  const canApplyCodec =
    options.outputFormat !== 'gif' &&
    codec !== 'auto' &&
    !(codec === 'copy' && vfParts.length > 0);

  if (canApplyCodec) {
    args.push('-c:v', codec);
    if (codec === 'libx264' || codec === 'libx265') {
      args.push('-pix_fmt', 'yuv420p');
      if (codec === 'libx265' && (options.outputFormat === 'mp4' || options.outputFormat === 'mov')) {
        args.push('-tag:v', 'hvc1');
      }
    } else if (codec === 'libvpx-vp9' && !(options.targetSizeMb && options.targetSizeMb > 0)) {
      args.push('-crf', '32', '-b:v', '0');
    }
  }

  if (options.removeAudio && options.outputFormat !== 'gif') {
    args.push('-an');
  }
  if (
    options.targetSizeMb &&
    options.targetSizeMb > 0 &&
    options.outputFormat !== 'gif' &&
    codec !== 'copy'
  ) {
    const dur = Math.max(1, options.durationSeconds ?? 15);
    const audioReserve = options.removeAudio ? 0 : 96;
    const kbps = Math.max(128, Math.round((options.targetSizeMb * 8192) / dur - audioReserve));
    args.push('-b:v', `${kbps}k`);
  }
  args.push(outFile);
  return args;
}

export interface VideoAudioEngine {
  isMultiThreaded(): boolean;
  convertVideo(
    bytes: Uint8Array,
    inputName: string,
    options: VideoConvertOptions,
    exec?: ToolExecutionOptions,
  ): Promise<BinaryResult>;
  extractAudio(
    bytes: Uint8Array,
    inputName: string,
    format: AudioOutputFormat,
    exec?: ToolExecutionOptions,
  ): Promise<BinaryResult>;
}

const MIME_MAP: Record<string, string> = {
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  mkv: 'video/x-matroska',
  avi: 'video/x-msvideo',
  wmv: 'video/x-ms-wmv',
  gif: 'image/gif',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  flac: 'audio/flac',
  m4a: 'audio/mp4',
};

let ffmpegInstance: FFmpeg | null = null;
let ffmpegLoaded = false;

async function ensureFfmpeg(exec?: ToolExecutionOptions): Promise<FFmpeg> {
  if (ffmpegInstance && ffmpegLoaded) return ffmpegInstance;
  const ff = new FFmpeg();
  exec?.onProgress?.({ current: 10, total: 100, stage: 'Loading FFmpeg WASM core' });

  const mt = typeof crossOriginIsolated !== 'undefined' && crossOriginIsolated;
  const base = mt
    ? 'https://unpkg.com/@ffmpeg/core-mt@0.12.6/dist/esm'
    : 'https://unpkg.com/@ffmpeg/core@0.12.6/dist/esm';

  const coreURL = await toBlobURL(`${base}/ffmpeg-core.js`, 'text/javascript');
  const wasmURL = await toBlobURL(`${base}/ffmpeg-core.wasm`, 'application/wasm');
  const workerURL = mt
    ? await toBlobURL(`${base}/ffmpeg-core.worker.js`, 'text/javascript')
    : undefined;

  await ff.load({ coreURL, wasmURL, workerURL });
  ffmpegInstance = ff;
  ffmpegLoaded = true;
  return ff;
}

export const mediaEngine: VideoAudioEngine = {
  isMultiThreaded(): boolean {
    return typeof crossOriginIsolated !== 'undefined' && crossOriginIsolated;
  },

  async convertVideo(bytes, inputName, options, exec) {
    const ff = await ensureFfmpeg(exec);
    const inExt = inputName.split('.').pop()?.toLowerCase() || 'mp4';
    const inFile = `input.${inExt}`;
    const outFile = `output.${options.outputFormat}`;

    const onProg = ({ progress }: { progress: number }) => {
      exec?.onProgress?.({
        current: Math.round(progress * 100),
        total: 100,
        stage: `Transcoding to ${options.outputFormat.toUpperCase()}`,
      });
    };
    ff.on('progress', onProg);

    const onAbort = () => {
      ff.terminate();
      ffmpegInstance = null;
      ffmpegLoaded = false;
    };
    exec?.signal?.addEventListener('abort', onAbort, { once: true });

    try {
      await ff.writeFile(inFile, new Uint8Array(bytes));
      const args = buildVideoConvertArgs(inFile, outFile, options);

      await ff.exec(args);
      const data = (await ff.readFile(outFile)) as Uint8Array;
      const outBytes = new Uint8Array(data.byteLength);
      outBytes.set(data);
      return {
        bytes: outBytes,
        mimeType: MIME_MAP[options.outputFormat] ?? 'application/octet-stream',
        suggestedExt: options.outputFormat,
        stats: { inputBytes: bytes.byteLength, outputBytes: outBytes.byteLength },
      };
    } finally {
      ff.off('progress', onProg);
      exec?.signal?.removeEventListener('abort', onAbort);
    }
  },

  async extractAudio(bytes, inputName, format, exec) {
    const ff = await ensureFfmpeg(exec);
    const inExt = inputName.split('.').pop()?.toLowerCase() || 'mp4';
    const inFile = `audio_in.${inExt}`;
    const outFile = `audio_out.${format}`;

    const onProg = ({ progress }: { progress: number }) => {
      exec?.onProgress?.({
        current: Math.round(progress * 100),
        total: 100,
        stage: `Extracting ${format.toUpperCase()} audio`,
      });
    };
    ff.on('progress', onProg);

    try {
      await ff.writeFile(inFile, new Uint8Array(bytes));
      await ff.exec(['-i', inFile, '-vn', outFile]);
      const data = (await ff.readFile(outFile)) as Uint8Array;
      const outBytes = new Uint8Array(data.byteLength);
      outBytes.set(data);
      return {
        bytes: outBytes,
        mimeType: MIME_MAP[format] ?? 'audio/mpeg',
        suggestedExt: format,
        stats: { inputBytes: bytes.byteLength, outputBytes: outBytes.byteLength },
      };
    } finally {
      ff.off('progress', onProg);
    }
  },
};
