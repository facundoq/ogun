import type { LoadedFile } from '../../components/ui';

export type VideoAspectPreset = 'original' | '16:9' | '1:1' | '9:16';

export interface VideoCropGeometry {
  srcWidth: number;
  srcHeight: number;
  cropX: number;
  cropY: number;
  cropWidth: number;
  cropHeight: number;
  outWidth: number;
  outHeight: number;
  croppedOutPercent: number;
}

export interface VideoConvertScaleOptions {
  customWidth?: number;
  customHeight?: number;
  maxHeight?: number;
}

export interface VideoConvertGeometry extends VideoCropGeometry {
  stretched: boolean;
}

export interface ExtractedVideoFrame {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
}

const PREVIEW_MAX_EDGE_PX = 1280;
const FRAME_EXTRACT_TIMEOUT_MS = 8000;

function toEvenDimension(px: number): number {
  const clamped = Math.max(16, Math.min(7680, Math.round(px)));
  return Math.max(16, Math.floor(clamped / 2) * 2);
}

function inferVideoMime(file: LoadedFile): string {
  if (file.type && file.type.startsWith('video/')) return file.type;
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  switch (ext) {
    case 'webm':
      return 'video/webm';
    case 'mov':
      return 'video/quicktime';
    case 'mkv':
      return 'video/x-matroska';
    case 'avi':
      return 'video/x-msvideo';
    case 'wmv':
      return 'video/x-ms-wmv';
    case 'ogv':
      return 'video/ogg';
    default:
      return 'video/mp4';
  }
}

export function computeVideoCropGeometry(
  srcWidth: number,
  srcHeight: number,
  aspectPreset: VideoAspectPreset,
  scaleWidth: number,
): VideoCropGeometry {
  const safeSrcW = Math.max(1, srcWidth);
  const safeSrcH = Math.max(1, srcHeight);

  let cropWidth = safeSrcW;
  let cropHeight = safeSrcH;

  if (aspectPreset === '1:1') {
    const side = Math.min(safeSrcW, safeSrcH);
    cropWidth = side;
    cropHeight = side;
  } else if (aspectPreset === '9:16') {
    cropWidth = Math.min(safeSrcW, (safeSrcH * 9) / 16);
    cropHeight = Math.min(safeSrcH, (safeSrcW * 16) / 9);
  } else if (aspectPreset === '16:9') {
    cropWidth = Math.min(safeSrcW, (safeSrcH * 16) / 9);
    cropHeight = Math.min(safeSrcH, (safeSrcW * 9) / 16);
  }

  const cropX = (safeSrcW - cropWidth) / 2;
  const cropY = (safeSrcH - cropHeight) / 2;
  const outWidth = toEvenDimension(scaleWidth);
  const outHeight = toEvenDimension((outWidth * cropHeight) / cropWidth);
  const croppedOutPercent = Math.max(
    0,
    Math.min(100, (1 - (cropWidth * cropHeight) / (safeSrcW * safeSrcH)) * 100),
  );

  return {
    srcWidth: safeSrcW,
    srcHeight: safeSrcH,
    cropX,
    cropY,
    cropWidth,
    cropHeight,
    outWidth,
    outHeight,
    croppedOutPercent,
  };
}

export function computeVideoConvertGeometry(
  srcWidth: number,
  srcHeight: number,
  options: VideoConvertScaleOptions,
): VideoConvertGeometry {
  const safeSrcW = Math.max(1, srcWidth);
  const safeSrcH = Math.max(1, srcHeight);

  const customW =
    options.customWidth && options.customWidth > 0 ? toEvenDimension(options.customWidth) : 0;
  const customH =
    options.customHeight && options.customHeight > 0 ? toEvenDimension(options.customHeight) : 0;

  let outWidth = safeSrcW;
  let outHeight = safeSrcH;
  let stretched = false;

  if (customW > 0 && customH > 0) {
    outWidth = customW;
    outHeight = customH;
    const srcRatio = safeSrcW / safeSrcH;
    const outRatio = outWidth / outHeight;
    stretched = Math.abs(outRatio - srcRatio) / srcRatio > 0.01;
  } else if (customW > 0) {
    outWidth = customW;
    outHeight = toEvenDimension((outWidth * safeSrcH) / safeSrcW);
  } else if (customH > 0) {
    outHeight = customH;
    outWidth = toEvenDimension((outHeight * safeSrcW) / safeSrcH);
  } else if (options.maxHeight && options.maxHeight > 0) {
    const targetH = toEvenDimension(options.maxHeight);
    if (safeSrcH > targetH) {
      outHeight = targetH;
      outWidth = toEvenDimension((outHeight * safeSrcW) / safeSrcH);
    }
  }

  return {
    srcWidth: safeSrcW,
    srcHeight: safeSrcH,
    cropX: 0,
    cropY: 0,
    cropWidth: safeSrcW,
    cropHeight: safeSrcH,
    outWidth,
    outHeight,
    croppedOutPercent: 0,
    stretched,
  };
}

