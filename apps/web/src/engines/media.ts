import { FFmpeg } from '@ffmpeg/ffmpeg';
import { toBlobURL } from '@ffmpeg/util';
import type { BinaryResult, ToolExecutionOptions } from './types';

export type VideoOutputFormat = 'mp4' | 'webm' | 'mov' | 'mkv' | 'avi' | 'wmv' | 'gif';
export type AudioOutputFormat = 'mp3' | 'wav' | 'ogg' | 'flac' | 'm4a';
export type VideoCodec =
  | 'auto'
  | 'libx264'
  | 'libx265'
  | 'libvpx'
  | 'libvpx-vp9'
  | 'libsvtav1'
  | 'mpeg4'
  | 'copy';

export interface OgunDesktopCapabilities {
  platform: string;
  arch: string;
  nativeFfmpeg: boolean;
  ffmpegVersion?: string;
  nativeCli: boolean;
  cliVersion?: string;
}

export interface OgunDesktopBridge {
  getCapabilities: () => Promise<OgunDesktopCapabilities>;
  runNativeFfmpeg: (req: {
    inputBytes: Uint8Array;
    inputName: string;
    outputName: string;
    args: string[];
  }) => Promise<{ bytes: Uint8Array }>;
}

declare global {
  interface Window {
    ogunDesktop?: OgunDesktopBridge;
  }
}

export const COMPATIBLE_VIDEO_CODECS: Record<VideoOutputFormat, readonly VideoCodec[]> = {
  mp4: ['auto', 'libx264', 'mpeg4', 'copy'],
  mkv: ['auto', 'libx264', 'libvpx', 'mpeg4', 'copy'],
  mov: ['auto', 'libx264', 'mpeg4', 'copy'],
  webm: ['auto', 'libvpx', 'copy'],
  avi: ['auto', 'libx264', 'mpeg4', 'copy'],
  wmv: ['auto', 'mpeg4', 'copy'],
  gif: ['auto'],
};

export const NATIVE_COMPATIBLE_VIDEO_CODECS: Record<VideoOutputFormat, readonly VideoCodec[]> = {
  mp4: ['auto', 'libx264', 'libx265', 'libsvtav1', 'mpeg4', 'copy'],
  mkv: ['auto', 'libx264', 'libx265', 'libvpx-vp9', 'libsvtav1', 'libvpx', 'mpeg4', 'copy'],
  mov: ['auto', 'libx264', 'libx265', 'mpeg4', 'copy'],
  webm: ['auto', 'libvpx-vp9', 'libsvtav1', 'libvpx', 'copy'],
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

  const requestedCodec = options.videoCodec ?? 'auto';
  // Stream copy is incompatible with video filters (-vf); fall back to auto re-encode.
  const normalizedCodec: VideoCodec =
    requestedCodec === 'copy' && vfParts.length > 0 ? 'auto' : requestedCodec;

  // Resolve explicit defaults for browser WASM reliability:
  // - WebM defaults to VP8 (libvpx) because libvpx-vp9 traps memory in single-threaded WASM.
  // - MP4/MOV/MKV default to libx264 with -preset veryfast and yuv420p for fast, playable output.
  let resolvedCodec: VideoCodec = normalizedCodec;
  if (options.outputFormat !== 'gif' && normalizedCodec === 'auto') {
    if (options.outputFormat === 'webm') {
      resolvedCodec = 'libvpx';
    } else if (
      options.outputFormat === 'mp4' ||
      options.outputFormat === 'mov' ||
      options.outputFormat === 'mkv'
    ) {
      resolvedCodec = 'libx264';
    }
  }

  const hasTargetSize = Boolean(options.targetSizeMb && options.targetSizeMb > 0);
  if (options.outputFormat !== 'gif' && resolvedCodec !== 'auto') {
    args.push('-c:v', resolvedCodec);
    if (resolvedCodec === 'libx264') {
      args.push('-preset', 'veryfast', '-pix_fmt', 'yuv420p');
    } else if (resolvedCodec === 'libx265') {
      args.push('-preset', 'fast', '-pix_fmt', 'yuv420p', '-tag:v', 'hvc1');
    } else if (resolvedCodec === 'libsvtav1') {
      args.push('-preset', '8', '-pix_fmt', 'yuv420p');
    } else if (resolvedCodec === 'libvpx-vp9' && !hasTargetSize) {
      args.push('-b:v', '0', '-crf', '32');
    } else if (resolvedCodec === 'libvpx' && !hasTargetSize) {
      args.push('-b:v', '1M');
    } else if (resolvedCodec === 'mpeg4' && !hasTargetSize) {
      args.push('-q:v', '5');
    }
  }

  if (options.removeAudio && options.outputFormat !== 'gif') {
    args.push('-an');
  } else if (options.outputFormat === 'webm' && resolvedCodec !== 'copy') {
    args.push('-c:a', 'libvorbis');
  }

  if (
    hasTargetSize &&
    options.outputFormat !== 'gif' &&
    resolvedCodec !== 'copy'
  ) {
    const dur = Math.max(1, options.durationSeconds ?? 15);
    const audioReserve = options.removeAudio ? 0 : 96;
    const kbps = Math.max(128, Math.round((options.targetSizeMb! * 8192) / dur - audioReserve));
    args.push('-b:v', `${kbps}k`);
  }

  if (options.outputFormat === 'mp4' || options.outputFormat === 'mov') {
    args.push('-movflags', '+faststart');
  }

  args.push(outFile);
  return args;
}

