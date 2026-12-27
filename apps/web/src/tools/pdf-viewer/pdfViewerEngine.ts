import {
  GlobalWorkerOptions,
  PasswordResponses,
  TextLayer,
  getDocument,
  type PDFDocumentProxy,
} from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

export const ZOOM_MIN = 0.1;
export const ZOOM_MAX = 3;
export const ZOOM_STEP = 0.25;
export const ZOOM_LEVELS = [
  0.1, 0.15, 0.2, 0.25, 0.33, 0.4, 0.5, 0.67, 0.75, 0.9, 1, 1.25, 1.5, 1.75, 2, 2.5, 3,
] as const;

export interface PdfMetadata {
  title?: string;
  author?: string;
  subject?: string;
  creator?: string;
  producer?: string;
  pageCount: number;
}

export interface PdfSearchMatch {
  page: number;
  count: number;
  snippet: string;
}

export interface PdfOutlineItem {
  title: string;
  page: number | null;
  items: PdfOutlineItem[];
}

export interface PdfRenderTaskHandle {
  promise: Promise<{ width: number; height: number }>;
  cancel: () => void;
}

export interface PdfRenderPageOptions {
  pageNumber: number;
  canvas: HTMLCanvasElement;
  textLayerContainer?: HTMLDivElement | null;
  scale: number;
  rotation: number;
  dpr?: number;
}

export interface PdfViewerDocument {
  numPages: number;
  metadata: PdfMetadata;
  getPageSize: (pageNumber: number) => Promise<{ width: number; height: number }>;
  renderPageToCanvas: (opts: PdfRenderPageOptions) => PdfRenderTaskHandle;
  getPageText: (pageNumber: number) => Promise<string>;
  getOutline: () => Promise<PdfOutlineItem[]>;
  destroy: () => Promise<void>;
}

export function clampZoom(scale: number): number {
  if (!Number.isFinite(scale) || scale <= 0) return 1;
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(scale * 100) / 100));
}

export function stepZoomIn(scale: number): number {
  const current = clampZoom(scale);
  for (const level of ZOOM_LEVELS) {
    if (level > current + 0.005) return level;
  }
  return ZOOM_MAX;
}

export function stepZoomOut(scale: number): number {
  const current = clampZoom(scale);
  for (let i = ZOOM_LEVELS.length - 1; i >= 0; i--) {
    if (ZOOM_LEVELS[i] < current - 0.005) return ZOOM_LEVELS[i];
  }
  return ZOOM_MIN;
}

export function computeFitWidthScale(
  pageWidthPt: number,
  containerWidthPx: number,
  paddingPx = 32,
): number {
  if (
    !Number.isFinite(pageWidthPt) ||
    pageWidthPt <= 0 ||
    !Number.isFinite(containerWidthPx) ||
    containerWidthPx <= 0
  ) {
    return 1;
  }
  const available = Math.max(64, containerWidthPx - paddingPx);
  const floored = Math.floor((available / pageWidthPt) * 100) / 100;
  return clampZoom(floored);
}

export function computeFitPageScale(
  pageWidthPt: number,
  pageHeightPt: number,
  containerWidthPx: number,
  containerHeightPx: number,
  paddingX = 24,
  paddingY = 24,
): number {
  if (
    !Number.isFinite(pageWidthPt) ||
    pageWidthPt <= 0 ||
    !Number.isFinite(pageHeightPt) ||
    pageHeightPt <= 0 ||
    !Number.isFinite(containerWidthPx) ||
    containerWidthPx <= 0 ||
    !Number.isFinite(containerHeightPx) ||
    containerHeightPx <= 0
  ) {
    return 1;
  }
  const availW = Math.max(64, containerWidthPx - paddingX);
  const availH = Math.max(64, containerHeightPx - paddingY);
  const floored = Math.floor(Math.min(availW / pageWidthPt, availH / pageHeightPt) * 100) / 100;
  return clampZoom(floored);
}

export function isPasswordRequiredError(err: unknown): 'needed' | 'incorrect' | null {
  if (typeof err !== 'object' || err === null) return null;
  const candidate = err as { name?: unknown; code?: unknown };
  if (candidate.name !== 'PasswordException') return null;
  if (candidate.code === PasswordResponses.INCORRECT_PASSWORD) {
    return 'incorrect';
  }
  if (candidate.code === PasswordResponses.NEED_PASSWORD) {
    return 'needed';
  }
  return 'needed';
}

