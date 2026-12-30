import type { BinaryResult } from './types';

export type AdvancedImageFormat = 'avif' | 'jxl' | 'mozjpeg' | 'oxipng' | 'webp';

function hasAsciiAt(bytes: Uint8Array, text: string, offset: number): boolean {
  if (bytes.byteLength < offset + text.length) return false;
  for (let i = 0; i < text.length; i++) {
    if (bytes[offset + i] !== text.charCodeAt(i)) return false;
  }
  return true;
}

export function isAvifBytes(bytes: Uint8Array, filename?: string, mimeType?: string): boolean {
  if (hasAsciiAt(bytes, 'ftyp', 4) && bytes.byteLength >= 12) {
    const majorBrand = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]).toLowerCase();
    if (majorBrand === 'avif' || majorBrand === 'avis') {
      return true;
    }
    const boxSize =
      ((bytes[0] << 24) | (bytes[1] << 16) | (bytes[2] << 8) | bytes[3]) >>> 0;
    const scanEnd = Math.min(boxSize >= 16 ? boxSize : bytes.byteLength, bytes.byteLength, 256);
    for (let offset = 16; offset + 4 <= scanEnd; offset += 4) {
      const compatBrand = String.fromCharCode(
        bytes[offset],
        bytes[offset + 1],
        bytes[offset + 2],
        bytes[offset + 3],
      ).toLowerCase();
      if (compatBrand === 'avif' || compatBrand === 'avis') {
        return true;
      }
    }
  }
  const ext = filename?.split('.').pop()?.toLowerCase();
  if (ext === 'avif') return true;
  return (mimeType || '').toLowerCase() === 'image/avif';
}

export function isHeicBytes(bytes: Uint8Array, filename?: string, mimeType?: string): boolean {
  if (hasAsciiAt(bytes, 'ftyp', 4) && bytes.byteLength >= 12) {
    const brand = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]).toLowerCase();
    if (['heic', 'heix', 'hevc', 'hevx', 'mif1', 'msf1', 'heif'].includes(brand)) {
      return true;
    }
  }
  const ext = filename?.split('.').pop()?.toLowerCase();
  if (ext === 'heic' || ext === 'heif') return true;
  const mime = (mimeType || '').toLowerCase();
  return mime === 'image/heic' || mime === 'image/heif';
}

export function isJxlBytes(bytes: Uint8Array, filename?: string, mimeType?: string): boolean {
  if (bytes.byteLength >= 2 && bytes[0] === 0xff && bytes[1] === 0x0a) return true;
  if (
    bytes.byteLength >= 12 &&
    bytes[0] === 0x00 &&
    bytes[1] === 0x00 &&
    bytes[2] === 0x00 &&
    bytes[3] === 0x0c &&
    hasAsciiAt(bytes, 'JXL ', 4)
  ) {
    return true;
  }
  const ext = filename?.split('.').pop()?.toLowerCase();
  if (ext === 'jxl') return true;
  return (mimeType || '').toLowerCase() === 'image/jxl';
}

/**
 * Decodes AVIF, HEIC/HEIF, or JXL inputs locally into PNG bytes (via native browser decoding
 * for AVIF and established WASM decoders `heic-to/csp` / `@jsquash/jxl` for HEIC/JXL) so every
 * image and PDF tool can process them transparently.
 */
export async function normalizeImageInput(
  bytes: Uint8Array,
  filename?: string,
  mimeType?: string,
): Promise<{ bytes: Uint8Array; mimeType: string; decodedFrom?: 'avif' | 'heic' | 'jxl' }> {
  if (isAvifBytes(bytes, filename, mimeType)) {
    const pngBytes = await browserDecodeToPngBytes(bytes, 'image/avif');
    return {
      bytes: pngBytes,
      mimeType: 'image/png',
      decodedFrom: 'avif',
    };
  }

  if (isHeicBytes(bytes, filename, mimeType)) {
    const { heicTo } = await import('heic-to/csp');
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const pngBlob = await heicTo({
      blob: new Blob([copy.buffer], { type: 'image/heic' }),
      type: 'image/png',
    });
    return {
      bytes: new Uint8Array(await pngBlob.arrayBuffer()),
      mimeType: 'image/png',
      decodedFrom: 'heic',
    };
  }

  if (isJxlBytes(bytes, filename, mimeType)) {
    const jxlDecode = (await import('@jsquash/jxl/decode')).default;
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const imageData = await jxlDecode(copy.buffer);
    const pngBytes = await imageDataToPngBytes(imageData);
    return {
      bytes: pngBytes,
      mimeType: 'image/png',
      decodedFrom: 'jxl',
    };
  }

  return {
    bytes,
    mimeType: mimeType || 'image/png',
  };
}

