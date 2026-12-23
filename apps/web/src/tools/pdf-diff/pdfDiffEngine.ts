import { GlobalWorkerOptions, getDocument } from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

export interface RgbaPageBuffer {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export type DiffRegionKind = 'added' | 'removed' | 'modified';

export interface DiffRegion {
  x: number;
  y: number;
  width: number;
  height: number;
  kind: DiffRegionKind;
}

export type PageChangeStatus = 'identical' | 'changed' | 'added' | 'removed';

export interface PageVisualDiff {
  width: number;
  height: number;
  status: PageChangeStatus;
  totalPixels: number;
  changedPixels: number;
  addedPixels: number;
  removedPixels: number;
  modifiedPixels: number;
  changePercent: number;
  previousHighlighted: Uint8ClampedArray;
  referenceHighlighted: Uint8ClampedArray;
  unifiedOverlay: Uint8ClampedArray;
  regions: DiffRegion[];
}

export interface PageTextItem {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface LoadedPdfHandle {
  numPages: number;
  renderPage: (
    pageNumber: number,
    targetWidth: number,
  ) => Promise<{ buffer: RgbaPageBuffer; text: string }>;
  destroy: () => Promise<void>;
}

const INK_LUMINANCE_THRESHOLD = 235;
const GRID_CELL_SIZE = 12;
const MAX_DIFF_REGIONS = 120;
const REGION_PADDING = 4;

const KIND_CODE_NONE = 0;
const KIND_CODE_ADDED = 1;
const KIND_CODE_REMOVED = 2;
const KIND_CODE_MODIFIED = 3;

function luminance(r: number, g: number, b: number): number {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

function blendPixel(
  out: Uint8ClampedArray,
  idx: number,
  baseR: number,
  baseG: number,
  baseB: number,
  tintR: number,
  tintG: number,
  tintB: number,
  alpha: number,
): void {
  const inv = 1 - alpha;
  out[idx] = Math.round(baseR * inv + tintR * alpha);
  out[idx + 1] = Math.round(baseG * inv + tintG * alpha);
  out[idx + 2] = Math.round(baseB * inv + tintB * alpha);
  out[idx + 3] = 255;
}

export function extractLinesFromTextItems(items: PageTextItem[], yTolerance = 3): string {
  const nonEmpty = items
    .filter((item) => item.str.trim().length > 0)
    .sort((a, b) => {
      if (Math.abs(a.y - b.y) > yTolerance) {
        return b.y - a.y;
      }
      return a.x - b.x;
    });

  if (nonEmpty.length === 0) return '';

  const lines: Array<{ y: number; items: PageTextItem[] }> = [];
  for (const item of nonEmpty) {
    const last = lines[lines.length - 1];
    if (last && Math.abs(last.y - item.y) <= yTolerance) {
      last.items.push(item);
    } else {
      lines.push({ y: item.y, items: [item] });
    }
  }

  return lines
    .map((line) => {
      line.items.sort((a, b) => a.x - b.x);
      let text = '';
      let prevEnd = -Infinity;
      for (const item of line.items) {
        const piece = item.str;
        if (!text) {
          text = piece;
        } else {
          const gap = item.x - prevEnd;
          const charWidth = item.width > 0 && piece.length > 0 ? item.width / piece.length : 4;
          const needsSpace =
            !text.endsWith(' ') && !piece.startsWith(' ') && gap > Math.max(1.2, charWidth * 0.25);
          text += needsSpace ? ` ${piece}` : piece;
        }
        prevEnd = item.x + Math.max(0, item.width);
      }
      return text.trimEnd();
    })
    .filter((line) => line.length > 0)
    .join('\n');
}

export function normalizePageBuffers(
  prev: RgbaPageBuffer | null,
  ref: RgbaPageBuffer | null,
): {
  width: number;
  height: number;
  prevData: Uint8ClampedArray;
  refData: Uint8ClampedArray;
} {
  const width = Math.max(prev?.width ?? 0, ref?.width ?? 0);
  const height = Math.max(prev?.height ?? 0, ref?.height ?? 0);

  if (
    prev &&
    ref &&
    prev.width === width &&
    prev.height === height &&
    ref.width === width &&
    ref.height === height
  ) {
    return { width, height, prevData: prev.data, refData: ref.data };
  }

  const copyInto = (src: RgbaPageBuffer | null): Uint8ClampedArray => {
    const out = new Uint8ClampedArray(width * height * 4);
    out.fill(255);
    if (!src) return out;
    const rowBytes = src.width * 4;
    for (let y = 0; y < src.height; y++) {
      const srcOffset = y * rowBytes;
      const dstOffset = y * width * 4;
      out.set(src.data.subarray(srcOffset, srcOffset + rowBytes), dstOffset);
    }
    return out;
  };

  return {
    width,
    height,
    prevData: copyInto(prev),
    refData: copyInto(ref),
  };
}

function clusterRegions(
  cellAdded: Uint8Array,
  cellModified: Uint8Array,
  gridW: number,
  gridH: number,
  imageWidth: number,
  imageHeight: number,
): DiffRegion[] {
  const visited = new Uint8Array(gridW * gridH);
  const regions: DiffRegion[] = [];
  const queue = new Int32Array(gridW * gridH);

  for (let start = 0; start < gridW * gridH; start++) {
    if (visited[start]) continue;
    if (!cellAdded[start] && !cellModified[start]) continue;

    let head = 0;
    let tail = 0;
    queue[tail++] = start;
    visited[start] = 1;

    let minX = start % gridW;
    let maxX = minX;
    let minY = Math.floor(start / gridW);
    let maxY = minY;
    let hasModified = false;

    while (head < tail) {
      const cell = queue[head++];
      const cx = cell % gridW;
      const cy = Math.floor(cell / gridW);
      if (cx < minX) minX = cx;
      if (cx > maxX) maxX = cx;
      if (cy < minY) minY = cy;
      if (cy > maxY) maxY = cy;
      if (cellModified[cell]) hasModified = true;

      const neighbors = [
        cx > 0 ? cell - 1 : -1,
        cx + 1 < gridW ? cell + 1 : -1,
        cy > 0 ? cell - gridW : -1,
        cy + 1 < gridH ? cell + gridW : -1,
      ];
      for (const next of neighbors) {
        if (next < 0 || visited[next]) continue;
        if (!cellAdded[next] && !cellModified[next]) continue;
        visited[next] = 1;
        queue[tail++] = next;
      }
    }

    const kind: DiffRegionKind = hasModified ? 'modified' : 'added';

    const x = Math.max(0, minX * GRID_CELL_SIZE - REGION_PADDING);
    const y = Math.max(0, minY * GRID_CELL_SIZE - REGION_PADDING);
    const x2 = Math.min(imageWidth, (maxX + 1) * GRID_CELL_SIZE + REGION_PADDING);
    const y2 = Math.min(imageHeight, (maxY + 1) * GRID_CELL_SIZE + REGION_PADDING);

    regions.push({
      x,
      y,
      width: Math.max(1, x2 - x),
      height: Math.max(1, y2 - y),
      kind,
    });
  }

  if (regions.length <= MAX_DIFF_REGIONS) {
    return regions;
  }

  regions.sort((a, b) => b.width * b.height - a.width * a.height);
  return regions.slice(0, MAX_DIFF_REGIONS);
}

export function computePageVisualDiff(
  prev: RgbaPageBuffer | null,
  ref: RgbaPageBuffer | null,
  tolerance = 24,
): PageVisualDiff {
  const { width, height, prevData, refData } = normalizePageBuffers(prev, ref);
  const totalPixels = width * height;
  const previousHighlighted = new Uint8ClampedArray(prevData.length);
  const referenceHighlighted = new Uint8ClampedArray(refData.length);
  const unifiedOverlay = new Uint8ClampedArray(refData.length);

  if (totalPixels === 0) {
    return {
      width: 0,
      height: 0,
      status: 'identical',
      totalPixels: 0,
      changedPixels: 0,
      addedPixels: 0,
      removedPixels: 0,
      modifiedPixels: 0,
      changePercent: 0,
      previousHighlighted,
      referenceHighlighted,
      unifiedOverlay,
      regions: [],
    };
  }

  // Whole page added (missing in previous PDF)
  if (!prev && ref) {
    previousHighlighted.fill(255);
    for (let i = 0; i < totalPixels; i++) {
      const idx = i * 4;
      blendPixel(referenceHighlighted, idx, refData[idx], refData[idx + 1], refData[idx + 2], 22, 163, 74, 0.14);
      unifiedOverlay[idx] = referenceHighlighted[idx];
      unifiedOverlay[idx + 1] = referenceHighlighted[idx + 1];
      unifiedOverlay[idx + 2] = referenceHighlighted[idx + 2];
      unifiedOverlay[idx + 3] = 255;
    }
    return {
      width,
      height,
      status: 'added',
      totalPixels,
      changedPixels: totalPixels,
      addedPixels: totalPixels,
      removedPixels: 0,
      modifiedPixels: 0,
      changePercent: 100,
      previousHighlighted,
      referenceHighlighted,
      unifiedOverlay,
      regions: [{ x: 0, y: 0, width, height, kind: 'added' }],
    };
  }

  // Whole page removed (missing in reference PDF) — render clean preview without red wash
  if (prev && !ref) {
    referenceHighlighted.fill(255);
    previousHighlighted.set(prevData);
    unifiedOverlay.set(prevData);
    return {
      width,
      height,
      status: 'removed',
      totalPixels,
      changedPixels: totalPixels,
      addedPixels: 0,
      removedPixels: totalPixels,
      modifiedPixels: 0,
      changePercent: 100,
      previousHighlighted,
      referenceHighlighted,
      unifiedOverlay,
      regions: [],
    };
  }

  const gridW = Math.ceil(width / GRID_CELL_SIZE);
  const gridH = Math.ceil(height / GRID_CELL_SIZE);
  const cellAdded = new Uint8Array(gridW * gridH);
  const cellModified = new Uint8Array(gridW * gridH);

  let addedPixels = 0;
  let removedPixels = 0;
  let modifiedPixels = 0;

  for (let y = 0; y < height; y++) {
    const gy = Math.floor(y / GRID_CELL_SIZE) * gridW;
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const pr = prevData[idx];
      const pg = prevData[idx + 1];
      const pb = prevData[idx + 2];
      const rr = refData[idx];
      const rg = refData[idx + 1];
      const rb = refData[idx + 2];

      const maxDiff = Math.max(Math.abs(pr - rr), Math.abs(pg - rg), Math.abs(pb - rb));
      if (maxDiff <= tolerance) {
        previousHighlighted[idx] = pr;
        previousHighlighted[idx + 1] = pg;
        previousHighlighted[idx + 2] = pb;
        previousHighlighted[idx + 3] = 255;

        referenceHighlighted[idx] = rr;
        referenceHighlighted[idx + 1] = rg;
        referenceHighlighted[idx + 2] = rb;
        referenceHighlighted[idx + 3] = 255;

        unifiedOverlay[idx] = rr;
        unifiedOverlay[idx + 1] = rg;
        unifiedOverlay[idx + 2] = rb;
        unifiedOverlay[idx + 3] = 255;
        continue;
      }

      const prevLum = luminance(pr, pg, pb);
      const refLum = luminance(rr, rg, rb);
      const prevHasInk = prevLum < INK_LUMINANCE_THRESHOLD;
      const refHasInk = refLum < INK_LUMINANCE_THRESHOLD;
      const cellIdx = gy + Math.floor(x / GRID_CELL_SIZE);

      let kindCode = KIND_CODE_NONE;
      if (prevHasInk && !refHasInk) {
        kindCode = KIND_CODE_REMOVED;
      } else if (!prevHasInk && refHasInk) {
        kindCode = KIND_CODE_ADDED;
      } else {
        kindCode = KIND_CODE_MODIFIED;
      }

      if (kindCode === KIND_CODE_REMOVED) {
        removedPixels++;
        previousHighlighted[idx] = pr;
        previousHighlighted[idx + 1] = pg;
        previousHighlighted[idx + 2] = pb;
        previousHighlighted[idx + 3] = 255;
        referenceHighlighted[idx] = rr;
        referenceHighlighted[idx + 1] = rg;
        referenceHighlighted[idx + 2] = rb;
        referenceHighlighted[idx + 3] = 255;
        unifiedOverlay[idx] = rr;
        unifiedOverlay[idx + 1] = rg;
        unifiedOverlay[idx + 2] = rb;
        unifiedOverlay[idx + 3] = 255;
      } else if (kindCode === KIND_CODE_ADDED) {
        addedPixels++;
        cellAdded[cellIdx] = 1;
        previousHighlighted[idx] = pr;
        previousHighlighted[idx + 1] = pg;
        previousHighlighted[idx + 2] = pb;
        previousHighlighted[idx + 3] = 255;
        blendPixel(referenceHighlighted, idx, rr, rg, rb, 22, 163, 74, 0.36);
        blendPixel(unifiedOverlay, idx, rr, rg, rb, 22, 163, 74, 0.38);
      } else {
        modifiedPixels++;
        cellModified[cellIdx] = 1;
        blendPixel(previousHighlighted, idx, pr, pg, pb, 217, 119, 6, 0.3);
        blendPixel(referenceHighlighted, idx, rr, rg, rb, 217, 119, 6, 0.3);
        blendPixel(unifiedOverlay, idx, rr, rg, rb, 217, 119, 6, 0.38);
      }
    }
  }

  const changedPixels = addedPixels + removedPixels + modifiedPixels;
  const regions =
    addedPixels + modifiedPixels > 0
      ? clusterRegions(cellAdded, cellModified, gridW, gridH, width, height)
      : [];

  return {
    width,
    height,
    status: changedPixels === 0 ? 'identical' : 'changed',
    totalPixels,
    changedPixels,
    addedPixels,
    removedPixels,
    modifiedPixels,
    changePercent: Number(((changedPixels / totalPixels) * 100).toFixed(2)),
    previousHighlighted,
    referenceHighlighted,
    unifiedOverlay,
    regions,
  };
}

export function drawDiffBufferToCanvas(
  canvas: HTMLCanvasElement,
  buffer: Uint8ClampedArray,
  width: number,
  height: number,
  regions: DiffRegion[],
  mode: 'previous' | 'reference' | 'unified',
  showHighlights: boolean,
  rawFallback?: Uint8ClampedArray,
): void {
  if (width <= 0 || height <= 0) return;
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const pixels = showHighlights ? buffer : rawFallback ?? buffer;
  if (typeof ImageData !== 'undefined') {
    const copy = new Uint8ClampedArray(pixels.length);
    copy.set(pixels);
    ctx.putImageData(new ImageData(copy, width, height), 0, 0);
  }

  if (!showHighlights || regions.length === 0) return;

  ctx.save();
  ctx.lineWidth = 1.5;

  for (const r of regions) {
    if (r.kind === 'removed') continue;
    if (mode === 'previous') {
      if (r.kind !== 'modified') continue;
      ctx.fillStyle = 'rgba(217, 119, 6, 0.12)';
      ctx.strokeStyle = 'rgba(217, 119, 6, 0.72)';
    } else if (r.kind === 'added') {
      ctx.fillStyle = 'rgba(22, 163, 74, 0.12)';
      ctx.strokeStyle = 'rgba(22, 163, 74, 0.75)';
    } else {
      ctx.fillStyle = 'rgba(217, 119, 6, 0.14)';
      ctx.strokeStyle = 'rgba(217, 119, 6, 0.8)';
    }
    ctx.fillRect(r.x, r.y, r.width, r.height);
    ctx.strokeRect(r.x, r.y, r.width, r.height);
  }

  ctx.restore();
}

export function detectViewportIsWide(minWidth = 1024): boolean {
  if (typeof window === 'undefined') return true;
  if (typeof window.matchMedia === 'function') {
    return window.matchMedia(`(min-width: ${minWidth}px)`).matches;
  }
  return window.innerWidth >= minWidth;
}

export async function loadPdfDocument(bytes: Uint8Array): Promise<LoadedPdfHandle> {
  GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const loadingTask = getDocument({ data: copy });
  const pdfDoc = await loadingTask.promise;

  return {
    numPages: pdfDoc.numPages,
    async renderPage(pageNumber: number, targetWidth: number) {
      const safePage = Math.max(1, Math.min(pdfDoc.numPages, pageNumber));
      const page = await pdfDoc.getPage(safePage);
      const baseViewport = page.getViewport({ scale: 1 });
      const scale = Math.min(2.5, Math.max(0.25, targetWidth / Math.max(1, baseViewport.width)));
      const viewport = page.getViewport({ scale });

      const width = Math.max(1, Math.round(viewport.width));
      const height = Math.max(1, Math.round(viewport.height));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) {
        throw new Error('Could not acquire 2D canvas context for PDF rendering.');
      }
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, width, height);

      await page.render({ canvas, canvasContext: ctx, viewport }).promise;
      const imgData = ctx.getImageData(0, 0, width, height);

      const textContent = await page.getTextContent();
      const textItems: PageTextItem[] = [];
      for (const raw of textContent.items) {
        if (!('str' in raw)) continue;
        const transform = Array.isArray(raw.transform) ? raw.transform : [1, 0, 0, 1, 0, 0];
        textItems.push({
          str: raw.str,
          x: Number(transform[4] ?? 0),
          y: Number(transform[5] ?? 0),
          width: Number(raw.width ?? 0),
          height: Number(raw.height ?? 0),
        });
      }

      return {
        buffer: { width, height, data: imgData.data },
        text: extractLinesFromTextItems(textItems),
      };
    },
    async destroy() {
      await loadingTask.destroy();
    },
  };
}