export function searchPageTexts(pageTexts: string[], query: string): PdfSearchMatch[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];

  const matches: PdfSearchMatch[] = [];
  for (let i = 0; i < pageTexts.length; i++) {
    const raw = pageTexts[i] ?? '';
    if (!raw) continue;
    const hay = raw.toLowerCase();
    let idx = hay.indexOf(needle);
    if (idx === -1) continue;

    const firstIdx = idx;
    let count = 0;
    while (idx !== -1) {
      count++;
      idx = hay.indexOf(needle, idx + needle.length);
    }

    const halfContext = Math.max(20, Math.floor((90 - needle.length) / 2));
    const start = Math.max(0, firstIdx - halfContext);
    const end = Math.min(raw.length, firstIdx + needle.length + halfContext);
    const slice = raw.slice(start, end).replace(/\s+/g, ' ').trim();
    const prefix = start > 0 ? '…' : '';
    const suffix = end < raw.length ? '…' : '';
    matches.push({
      page: i + 1,
      count,
      snippet: `${prefix}${slice}${suffix}`,
    });
  }

  return matches;
}

export function highlightSearchMatchesInTextLayer(
  container: HTMLElement | null,
  query: string,
): void {
  if (!container) return;
  const spans = container.querySelectorAll('span');
  const needle = query.trim().toLowerCase();
  for (const span of spans) {
    if (!needle) {
      span.classList.remove('ogun-pdf-search-hit');
      continue;
    }
    const text = (span.textContent ?? '').toLowerCase();
    if (text.includes(needle)) {
      span.classList.add('ogun-pdf-search-hit');
    } else {
      span.classList.remove('ogun-pdf-search-hit');
    }
  }
}

function asOptionalString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function extractTextFromItems(items: Array<unknown>): string {
  const parts: string[] = [];
  for (const item of items) {
    if (typeof item !== 'object' || item === null || !('str' in item)) continue;
    const str = (item as { str?: unknown; hasEOL?: unknown }).str;
    if (typeof str !== 'string') continue;
    parts.push(str);
    parts.push((item as { hasEOL?: unknown }).hasEOL ? '\n' : ' ');
  }
  return parts.join('').replace(/[ \t]+/g, ' ').replace(/\n /g, '\n').trim();
}

interface RawOutlineNode {
  title?: string;
  dest?: string | Array<unknown> | null;
  items?: RawOutlineNode[];
}

async function resolveOutlineDestPage(
  pdfDoc: PDFDocumentProxy,
  dest: string | Array<unknown> | null | undefined,
): Promise<number | null> {
  if (!dest) return null;
  try {
    const resolved = typeof dest === 'string' ? await pdfDoc.getDestination(dest) : dest;
    if (!Array.isArray(resolved) || resolved.length === 0) return null;
    const ref = resolved[0];
    if (typeof ref === 'number' && Number.isInteger(ref)) {
      const page = ref + 1;
      return page >= 1 && page <= pdfDoc.numPages ? page : null;
    }
    if (ref && typeof ref === 'object') {
      const index = await pdfDoc.getPageIndex(ref as Parameters<PDFDocumentProxy['getPageIndex']>[0]);
      const page = index + 1;
      return page >= 1 && page <= pdfDoc.numPages ? page : null;
    }
    return null;
  } catch {
    return null;
  }
}

const MAX_OUTLINE_DEPTH = 16;
const MAX_OUTLINE_ITEMS = 2000;
const MAX_CANVAS_SIDE = 4096;
const MAX_CANVAS_PIXELS = 16_777_216;

async function resolveOutlineNodes(
  pdfDoc: PDFDocumentProxy,
  nodes: RawOutlineNode[],
  depth = 0,
  budget: { count: number } = { count: 0 },
): Promise<PdfOutlineItem[]> {
  if (depth >= MAX_OUTLINE_DEPTH || budget.count >= MAX_OUTLINE_ITEMS) {
    return [];
  }
  const out: PdfOutlineItem[] = [];
  for (const node of nodes) {
    if (budget.count >= MAX_OUTLINE_ITEMS) break;
    budget.count += 1;
    const title = (node.title ?? '').trim() || 'Untitled section';
    const page = await resolveOutlineDestPage(pdfDoc, node.dest);
    const items =
      Array.isArray(node.items) && node.items.length > 0
        ? await resolveOutlineNodes(pdfDoc, node.items, depth + 1, budget)
        : [];
    out.push({ title, page, items });
  }
  return out;
}