export interface VideoAudioEngine {
  isMultiThreaded(): boolean;
  isBundledOffline(): boolean;
  getDesktopCapabilities(): Promise<OgunDesktopCapabilities | null>;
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

const MODEL_CACHE_NAME = 'ogun-ai-models';
const FFMPEG_CORE_VERSION = '0.12.6';
const HAS_BUNDLED_FFMPEG =
  typeof __OGUN_BUNDLED_OFFLINE_ASSETS__ !== 'undefined' && __OGUN_BUNDLED_OFFLINE_ASSETS__;

let ffmpegInstance: FFmpeg | null = null;
let ffmpegLoaded = false;
let ffmpegLoadPromise: Promise<FFmpeg> | null = null;
let runCounter = 0;

function resetFfmpeg(): void {
  if (ffmpegInstance) {
    try {
      ffmpegInstance.terminate();
    } catch {
      // Ignore termination errors on already-crashed workers
    }
  }
  ffmpegInstance = null;
  ffmpegLoaded = false;
  ffmpegLoadPromise = null;
}

function isWasmCrashError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /RuntimeError|memory access out of bounds|table index|unreachable|Aborted|out of memory|not loaded/i.test(
    msg,
  );
}

function sanitizeExt(inputName: string): string {
  const raw = inputName.split('.').pop()?.toLowerCase() ?? 'mp4';
  const cleaned = raw.replace(/[^a-z0-9]/g, '');
  return cleaned || 'mp4';
}

function containsAsciiMarker(haystack: Uint8Array, marker: string, maxScan = 65536): boolean {
  const limit = Math.min(haystack.byteLength, maxScan);
  const len = marker.length;
  if (limit < len) return false;
  outer: for (let i = 0; i <= limit - len; i++) {
    for (let j = 0; j < len; j++) {
      if (haystack[i + j] !== marker.charCodeAt(j)) continue outer;
    }
    return true;
  }
  return false;
}

/**
 * Detects AV1 video streams in WebM/MKV (`V_AV1`) or MP4/MOV (`av01`) containers.
 * Single-threaded `@ffmpeg/core` WASM lacks a software AV1 decoder (`libdav1d`),
 * so AV1 inputs should be transcoded via browser WebCodecs (`mediabunny`).
 */