export function buildHighlightedDiffFilename(refFilename?: string): string {
  const leaf = (refFilename ?? '').replace(/^.*[\\/]/, '');
  const withoutExt = leaf.replace(/\.[^./\\]+$/, '');
  const cleaned = withoutExt
    .replace(/[<>:"/\\|?*]/g, '_')
    .trim()
    .replace(/^\.+|\.+$/g, '');
  return `${cleaned || 'reference'}_diff.pdf`;
}

export async function canvasToImageBytes(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  if (typeof canvas.toBlob === 'function') {
    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((result) => resolve(result), 'image/png');
    });
    if (blob) {
      return new Uint8Array(await blob.arrayBuffer());
    }
  }

  const dataUrl = canvas.toDataURL('image/png');
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx < 0) {
    throw new Error('Failed to encode highlighted PDF page as PNG.');
  }
  const binary = atob(dataUrl.slice(commaIdx + 1));
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export interface BuildHighlightedDiffPdfOptions {
  prevHandle: LoadedPdfHandle;
  refHandle: LoadedPdfHandle;
  tolerance: number;
  targetWidth?: number;
  onProgress?: (progress: { current: number; total: number; stage: string }) => void;
  encodeCanvas?: (canvas: HTMLCanvasElement) => Promise<Uint8Array>;
  encodeImagesToPdf: (images: Uint8Array[]) => Promise<Uint8Array>;
}