async function browserDecodeToPngBytes(bytes: Uint8Array, mimeType: string): Promise<Uint8Array> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const srcUrl = URL.createObjectURL(new Blob([copy.buffer], { type: mimeType }));
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to decode image in browser'));
      el.src = srcUrl;
    });
    const width = img.naturalWidth || img.width;
    const height = img.naturalHeight || img.height;
    if (width <= 0 || height <= 0) {
      throw new Error('Failed to decode image dimensions');
    }
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    ctx.drawImage(img, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('Failed to encode decoded image as PNG');
    return new Uint8Array(await blob.arrayBuffer());
  } finally {
    URL.revokeObjectURL(srcUrl);
  }
}

async function imageDataToPngBytes(imageData: ImageData): Promise<Uint8Array> {
  const canvas = document.createElement('canvas');
  canvas.width = imageData.width;
  canvas.height = imageData.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');
  ctx.putImageData(imageData, 0, 0);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('Failed to encode decoded image as PNG');
  return new Uint8Array(await blob.arrayBuffer());
}

export interface ImageResizeOptions {
  maxWidth?: number;
  width?: number;
  height?: number;
  scaleFactor?: number;
}

export function resolveTargetDimensions(
  srcW: number,
  srcH: number,
  options?: ImageResizeOptions,
): { width: number; height: number } {
  const MAX_DIM = 16384;
  const clampDim = (v: number) => Math.max(1, Math.min(MAX_DIM, Math.round(v)));
  const safeW = clampDim(srcW);
  const safeH = clampDim(srcH);
  if (!options) return { width: safeW, height: safeH };

  if (options.scaleFactor && options.scaleFactor > 0 && Math.abs(options.scaleFactor - 1) > 1e-4) {
    return {
      width: clampDim(safeW * options.scaleFactor),
      height: clampDim(safeH * options.scaleFactor),
    };
  }
  const reqW = options.width && options.width > 0 ? clampDim(options.width) : 0;
  const reqH = options.height && options.height > 0 ? clampDim(options.height) : 0;
  if (reqW > 0 && reqH > 0) {
    return { width: reqW, height: reqH };
  }
  if (reqW > 0) {
    return { width: reqW, height: clampDim(safeH * (reqW / safeW)) };
  }
  if (reqH > 0) {
    return { width: clampDim(safeW * (reqH / safeH)), height: reqH };
  }
  const maxWidth = options.maxWidth ?? 0;
  if (maxWidth > 0 && safeW > maxWidth) {
    const cappedMax = clampDim(maxWidth);
    return { width: cappedMax, height: clampDim(safeH * (cappedMax / safeW)) };
  }
  return { width: safeW, height: safeH };
}

export async function decodeToImageData(
  bytes: Uint8Array,
  sourceMime: string | null,
  options?: ImageResizeOptions & { flattenWhite?: boolean },
): Promise<ImageData> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const srcUrl = URL.createObjectURL(new Blob([copy.buffer], { type: sourceMime ?? 'image/png' }));
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to decode image in browser'));
      el.src = srcUrl;
    });
    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    const { width: outW, height: outH } = resolveTargetDimensions(srcW, srcH, options);

    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    if (options?.flattenWhite) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, outW, outH);
    }
    ctx.drawImage(img, 0, 0, outW, outH);
    return ctx.getImageData(0, 0, outW, outH);
  } finally {
    URL.revokeObjectURL(srcUrl);
  }
}