function getSafe2dContext(canvas: HTMLCanvasElement): CanvasRenderingContext2D | null {
  try {
    return canvas.getContext('2d');
  } catch {
    return null;
  }
}

function extractViaVideoElement(
  file: LoadedFile,
  signal?: AbortSignal,
): Promise<ExtractedVideoFrame> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Frame extraction aborted', 'AbortError'));
      return;
    }

    const copy = new Uint8Array(file.bytes.byteLength);
    copy.set(file.bytes);
    const blobUrl = URL.createObjectURL(new Blob([copy.buffer], { type: inferVideoMime(file) }));
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';

    let settled = false;

    const cleanup = () => {
      window.clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      video.removeEventListener('loadeddata', onLoadedData);
      video.removeEventListener('error', onError);
      try {
        video.pause();
        video.removeAttribute('src');
        video.load();
      } catch {
        // Ignore teardown issues in headless/mocked environments
      }
      URL.revokeObjectURL(blobUrl);
    };

    const fail = (err: unknown) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err instanceof Error ? err : new Error(String(err)));
    };

    const onAbort = () => fail(new DOMException('Frame extraction aborted', 'AbortError'));

    const timer = window.setTimeout(
      () => fail(new Error('Timed out while reading the first video frame')),
      FRAME_EXTRACT_TIMEOUT_MS,
    );

    const onLoadedData = () => {
      if (settled) return;
      const vw = video.videoWidth;
      const vh = video.videoHeight;
      if (!vw || !vh) {
        fail(new Error('Video dimensions unavailable'));
        return;
      }

      const scale = Math.min(1, PREVIEW_MAX_EDGE_PX / Math.max(vw, vh));
      const drawW = Math.max(1, Math.round(vw * scale));
      const drawH = Math.max(1, Math.round(vh * scale));
      const canvas = document.createElement('canvas');
      canvas.width = drawW;
      canvas.height = drawH;
      const ctx = getSafe2dContext(canvas);
      if (!ctx) {
        fail(new Error('Canvas 2D context unavailable'));
        return;
      }
      ctx.drawImage(video, 0, 0, drawW, drawH);

      settled = true;
      cleanup();
      resolve({ canvas, width: vw, height: vh });
    };

    const onError = () => fail(new Error('Browser video element could not decode first frame'));

    signal?.addEventListener('abort', onAbort, { once: true });
    video.addEventListener('loadeddata', onLoadedData, { once: true });
    video.addEventListener('error', onError, { once: true });
    video.src = blobUrl;
  });
}

async function extractViaWebCodecs(
  file: LoadedFile,
  signal?: AbortSignal,
): Promise<ExtractedVideoFrame> {
  const { ALL_FORMATS, BufferSource, CanvasSink, Input } = await import('mediabunny');
  if (signal?.aborted) {
    throw new DOMException('Frame extraction aborted', 'AbortError');
  }

  const copy = new Uint8Array(file.bytes.byteLength);
  copy.set(file.bytes);
  const input = new Input({
    source: new BufferSource(copy),
    formats: ALL_FORMATS,
  });

  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) throw new Error('No video track found');
    const firstTs = await track.getFirstTimestamp();
    const width = Math.max(1, Math.min(track.displayWidth, PREVIEW_MAX_EDGE_PX));
    const sink = new CanvasSink(track, { width });
    const wrapped = await sink.getCanvas(firstTs);
    if (!wrapped) throw new Error('No video frame available at start timestamp');

    const canvas = document.createElement('canvas');
    canvas.width = wrapped.canvas.width;
    canvas.height = wrapped.canvas.height;
    const ctx = getSafe2dContext(canvas);
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    ctx.drawImage(wrapped.canvas as CanvasImageSource, 0, 0, canvas.width, canvas.height);

    return {
      canvas,
      width: track.displayWidth,
      height: track.displayHeight,
    };
  } finally {
    input.dispose();
  }
}