export async function buildHighlightedDiffPdf({
  prevHandle,
  refHandle,
  tolerance,
  targetWidth = 1200,
  onProgress,
  encodeCanvas = canvasToImageBytes,
  encodeImagesToPdf,
}: BuildHighlightedDiffPdfOptions): Promise<Uint8Array> {
  const totalPages = refHandle.numPages;
  if (totalPages <= 0) {
    throw new Error('Reference PDF has no pages to export.');
  }

  const pageImages: Uint8Array[] = [];
  for (let page = 1; page <= totalPages; page++) {
    onProgress?.({
      current: page,
      total: totalPages,
      stage: `Rendering highlighted page ${page} of ${totalPages}...`,
    });
    const refRes = await refHandle.renderPage(page, targetWidth);
    const prevRes =
      page <= prevHandle.numPages ? await prevHandle.renderPage(page, targetWidth) : null;
    const normalized = normalizePageBuffers(prevRes?.buffer ?? null, refRes.buffer);
    const visualDiff = computePageVisualDiff(prevRes?.buffer ?? null, refRes.buffer, tolerance);

    const canvas = document.createElement('canvas');
    drawDiffBufferToCanvas(
      canvas,
      visualDiff.unifiedOverlay,
      visualDiff.width,
      visualDiff.height,
      visualDiff.regions,
      'unified',
      true,
      normalized.refData,
    );
    pageImages.push(await encodeCanvas(canvas));
  }

  onProgress?.({
    current: totalPages,
    total: totalPages,
    stage: 'Building highlighted PDF...',
  });
  return encodeImagesToPdf(pageImages);
}
