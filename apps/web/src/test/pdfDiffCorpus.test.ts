// @vitest-environment node
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  computePageVisualDiff,
  extractWordTokensFromTextItems,
  type DiffRegion,
  type PageWordToken,
  type PositionedTextItem,
  type RgbaPageBuffer,
} from '../tools/pdf-diff/pdfDiffEngine';

interface ManifestEntry {
  id: string;
  pathway: string;
  category: string;
  expectStatus: 'identical' | 'changed';
  expectedStrategy: 'hybrid' | 'visual';
  maxChangePercent: number;
  expectedChangedTexts: string[];
  unchangedAnchorTexts: string[];
  checkBottomDiagramClean?: boolean;
}

const FIXTURES_DIR = resolve(__dirname, './fixtures/pdf-diff');
const RENDER_WIDTH_PX = 900;

interface NodeCanvasLike {
  width: number;
  height: number;
  getContext: (type: '2d', opts?: { willReadFrequently?: boolean }) => {
    fillStyle: string;
    fillRect: (x: number, y: number, w: number, h: number) => void;
    getImageData: (x: number, y: number, w: number, h: number) => { data: Uint8ClampedArray };
  };
}

interface PdfJsLegacyModule {
  Util: { transform: (m1: number[], m2: number[]) => number[] };
  getDocument: (src: { data: Uint8Array; disableFontFace?: boolean; standardFontDataUrl?: string }) => {
    promise: Promise<{
      numPages: number;
      getPage: (n: number) => Promise<{
        getViewport: (opts: { scale: number }) => {
          width: number;
          height: number;
          scale: number;
          transform: number[];
        };
        render: (opts: {
          canvas: NodeCanvasLike;
          canvasContext: ReturnType<NodeCanvasLike['getContext']>;
          viewport: { width: number; height: number; scale: number; transform: number[] };
        }) => { promise: Promise<void> };
        getTextContent: () => Promise<{
          items: Array<Record<string, unknown>>;
        }>;
      }>;
    }>;
    destroy: () => Promise<void>;
  };
}

let pdfjsCache: {
  pdfjs: PdfJsLegacyModule;
  createCanvas: (w: number, h: number) => NodeCanvasLike;
  standardFontDataUrl: string;
} | null = null;

async function getPdfRuntime() {
  if (pdfjsCache) return pdfjsCache;
  const req = createRequire(import.meta.url);
  const pdfjsPath = req.resolve('pdfjs-dist/legacy/build/pdf.mjs');
  const pdfjsDir = resolve(pdfjsPath, '../..');
  const standardFontDataUrl = pathToFileURL(resolve(pdfjsDir, 'standard_fonts') + '/').href;
  const pdfjs = (await import(pathToFileURL(pdfjsPath).href)) as PdfJsLegacyModule;
  const canvasPkgPath = req.resolve('@napi-rs/canvas', {
    paths: [process.cwd(), pdfjsDir],
  });
  const canvasMod = (await import(pathToFileURL(canvasPkgPath).href)) as {
    createCanvas: (w: number, h: number) => NodeCanvasLike;
  };
  pdfjsCache = { pdfjs, createCanvas: canvasMod.createCanvas, standardFontDataUrl };
  return pdfjsCache;
}

async function renderPageInNode(pdfBytes: Uint8Array, pageNumber = 1): Promise<{
  buffer: RgbaPageBuffer;
  tokens: PageWordToken[];
}> {
  const { pdfjs, createCanvas, standardFontDataUrl } = await getPdfRuntime();
  const copy = new Uint8Array(pdfBytes.byteLength);
  copy.set(pdfBytes);
  const task = pdfjs.getDocument({
    data: copy,
    disableFontFace: true,
    standardFontDataUrl,
  });
  try {
    const doc = await task.promise;
    const page = await doc.getPage(pageNumber);
    const baseViewport = page.getViewport({ scale: 1 });
    const scale = Math.min(2.5, Math.max(0.25, RENDER_WIDTH_PX / Math.max(1, baseViewport.width)));
    const viewport = page.getViewport({ scale });
    const width = Math.max(1, Math.round(viewport.width));
    const height = Math.max(1, Math.round(viewport.height));

    const canvas = createCanvas(width, height);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);

    await page.render({ canvas, canvasContext: ctx, viewport }).promise;
    const imgData = ctx.getImageData(0, 0, width, height);

    const textContent = await page.getTextContent();
    const positionedItems: PositionedTextItem[] = [];
    for (const raw of textContent.items) {
      if (typeof raw.str !== 'string') continue;
      positionedItems.push({
        str: raw.str,
        transform: Array.isArray(raw.transform) ? (raw.transform as number[]) : [1, 0, 0, 1, 0, 0],
        width: Number(raw.width ?? 0),
        height: Number(raw.height ?? 0),
        hasEOL: Boolean(raw.hasEOL),
      });
    }

    const tokens = extractWordTokensFromTextItems(
      positionedItems,
      viewport.transform,
      scale,
      pdfjs.Util.transform,
    );

    return {
      buffer: { width, height, data: new Uint8ClampedArray(imgData.data) },
      tokens,
    };
  } finally {
    await task.destroy();
  }
}