export async function extractFirstVideoFrame(
  file: LoadedFile,
  signal?: AbortSignal,
): Promise<ExtractedVideoFrame> {
  try {
    return await extractViaVideoElement(file, signal);
  } catch (videoErr) {
    if (signal?.aborted || typeof VideoDecoder === 'undefined') {
      throw videoErr;
    }
    return await extractViaWebCodecs(file, signal);
  }
}

export function renderCroppedOutputPreview(
  frame: ExtractedVideoFrame,
  geometry: VideoCropGeometry,
  targetCanvas: HTMLCanvasElement,
  maxDisplayPx = 720,
): void {
  const ctx = getSafe2dContext(targetCanvas);
  if (!ctx) return;

  const scale = Math.min(1, maxDisplayPx / Math.max(geometry.outWidth, geometry.outHeight));
  const destW = Math.max(1, Math.round(geometry.outWidth * scale));
  const destH = Math.max(1, Math.round(geometry.outHeight * scale));
  targetCanvas.width = destW;
  targetCanvas.height = destH;

  const sxScale = frame.canvas.width / geometry.srcWidth;
  const syScale = frame.canvas.height / geometry.srcHeight;

  ctx.clearRect(0, 0, destW, destH);
  ctx.drawImage(
    frame.canvas,
    geometry.cropX * sxScale,
    geometry.cropY * syScale,
    geometry.cropWidth * sxScale,
    geometry.cropHeight * syScale,
    0,
    0,
    destW,
    destH,
  );
}

export function renderCropOverlayPreview(
  frame: ExtractedVideoFrame,
  geometry: VideoCropGeometry,
  targetCanvas: HTMLCanvasElement,
  maxDisplayPx = 720,
): void {
  const ctx = getSafe2dContext(targetCanvas);
  if (!ctx) return;

  const scale = Math.min(1, maxDisplayPx / Math.max(geometry.srcWidth, geometry.srcHeight));
  const destW = Math.max(1, Math.round(geometry.srcWidth * scale));
  const destH = Math.max(1, Math.round(geometry.srcHeight * scale));
  targetCanvas.width = destW;
  targetCanvas.height = destH;

  ctx.clearRect(0, 0, destW, destH);
  ctx.drawImage(frame.canvas, 0, 0, destW, destH);

  const rx = geometry.cropX * scale;
  const ry = geometry.cropY * scale;
  const rw = geometry.cropWidth * scale;
  const rh = geometry.cropHeight * scale;

  // Dim cropped-out outer area
  ctx.fillStyle = 'rgba(0, 0, 0, 0.58)';
  ctx.beginPath();
  ctx.rect(0, 0, destW, destH);
  ctx.rect(rx, ry, rw, rh);
  ctx.fill('evenodd');

  // Subtle rule-of-thirds guides
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(rx + rw / 3, ry);
  ctx.lineTo(rx + rw / 3, ry + rh);
  ctx.moveTo(rx + (2 * rw) / 3, ry);
  ctx.lineTo(rx + (2 * rw) / 3, ry + rh);
  ctx.moveTo(rx, ry + rh / 3);
  ctx.lineTo(rx + rw, ry + rh / 3);
  ctx.moveTo(rx, ry + (2 * rh) / 3);
  ctx.lineTo(rx + rw, ry + (2 * rh) / 3);
  ctx.stroke();

  // Active crop frame border
  ctx.strokeStyle = '#ea580c';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(rx + 1, ry + 1, Math.max(1, rw - 2), Math.max(1, rh - 2));
}
