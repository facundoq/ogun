export interface SampledImageBuffer {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export interface SampledPixel {
  x: number;
  y: number;
  hex: string;
  rgb: [number, number, number];
  alpha: number;
}

export interface ChromaPresetColor {
  hex: string;
  label: string;
}

export const CHROMA_PRESET_COLORS: readonly ChromaPresetColor[] = [
  { hex: '#00FF00', label: 'Green Screen' },
  { hex: '#00B140', label: 'Studio Green' },
  { hex: '#0047BB', label: 'Blue Screen' },
  { hex: '#0000FF', label: 'Pure Blue' },
  { hex: '#FFFFFF', label: 'White' },
  { hex: '#E5E7EB', label: 'Light Gray' },
  { hex: '#000000', label: 'Black' },
  { hex: '#FF00FF', label: 'Magenta' },
];

export function normalizeHexColor(raw: string): string | null {
  const cleaned = raw.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    const [r, g, b] = cleaned;
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return `#${cleaned}`.toUpperCase();
  }
  return null;
}

function clampByte(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)));
}

export function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) => clampByte(n).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

export function hexToRgb(hex: string): [number, number, number] | null {
  const normalized = normalizeHexColor(hex);
  if (!normalized) return null;
  const r = Number.parseInt(normalized.slice(1, 3), 16);
  const g = Number.parseInt(normalized.slice(3, 5), 16);
  const b = Number.parseInt(normalized.slice(5, 7), 16);
  return [r, g, b];
}

export function computeSamplerDimensions(
  naturalWidth: number,
  naturalHeight: number,
  maxDim = 2048,
): { width: number; height: number } {
  if (naturalWidth <= 0 || naturalHeight <= 0 || maxDim <= 0) {
    return { width: 0, height: 0 };
  }
  const largest = Math.max(naturalWidth, naturalHeight);
  if (largest <= maxDim) {
    return {
      width: Math.max(1, Math.round(naturalWidth)),
      height: Math.max(1, Math.round(naturalHeight)),
    };
  }
  const scale = maxDim / largest;
  return {
    width: Math.max(1, Math.round(naturalWidth * scale)),
    height: Math.max(1, Math.round(naturalHeight * scale)),
  };
}

export function clientPointToImagePixel(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
  imageSize: { width: number; height: number },
): { x: number; y: number } | null {
  if (rect.width <= 0 || rect.height <= 0 || imageSize.width <= 0 || imageSize.height <= 0) {
    return null;
  }
  const rawX = Math.floor(((clientX - rect.left) / rect.width) * imageSize.width);
  const rawY = Math.floor(((clientY - rect.top) / rect.height) * imageSize.height);
  return {
    x: Math.max(0, Math.min(imageSize.width - 1, rawX)),
    y: Math.max(0, Math.min(imageSize.height - 1, rawY)),
  };
}

export function samplePixelFromImageData(
  buffer: SampledImageBuffer,
  x: number,
  y: number,
): SampledPixel | null {
  const { width, height, data } = buffer;
  if (
    !Number.isInteger(x) ||
    !Number.isInteger(y) ||
    x < 0 ||
    y < 0 ||
    x >= width ||
    y >= height ||
    data.length < width * height * 4
  ) {
    return null;
  }
  const idx = (y * width + x) * 4;
  const r = data[idx];
  const g = data[idx + 1];
  const b = data[idx + 2];
  const alpha = data[idx + 3];
  return {
    x,
    y,
    hex: rgbToHex(r, g, b),
    rgb: [r, g, b],
    alpha,
  };
}

export function extractCornerColors(buffer: SampledImageBuffer): string[] {
  const { width, height } = buffer;
  if (width <= 0 || height <= 0) return [];
  const corners: Array<[number, number]> = [
    [0, 0],
    [width - 1, 0],
    [0, height - 1],
    [width - 1, height - 1],
  ];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const [x, y] of corners) {
    const px = samplePixelFromImageData(buffer, x, y);
    if (!px || px.alpha === 0 || seen.has(px.hex)) continue;
    seen.add(px.hex);
    result.push(px.hex);
  }
  return result;
}

export function extractPixelNeighborhood(
  buffer: SampledImageBuffer,
  cx: number,
  cy: number,
  radius = 3,
): Array<Array<string | null>> {
  const rows: Array<Array<string | null>> = [];
  for (let dy = -radius; dy <= radius; dy++) {
    const row: Array<string | null> = [];
    for (let dx = -radius; dx <= radius; dx++) {
      const px = samplePixelFromImageData(buffer, cx + dx, cy + dy);
      row.push(px ? px.hex : null);
    }
    rows.push(row);
  }
  return rows;
}

export async function decodeImageUrlToPixels(
  imageUrl: string,
  maxDim = 2048,
): Promise<SampledImageBuffer | null> {
  if (typeof Image === 'undefined' || typeof document === 'undefined') {
    return null;
  }
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.decoding = 'async';
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to load image for pixel sampling'));
      el.src = imageUrl;
    });
    const dims = computeSamplerDimensions(img.naturalWidth || img.width, img.naturalHeight || img.height, maxDim);
    if (dims.width === 0 || dims.height === 0) return null;
    const canvas = document.createElement('canvas');
    canvas.width = dims.width;
    canvas.height = dims.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, dims.width, dims.height);
    const imgData = ctx.getImageData(0, 0, dims.width, dims.height);
    return {
      width: dims.width,
      height: dims.height,
      data: imgData.data,
    };
  } catch {
    return null;
  }
}