export async function openPdfDocument(
  bytes: Uint8Array,
  password?: string,
): Promise<PdfViewerDocument> {
  GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

  // Always copy caller buffer so PDF.js worker transfer cannot detach file.bytes
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);

  const loadingTask = getDocument({ data: copy, password, enableXfa: false });
  const pdfDoc = await loadingTask.promise;

  let metadata: PdfMetadata = { pageCount: pdfDoc.numPages };
  try {
    const rawMeta = await pdfDoc.getMetadata();
    const info = (rawMeta?.info ?? {}) as Record<string, unknown>;
    metadata = {
      title: asOptionalString(info.Title),
      author: asOptionalString(info.Author),
      subject: asOptionalString(info.Subject),
      creator: asOptionalString(info.Creator),
      producer: asOptionalString(info.Producer),
      pageCount: pdfDoc.numPages,
    };
  } catch {
    // Keep minimal metadata when PDF info dictionary is missing or malformed
  }

  const sizeCache = new Map<number, { width: number; height: number }>();
  const textCache = new Map<number, string>();
  let outlineCache: PdfOutlineItem[] | null = null;

  const clampPage = (pageNumber: number) => Math.max(1, Math.min(pdfDoc.numPages, pageNumber));

  return {
    numPages: pdfDoc.numPages,
    metadata,

    async getPageSize(pageNumber: number) {
      const safePage = clampPage(pageNumber);
      const cached = sizeCache.get(safePage);
      if (cached) return cached;
      const page = await pdfDoc.getPage(safePage);
      const vp = page.getViewport({ scale: 1 });
      const size = { width: Math.max(1, vp.width), height: Math.max(1, vp.height) };
      sizeCache.set(safePage, size);
      return size;
    },

    renderPageToCanvas({
      pageNumber,
      canvas,
      textLayerContainer,
      scale,
      rotation,
      dpr,
    }: PdfRenderPageOptions): PdfRenderTaskHandle {
      let cancelled = false;
      let renderTask: ReturnType<Awaited<ReturnType<PDFDocumentProxy['getPage']>>['render']> | null =
        null;
      let textLayer: TextLayer | null = null;

      const promise = (async () => {
        const safePage = clampPage(pageNumber);
        const page = await pdfDoc.getPage(safePage);
        if (cancelled) return { width: 0, height: 0 };

        const totalRotation = (((page.rotate ?? 0) + rotation) % 360 + 360) % 360;
        const viewport = page.getViewport({ scale, rotation: totalRotation });
        const rawDpr =
          dpr ?? (typeof window !== 'undefined' && window.devicePixelRatio ? window.devicePixelRatio : 1);
        let outputScale = Math.min(Math.max(rawDpr || 1, 1), 2.5);

        const cssW = Math.max(1, Math.floor(viewport.width));
        const cssH = Math.max(1, Math.floor(viewport.height));
        const maxSideScale = Math.min(
          MAX_CANVAS_SIDE / Math.max(1, viewport.width),
          MAX_CANVAS_SIDE / Math.max(1, viewport.height),
        );
        const maxAreaScale = Math.sqrt(
          MAX_CANVAS_PIXELS / Math.max(1, viewport.width * viewport.height),
        );
        outputScale = Math.max(0.1, Math.min(outputScale, maxSideScale, maxAreaScale));
        canvas.width = Math.max(1, Math.min(MAX_CANVAS_SIDE, Math.floor(viewport.width * outputScale)));
        canvas.height = Math.max(1, Math.min(MAX_CANVAS_SIDE, Math.floor(viewport.height * outputScale)));
        canvas.style.width = `${cssW}px`;
        canvas.style.height = `${cssH}px`;

        const ctx = canvas.getContext('2d');
        if (!ctx) {
          throw new Error('Could not acquire 2D canvas context for PDF rendering.');
        }
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.restore();

        renderTask = page.render({
          canvas,
          canvasContext: ctx,
          viewport,
          transform: outputScale !== 1 ? [outputScale, 0, 0, outputScale, 0, 0] : undefined,
        });
        await renderTask.promise;
        if (cancelled) return { width: cssW, height: cssH };

        if (textLayerContainer) {
          textLayerContainer.replaceChildren();
          textLayerContainer.style.setProperty('--total-scale-factor', String(viewport.scale));
          textLayerContainer.style.width = `${cssW}px`;
          textLayerContainer.style.height = `${cssH}px`;

          const textContent = await page.getTextContent();
          if (!cancelled) {
            textLayer = new TextLayer({
              textContentSource: textContent,
              container: textLayerContainer,
              viewport,
            });
            await textLayer.render();
          }
        }

        return { width: cssW, height: cssH };
      })();

      return {
        promise,
        cancel() {
          cancelled = true;
          try {
            renderTask?.cancel();
          } catch {
            // Ignore already-completed render tasks
          }
          try {
            textLayer?.cancel();
          } catch {
            // Ignore already-completed text layers
          }
        },
      };
    },

    async getPageText(pageNumber: number) {
      const safePage = clampPage(pageNumber);
      const cached = textCache.get(safePage);
      if (cached !== undefined) return cached;
      const page = await pdfDoc.getPage(safePage);
      const content = await page.getTextContent();
      const text = extractTextFromItems(content.items);
      textCache.set(safePage, text);
      return text;
    },

    async getOutline() {
      if (outlineCache !== null) return outlineCache;
      try {
        const raw = (await pdfDoc.getOutline()) as RawOutlineNode[] | null;
        outlineCache = raw && raw.length > 0 ? await resolveOutlineNodes(pdfDoc, raw) : [];
      } catch {
        outlineCache = [];
      }
      return outlineCache;
    },

    async destroy() {
      sizeCache.clear();
      textCache.clear();
      outlineCache = null;
      await loadingTask.destroy();
    },
  };
}