export function isLikelyAv1Bytes(bytes: Uint8Array): boolean {
  return containsAsciiMarker(bytes, 'V_AV1') || containsAsciiMarker(bytes, 'av01');
}

function isFfmpegDecodeFailure(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /Error while decoding stream|Invalid data found when processing input|hardware accelerated AV1|Decoder .* not found|Unsupported codec/i.test(
    msg,
  );
}

function canUseWebCodecsForFormat(format: VideoOutputFormat): boolean {
  return (
    typeof VideoDecoder !== 'undefined' &&
    typeof VideoEncoder !== 'undefined' &&
    (format === 'mp4' || format === 'webm' || format === 'mov' || format === 'mkv')
  );
}

async function transcodeWithWebCodecs(
  bytes: Uint8Array,
  options: VideoConvertOptions,
  exec?: ToolExecutionOptions,
): Promise<BinaryResult> {
  exec?.onProgress?.({
    current: 8,
    total: 100,
    stage: `Preparing WebCodecs hardware transcode to ${options.outputFormat.toUpperCase()}`,
  });

  const {
    ALL_FORMATS,
    BufferSource,
    BufferTarget,
    Conversion,
    Input,
    MkvOutputFormat,
    MovOutputFormat,
    Mp4OutputFormat,
    Output,
    WebMOutputFormat,
  } = await import('mediabunny');

  const inputCopy = new Uint8Array(bytes.byteLength);
  inputCopy.set(bytes);
  const input = new Input({
    source: new BufferSource(inputCopy),
    formats: ALL_FORMATS,
  });

  try {
    const target = new BufferTarget();
    const format =
      options.outputFormat === 'webm'
        ? new WebMOutputFormat()
        : options.outputFormat === 'mov'
          ? new MovOutputFormat({ fastStart: 'in-memory' })
          : options.outputFormat === 'mkv'
            ? new MkvOutputFormat()
            : new Mp4OutputFormat({ fastStart: 'in-memory' });

    const output = new Output({ format, target });

    // Compute target dimensions & crop/fit strategy matching FFmpeg behavior
    let width: number | undefined;
    let height: number | undefined;
    let fit: 'cover' | 'contain' | 'fill' | undefined;

    if (options.aspectPreset === '9:16') {
      width = toEvenDimension(options.scaleWidth ?? 1080);
      height = toEvenDimension((width * 16) / 9);
      fit = 'cover';
    } else if (options.aspectPreset === '1:1') {
      width = toEvenDimension(options.scaleWidth ?? 1080);
      height = width;
      fit = 'cover';
    } else if (options.aspectPreset === '16:9') {
      width = toEvenDimension(options.scaleWidth ?? 1280);
      height = toEvenDimension((width * 9) / 16);
      fit = 'cover';
    } else if (options.customWidth || options.customHeight) {
      if (options.customWidth && options.customHeight) {
        width = toEvenDimension(options.customWidth);
        height = toEvenDimension(options.customHeight);
        fit = 'fill';
      } else if (options.customWidth) {
        width = toEvenDimension(options.customWidth);
      } else if (options.customHeight) {
        height = toEvenDimension(options.customHeight);
      }
    } else if (options.maxHeight && options.maxHeight > 0) {
      const primaryVideo = await input.getPrimaryVideoTrack();
      if (primaryVideo && primaryVideo.displayHeight > options.maxHeight) {
        height = toEvenDimension(options.maxHeight);
      }
    } else if (options.scaleWidth && options.scaleWidth > 0) {
      width = toEvenDimension(options.scaleWidth);
    }

    const codecMap: Partial<Record<VideoCodec, 'avc' | 'hevc' | 'vp8' | 'vp9' | 'av1'>> = {
      libx264: 'avc',
      libx265: 'hevc',
      libvpx: 'vp8',
      'libvpx-vp9': 'vp9',
      libsvtav1: 'av1',
    };
    const requestedCodec = options.videoCodec ? codecMap[options.videoCodec] : undefined;

    let bitrate: number | undefined;
    if (options.targetSizeMb && options.targetSizeMb > 0) {
      const dur = Math.max(
        1,
        options.durationSeconds ?? (await input.computeDuration().catch(() => 15)) ?? 15,
      );
      const audioBps = options.removeAudio ? 0 : 96_000;
      bitrate = Math.max(
        128_000,
        Math.round((options.targetSizeMb * 8 * 1024 * 1024) / dur - audioBps),
      );
    }

    const start =
      options.startSeconds !== undefined && options.startSeconds > 0
        ? options.startSeconds
        : undefined;
    const end =
      options.durationSeconds !== undefined && options.durationSeconds > 0
        ? (start ?? 0) + options.durationSeconds
        : undefined;
    const trim = start !== undefined || end !== undefined ? { start, end } : undefined;

    const conversion = await Conversion.init({
      input,
      output,
      tracks: 'primary',
      showWarnings: false,
      trim,
      video: {
        width,
        height,
        fit,
        codec: requestedCodec,
        bitrate,
        forceTranscode: Boolean(width || height || fit || requestedCodec || bitrate),
      },
      audio: options.removeAudio ? { discard: true } : undefined,
    });

    if (!conversion.isValid) {
      const reasons = conversion.discardedTracks
        .map((d) => `${d.track.type}: ${d.reason}`)
        .join(', ');
      throw new Error(
        `WebCodecs could not transcode this video to ${options.outputFormat.toUpperCase()}${reasons ? ` (${reasons})` : ''}.`,
      );
    }

    conversion.onProgress = (progress) => {
      const pct = Number.isFinite(progress)
        ? Math.max(10, Math.min(99, Math.round(10 + progress * 89)))
        : 10;
      exec?.onProgress?.({
        current: pct,
        total: 100,
        stage: `Transcoding with WebCodecs to ${options.outputFormat.toUpperCase()}`,
      });
    };

    const onAbort = () => {
      void conversion.cancel();
    };
    exec?.signal?.addEventListener('abort', onAbort, { once: true });

    try {
      await conversion.execute();
    } finally {
      exec?.signal?.removeEventListener('abort', onAbort);
    }

    if (!target.buffer) {
      throw new Error('WebCodecs conversion produced an empty output buffer.');
    }

    const outBytes = new Uint8Array(target.buffer);
    return {
      bytes: outBytes,
      mimeType: MIME_MAP[options.outputFormat] ?? 'application/octet-stream',
      suggestedExt: options.outputFormat,
      stats: {
        inputBytes: bytes.byteLength,
        outputBytes: outBytes.byteLength,
        engine: 'webcodecs',
      },
    };
  } finally {
    input.dispose();
  }
}