/** Map 10..100 user quality slider to AVIF cqLevel (0 = lossless, 63 = smallest) */
export function qualityToAvifCqLevel(quality: number): number {
  const clamped = Math.min(100, Math.max(10, quality));
  return Math.round(((100 - clamped) / 90) * 56);
}

/**
 * Encodes an image using established Squoosh WASM codecs:
 * - AVIF (`@jsquash/avif`)
 * - JPEG XL (`@jsquash/jxl`)
 * - MozJPEG (`@jsquash/jpeg`)
 * - OxiPNG (`@jsquash/oxipng`)
 * - WebP (Canvas API)
 */
export async function encodeAdvancedImage(
  rawBytes: Uint8Array,
  filename: string | undefined,
  sourceMime: string | null,
  format: AdvancedImageFormat,
  options: ImageResizeOptions & { quality?: number; oxipngLevel?: number } = {},
): Promise<BinaryResult> {
  const normalized = await normalizeImageInput(rawBytes, filename, sourceMime ?? undefined);
  const quality = Math.min(100, Math.max(10, options.quality ?? 80));
  const resizeOpts: ImageResizeOptions = {
    maxWidth: options.maxWidth,
    width: options.width,
    height: options.height,
    scaleFactor: options.scaleFactor,
  };

  if (format === 'webp') {
    const imgData = await decodeToImageData(normalized.bytes, normalized.mimeType, resizeOpts);
    const canvas = document.createElement('canvas');
    canvas.width = imgData.width;
    canvas.height = imgData.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    ctx.putImageData(imgData, 0, 0);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/webp', Math.min(1, Math.max(0.1, quality / 100))),
    );
    if (!blob || blob.type !== 'image/webp') {
      throw new Error('Browser WebP encoder unavailable');
    }
    return {
      bytes: new Uint8Array(await blob.arrayBuffer()),
      mimeType: 'image/webp',
      suggestedExt: 'webp',
      stats: {
        inputBytes: rawBytes.byteLength,
        width: imgData.width,
        height: imgData.height,
        codec: 'webp',
      },
    };
  }

  const imageData = await decodeToImageData(normalized.bytes, normalized.mimeType, {
    ...resizeOpts,
    flattenWhite: format === 'mozjpeg',
  });

  if (format === 'avif') {
    const encodeAvif = (await import('@jsquash/avif/encode')).default;
    const buf = await encodeAvif(imageData, {
      quality,
      speed: 7,
    });
    return {
      bytes: new Uint8Array(buf),
      mimeType: 'image/avif',
      suggestedExt: 'avif',
      stats: {
        inputBytes: rawBytes.byteLength,
        width: imageData.width,
        height: imageData.height,
        codec: 'avif',
      },
    };
  }

  if (format === 'jxl') {
    const encodeJxl = (await import('@jsquash/jxl/encode')).default;
    const buf = await encodeJxl(imageData, {
      quality,
      effort: 4,
    });
    return {
      bytes: new Uint8Array(buf),
      mimeType: 'image/jxl',
      suggestedExt: 'jxl',
      stats: {
        inputBytes: rawBytes.byteLength,
        width: imageData.width,
        height: imageData.height,
        codec: 'jxl',
      },
    };
  }

  if (format === 'mozjpeg') {
    const encodeJpeg = (await import('@jsquash/jpeg/encode')).default;
    const buf = await encodeJpeg(imageData, {
      quality,
    });
    return {
      bytes: new Uint8Array(buf),
      mimeType: 'image/jpeg',
      suggestedExt: 'jpg',
      stats: {
        inputBytes: rawBytes.byteLength,
        width: imageData.width,
        height: imageData.height,
        codec: 'mozjpeg',
      },
    };
  }

  // OxiPNG lossless optimization
  const optimisePng = (await import('@jsquash/oxipng/optimise')).default;
  const buf = await optimisePng(imageData, {
    level: options.oxipngLevel ?? 2,
  });
  return {
    bytes: new Uint8Array(buf),
    mimeType: 'image/png',
    suggestedExt: 'png',
    stats: {
      inputBytes: rawBytes.byteLength,
      width: imageData.width,
      height: imageData.height,
      codec: 'oxipng',
    },
  };
}