function rectsOverlap(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
  shrink = 0,
): boolean {
  const ax1 = a.x + shrink;
  const ay1 = a.y + shrink;
  const ax2 = a.x + a.width - shrink;
  const ay2 = a.y + a.height - shrink;
  const bx1 = b.x;
  const by1 = b.y;
  const bx2 = b.x + b.width;
  const by2 = b.y + b.height;
  return ax1 < bx2 && ax2 > bx1 && ay1 < by2 && ay2 > by1;
}

function regionCoversToken(regions: DiffRegion[], token: PageWordToken): boolean {
  return regions.some((r) => rectsOverlap(token, r, 1));
}

describe('PDF Diff real-world corpus verification (14 pairs across 8 pathways)', () => {
  const manifest = JSON.parse(
    readFileSync(resolve(FIXTURES_DIR, 'manifest.json'), 'utf8'),
  ) as ManifestEntry[];

  it('contains at least 10 generated real PDF fixture pairs', () => {
    expect(manifest.length).toBeGreaterThanOrEqual(10);
  });

  for (const entry of manifest) {
    it(`${entry.id} (${entry.pathway}) produces fine-grained accurate diff`, async () => {
      const prevBytes = new Uint8Array(readFileSync(resolve(FIXTURES_DIR, entry.id, 'prev.pdf')));
      const refBytes = new Uint8Array(readFileSync(resolve(FIXTURES_DIR, entry.id, 'ref.pdf')));

      const [prevPage, refPage] = await Promise.all([
        renderPageInNode(prevBytes, 1),
        renderPageInNode(refBytes, 1),
      ]);

      const diff = computePageVisualDiff(prevPage.buffer, refPage.buffer, 24, {
        prevTokens: prevPage.tokens,
        refTokens: refPage.tokens,
      });

      const missedChanged: string[] = [];
      for (const expectedWord of entry.expectedChangedTexts) {
        const needle = expectedWord.toLowerCase();
        const matchingTokens = refPage.tokens.filter((t) =>
          t.norm.toLowerCase().includes(needle),
        );
        if (matchingTokens.length === 0) {
          missedChanged.push(`${expectedWord} (not found in ref tokens)`);
        } else if (!matchingTokens.some((tok) => regionCoversToken(diff.regions, tok))) {
          missedChanged.push(expectedWord);
        }
      }

      const falsePositives: string[] = [];
      for (const anchorWord of entry.unchangedAnchorTexts) {
        const needle = anchorWord.toLowerCase();
        const matchingTokens = refPage.tokens.filter((t) =>
          t.norm.toLowerCase().includes(needle),
        );
        for (const tok of matchingTokens) {
          if (regionCoversToken(diff.regions, tok)) {
            falsePositives.push(`${anchorWord}@"${tok.text}"`);
          }
        }
      }

      // Diagnostic summary for inspecting tightness across every pathway
      console.info(
        `[corpus] ${entry.id.padEnd(31)} | ${entry.pathway.padEnd(16)} | ${diff.strategy.padEnd(6)} | status=${diff.status.padEnd(9)} | regions=${String(diff.regions.length).padStart(3)} | area=${diff.changePercent.toFixed(2).padStart(5)}% (max ${entry.maxChangePercent.toFixed(1)}%) | missed=${missedChanged.length} | fp=${falsePositives.length}`,
      );

      expect(diff.status).toBe(entry.expectStatus);
      expect(diff.strategy).toBe(entry.expectedStrategy);
      expect(diff.regions.every((r) => r.kind !== 'removed')).toBe(true);

      if (entry.expectStatus === 'identical') {
        expect(diff.regions).toHaveLength(0);
        expect(diff.changePercent).toBe(0);
      } else {
        expect(diff.regions.length).toBeGreaterThan(0);
        expect(diff.changePercent).toBeLessThanOrEqual(entry.maxChangePercent);
      }

      expect(missedChanged).toEqual([]);
      expect(falsePositives).toEqual([]);

      if (entry.checkBottomDiagramClean) {
        // In 11-fpdf-new-image-shift, the original unchanged diagram sits in the lower half (~420px+)
        const bottomHits = diff.regions.filter((r) => r.y + r.height > refPage.buffer.height * 0.42);
        expect(bottomHits).toEqual([]);
      }
    }, 30_000);
  }
});