function summarizeFfmpegError(
  logs: string[],
  exitCode: number,
  options?: { outputFormat: string; videoCodec?: VideoCodec },
): string {
  const errorLines = logs.filter((line) =>
    /error|invalid|could not|not supported|failed|unable|no such|incompatible|unknown encoder/i.test(
      line,
    ),
  );
  const detail = (errorLines.length > 0 ? errorLines.slice(-3) : logs.slice(-4)).join(' | ').trim();
  const copyHint =
    options?.videoCodec === 'copy'
      ? ` Stream copy requires the source video codec to be supported by ${options.outputFormat.toUpperCase()}; try selecting Auto or another codec to re-encode.`
      : '';
  return `FFmpeg exited with code ${exitCode}.${detail ? ` ${detail}` : ''}${copyHint}`;
}

async function resolveCoreBlobURL(urls: string[], mimeType: string): Promise<string> {
  if (typeof caches !== 'undefined') {
    try {
      const cache = await caches.open(MODEL_CACHE_NAME);
      for (const url of urls) {
        const cached = await cache.match(url);
        if (cached && cached.ok) {
          const buf = await cached.arrayBuffer();
          return URL.createObjectURL(new Blob([buf], { type: mimeType }));
        }
      }
    } catch {
      // Ignore Cache Storage failures and fall through to fetch
    }
  }

  let lastErr: unknown;
  for (const url of urls) {
    try {
      const isLocal = typeof window !== 'undefined' && url.startsWith(window.location.origin);
      if (isLocal) {
        const res = await fetch(url);
        if (!res.ok) {
          throw new Error(`HTTP ${res.status} fetching bundled asset ${url}`);
        }
        const buf = await res.arrayBuffer();
        return URL.createObjectURL(new Blob([buf], { type: mimeType }));
      }
      return await toBlobURL(url, mimeType);
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr instanceof Error
    ? lastErr
    : new Error(`Failed to fetch FFmpeg asset: ${String(lastErr ?? urls[0])}`);
}

async function ensureFfmpeg(exec?: ToolExecutionOptions): Promise<FFmpeg> {
  if (ffmpegInstance && ffmpegLoaded) return ffmpegInstance;
  if (ffmpegLoadPromise) return ffmpegLoadPromise;

  ffmpegLoadPromise = (async () => {
    const ff = new FFmpeg();
    exec?.onProgress?.({ current: 10, total: 100, stage: 'Loading FFmpeg WASM core' });

    const useBundled = HAS_BUNDLED_FFMPEG;
    const mt = !useBundled && typeof crossOriginIsolated !== 'undefined' && crossOriginIsolated;
    const pkgName = mt ? `@ffmpeg/core-mt@${FFMPEG_CORE_VERSION}` : `@ffmpeg/core@${FFMPEG_CORE_VERSION}`;
    const bases: string[] = [];
    if (useBundled && typeof document !== 'undefined') {
      const localBase = new URL(`${import.meta.env.BASE_URL}ffmpeg`, document.baseURI).href.replace(
        /\/$/,
        '',
      );
      bases.push(localBase);
    }
    bases.push(
      `https://unpkg.com/${pkgName}/dist/esm`,
      `https://cdn.jsdelivr.net/npm/${pkgName}/dist/esm`,
    );

    const coreURL = await resolveCoreBlobURL(
      bases.map((b) => `${b}/ffmpeg-core.js`),
      'text/javascript',
    );
    const wasmURL = await resolveCoreBlobURL(
      bases.map((b) => `${b}/ffmpeg-core.wasm`),
      'application/wasm',
    );
    const workerURL = mt
      ? await resolveCoreBlobURL(
          bases.map((b) => `${b}/ffmpeg-core.worker.js`),
          'text/javascript',
        )
      : undefined;

    await ff.load({ coreURL, wasmURL, workerURL });
    ffmpegInstance = ff;
    ffmpegLoaded = true;
    return ff;
  })().catch((err) => {
    resetFfmpeg();
    throw err;
  });

  return ffmpegLoadPromise;
}

let cachedDesktopCaps: OgunDesktopCapabilities | null | undefined = undefined;

export function resetDesktopCapabilitiesCache(): void {
  cachedDesktopCaps = undefined;
}

async function resolveDesktopCapabilities(): Promise<OgunDesktopCapabilities | null> {
  if (typeof window === 'undefined' || !window.ogunDesktop) {
    return null;
  }
  if (cachedDesktopCaps !== undefined) return cachedDesktopCaps;
  try {
    cachedDesktopCaps = await window.ogunDesktop.getCapabilities();
  } catch {
    cachedDesktopCaps = null;
  }
  return cachedDesktopCaps;
}

export const mediaEngine: VideoAudioEngine = {
  isMultiThreaded(): boolean {
    return !HAS_BUNDLED_FFMPEG && typeof crossOriginIsolated !== 'undefined' && crossOriginIsolated;
  },

  isBundledOffline(): boolean {
    return HAS_BUNDLED_FFMPEG;
  },

  getDesktopCapabilities(): Promise<OgunDesktopCapabilities | null> {
    return resolveDesktopCapabilities();
  },

  async convertVideo(bytes, inputName, options, exec) {
    const desktopCaps = await resolveDesktopCapabilities();
    if (desktopCaps?.nativeFfmpeg && window.ogunDesktop) {
      exec?.onProgress?.({
        current: 20,
        total: 100,
        stage: `Transcoding natively with desktop FFmpeg to ${options.outputFormat.toUpperCase()}`,
      });
      const inExt = sanitizeExt(inputName);
      const args = buildVideoConvertArgs('__INPUT__', '__OUTPUT__', options);
      const res = await window.ogunDesktop.runNativeFfmpeg({
        inputBytes: new Uint8Array(bytes),
        inputName: `input.${inExt}`,
        outputName: `output.${options.outputFormat}`,
        args,
      });
      const outBytes = new Uint8Array(res.bytes.byteLength);
      outBytes.set(res.bytes);
      return {
        bytes: outBytes,
        mimeType: MIME_MAP[options.outputFormat] ?? 'application/octet-stream',
        suggestedExt: options.outputFormat,
        stats: {
          inputBytes: bytes.byteLength,
          outputBytes: outBytes.byteLength,
          engine: 'native-ffmpeg',
        },
      };
    }

    // Proactively use browser WebCodecs (mediabunny) for AV1 inputs when transcoding,
    // because @ffmpeg/core WASM lacks a software AV1 decoder.
    if (
      isLikelyAv1Bytes(bytes) &&
      options.videoCodec !== 'copy' &&
      canUseWebCodecsForFormat(options.outputFormat)
    ) {
      return transcodeWithWebCodecs(bytes, options, exec);
    }

    const ff = await ensureFfmpeg(exec);
    const runId = `${Date.now()}_${++runCounter}`;
    const inExt = sanitizeExt(inputName);
    const inFile = `in_${runId}.${inExt}`;
    const outFile = `out_${runId}.${options.outputFormat}`;

    const logs: string[] = [];
    const onLog = ({ message }: { message: string }) => {
      if (message) {
        logs.push(message);
        if (logs.length > 50) logs.shift();
      }
    };
    const onProg = ({ progress }: { progress: number }) => {
      const pct = Number.isFinite(progress) ? Math.max(0, Math.min(100, Math.round(progress * 100))) : 0;
      exec?.onProgress?.({
        current: pct,
        total: 100,
        stage: `Transcoding to ${options.outputFormat.toUpperCase()}`,
      });
    };
    ff.on('log', onLog);
    ff.on('progress', onProg);

    let aborted = false;
    const onAbort = () => {
      aborted = true;
      resetFfmpeg();
    };
    exec?.signal?.addEventListener('abort', onAbort, { once: true });

    try {
      await ff.writeFile(inFile, new Uint8Array(bytes));
      const args = buildVideoConvertArgs(inFile, outFile, options);

      const exitCode = await ff.exec(args);
      if (exitCode !== 0) {
        throw new Error(summarizeFfmpegError(logs, exitCode, options));
      }

      const data = (await ff.readFile(outFile)) as Uint8Array;
      const outBytes = new Uint8Array(data.byteLength);
      outBytes.set(data);
      return {
        bytes: outBytes,
        mimeType: MIME_MAP[options.outputFormat] ?? 'application/octet-stream',
        suggestedExt: options.outputFormat,
        stats: { inputBytes: bytes.byteLength, outputBytes: outBytes.byteLength },
      };
    } catch (err) {
      if (isWasmCrashError(err)) {
        resetFfmpeg();
      }
      if (
        !aborted &&
        options.videoCodec !== 'copy' &&
        isFfmpegDecodeFailure(err) &&
        canUseWebCodecsForFormat(options.outputFormat)
      ) {
        return transcodeWithWebCodecs(bytes, options, exec);
      }
      if (err instanceof Error) throw err;
      throw new Error(String(err));
    } finally {
      ff.off('log', onLog);
      ff.off('progress', onProg);
      exec?.signal?.removeEventListener('abort', onAbort);
      if (!aborted && ffmpegInstance === ff && ffmpegLoaded) {
        await ff.deleteFile(inFile).catch(() => {});
        await ff.deleteFile(outFile).catch(() => {});
      }
    }
  },

  async extractAudio(bytes, inputName, format, exec) {
    const desktopCaps = await resolveDesktopCapabilities();
    if (desktopCaps?.nativeFfmpeg && window.ogunDesktop) {
      exec?.onProgress?.({
        current: 20,
        total: 100,
        stage: `Extracting ${format.toUpperCase()} natively with desktop FFmpeg`,
      });
      const inExt = sanitizeExt(inputName);
      const res = await window.ogunDesktop.runNativeFfmpeg({
        inputBytes: new Uint8Array(bytes),
        inputName: `input.${inExt}`,
        outputName: `output.${format}`,
        args: ['-i', '__INPUT__', '-vn', '__OUTPUT__'],
      });
      const outBytes = new Uint8Array(res.bytes.byteLength);
      outBytes.set(res.bytes);
      return {
        bytes: outBytes,
        mimeType: MIME_MAP[format] ?? 'audio/mpeg',
        suggestedExt: format,
        stats: {
          inputBytes: bytes.byteLength,
          outputBytes: outBytes.byteLength,
          engine: 'native-ffmpeg',
        },
      };
    }

    const ff = await ensureFfmpeg(exec);
    const runId = `${Date.now()}_${++runCounter}`;
    const inExt = sanitizeExt(inputName);
    const inFile = `audio_in_${runId}.${inExt}`;
    const outFile = `audio_out_${runId}.${format}`;

    const logs: string[] = [];
    const onLog = ({ message }: { message: string }) => {
      if (message) {
        logs.push(message);
        if (logs.length > 50) logs.shift();
      }
    };
    const onProg = ({ progress }: { progress: number }) => {
      const pct = Number.isFinite(progress) ? Math.max(0, Math.min(100, Math.round(progress * 100))) : 0;
      exec?.onProgress?.({
        current: pct,
        total: 100,
        stage: `Extracting ${format.toUpperCase()} audio`,
      });
    };
    ff.on('log', onLog);
    ff.on('progress', onProg);

    let aborted = false;
    const onAbort = () => {
      aborted = true;
      resetFfmpeg();
    };
    exec?.signal?.addEventListener('abort', onAbort, { once: true });

    try {
      await ff.writeFile(inFile, new Uint8Array(bytes));
      const exitCode = await ff.exec(['-i', inFile, '-vn', outFile]);
      if (exitCode !== 0) {
        throw new Error(summarizeFfmpegError(logs, exitCode));
      }

      const data = (await ff.readFile(outFile)) as Uint8Array;
      const outBytes = new Uint8Array(data.byteLength);
      outBytes.set(data);
      return {
        bytes: outBytes,
        mimeType: MIME_MAP[format] ?? 'audio/mpeg',
        suggestedExt: format,
        stats: { inputBytes: bytes.byteLength, outputBytes: outBytes.byteLength },
      };
    } catch (err) {
      if (isWasmCrashError(err)) {
        resetFfmpeg();
      }
      if (err instanceof Error) throw err;
      throw new Error(String(err));
    } finally {
      ff.off('log', onLog);
      ff.off('progress', onProg);
      exec?.signal?.removeEventListener('abort', onAbort);
      if (!aborted && ffmpegInstance === ff && ffmpegLoaded) {
        await ff.deleteFile(inFile).catch(() => {});
        await ff.deleteFile(outFile).catch(() => {});
      }
    }
  },
};
