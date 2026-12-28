import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider } from '../components/ui';
import { engines } from '../engines';
import * as platform from '../platform';
import { detectFilesPayload } from '../platform/smartDetect';
import PdfDiffTool from '../tools/pdf-diff';
import * as pdfDiffEngine from '../tools/pdf-diff/pdfDiffEngine';
import * as pdfViewerEngine from '../tools/pdf-viewer/pdfViewerEngine';
import type { PdfViewerDocument } from '../tools/pdf-viewer/pdfViewerEngine';
import {
  buildHighlightedDiffFilename,
  buildHighlightedDiffPdf,
  computePageVisualDiff,
  extractLinesFromTextItems,
  generateHighlightedDiffResult,
  joinDiffPageTexts,
  normalizePageBuffers,
  type HighlightedDiffResult,
  type LoadedPdfHandle,
  type RgbaPageBuffer,
} from '../tools/pdf-diff/pdfDiffEngine';
import { getRegisteredStepOutput } from '../workflows/session';

function createSolidBuffer(
  width: number,
  height: number,
  fill: [number, number, number, number] = [255, 255, 255, 255],
  overrides: Array<{ x: number; y: number; rgba: [number, number, number, number] }> = [],
): RgbaPageBuffer {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    data[i * 4] = fill[0];
    data[i * 4 + 1] = fill[1];
    data[i * 4 + 2] = fill[2];
    data[i * 4 + 3] = fill[3];
  }
  for (const { x, y, rgba } of overrides) {
    const idx = (y * width + x) * 4;
    data[idx] = rgba[0];
    data[idx + 1] = rgba[1];
    data[idx + 2] = rgba[2];
    data[idx + 3] = rgba[3];
  }
  return { width, height, data };
}

function getPixel(buf: Uint8ClampedArray, width: number, x: number, y: number): [number, number, number, number] {
  const idx = (y * width + x) * 4;
  return [buf[idx], buf[idx + 1], buf[idx + 2], buf[idx + 3]];
}

function makeMockPdfFile(name: string): File {
  const bytes = new TextEncoder().encode(`%PDF-1.7\n% ${name}`);
  const file = new File([bytes], name, { type: 'application/pdf' });
  Object.defineProperty(file, 'arrayBuffer', {
    value: async () => bytes.buffer.slice(0),
  });
  return file;
}

function installMockMatchMedia(initialMatches: boolean): void {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: vi.fn().mockImplementation((query: string) => {
      const isWidthQuery = query.includes('min-width');
      return {
        get matches() {
          return isWidthQuery ? initialMatches : false;
        },
        media: query,
        onchange: null,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => true,
      };
    }),
  });
}

describe('pdfDiffEngine pure helpers', () => {
  it('groups PDF text items into top-to-bottom lines with spacing', () => {
    const text = extractLinesFromTextItems([
      { str: 'World', x: 45, y: 100, width: 30, height: 10 },
      { str: 'Hello', x: 10, y: 100, width: 25, height: 10 },
      { str: 'Footer', x: 10, y: 20, width: 35, height: 10 },
      { str: '   ', x: 10, y: 60, width: 10, height: 10 },
    ]);
    expect(text).toBe('Hello World\nFooter');
  });

  it('pads mismatched page buffers with white pixels', () => {
    const small = createSolidBuffer(2, 2, [0, 0, 0, 255]);
    const tall = createSolidBuffer(3, 4, [200, 200, 200, 255]);
    const norm = normalizePageBuffers(small, tall);
    expect(norm.width).toBe(3);
    expect(norm.height).toBe(4);
    expect(getPixel(norm.prevData, 3, 0, 0)).toEqual([0, 0, 0, 255]);
    expect(getPixel(norm.prevData, 3, 2, 3)).toEqual([255, 255, 255, 255]);
    expect(getPixel(norm.refData, 3, 2, 3)).toEqual([200, 200, 200, 255]);
  });

  it('highlights only added and modified pixels while omitting visual removal noise and respecting tolerance', () => {
    const identicalA = createSolidBuffer(4, 4);
    const identicalB = createSolidBuffer(4, 4);
    const identicalDiff = computePageVisualDiff(identicalA, identicalB, 24);
    expect(identicalDiff.status).toBe('identical');
    expect(identicalDiff.changedPixels).toBe(0);
    expect(identicalDiff.regions).toHaveLength(0);

    // Tolerance filter ignores subtle noise
    const noisy = createSolidBuffer(4, 4, [245, 245, 245, 255]);
    expect(computePageVisualDiff(identicalA, noisy, 24).status).toBe('identical');

    // Mixed page: (0,0)-(1,1) removed ink, (3,0)-(4,1) added ink, (6,0)-(7,1) modified dark colors
    // Using 2x2 blocks so pixelmatch's anti-aliasing filter (includeAA: false) treats them as real shapes
    const prev = createSolidBuffer(8, 4, [255, 255, 255, 255], [
      { x: 0, y: 0, rgba: [0, 0, 0, 255] },
      { x: 1, y: 0, rgba: [0, 0, 0, 255] },
      { x: 0, y: 1, rgba: [0, 0, 0, 255] },
      { x: 1, y: 1, rgba: [0, 0, 0, 255] },
      { x: 6, y: 0, rgba: [20, 20, 180, 255] },
      { x: 7, y: 0, rgba: [20, 20, 180, 255] },
      { x: 6, y: 1, rgba: [20, 20, 180, 255] },
      { x: 7, y: 1, rgba: [20, 20, 180, 255] },
    ]);
    const ref = createSolidBuffer(8, 4, [255, 255, 255, 255], [
      { x: 3, y: 0, rgba: [0, 0, 0, 255] },
      { x: 4, y: 0, rgba: [0, 0, 0, 255] },
      { x: 3, y: 1, rgba: [0, 0, 0, 255] },
      { x: 4, y: 1, rgba: [0, 0, 0, 255] },
      { x: 6, y: 0, rgba: [180, 20, 20, 255] },
      { x: 7, y: 0, rgba: [180, 20, 20, 255] },
      { x: 6, y: 1, rgba: [180, 20, 20, 255] },
      { x: 7, y: 1, rgba: [180, 20, 20, 255] },
    ]);
    const diff = computePageVisualDiff(prev, ref, 24);
    expect(diff.status).toBe('changed');
    expect(diff.removedPixels).toBe(4);
    expect(diff.addedPixels).toBe(4);
    expect(diff.modifiedPixels).toBe(4);
    expect(diff.regions.length).toBeGreaterThan(0);
    expect(diff.regions.every((r) => r.kind !== 'removed')).toBe(true);

    // Removed pixel (0,0) stays completely clean (no red tint or ghost ink)
    expect(getPixel(diff.previousHighlighted, 8, 0, 0)).toEqual([0, 0, 0, 255]);
    expect(getPixel(diff.unifiedOverlay, 8, 0, 0)).toEqual([255, 255, 255, 255]);

    // Added pixel (3,0) renders green tint on unifiedOverlay and referenceHighlighted
    const [ur1, ug1, ub1] = getPixel(diff.unifiedOverlay, 8, 3, 0);
    expect(ug1).toBeGreaterThan(ur1);
    expect(ug1).toBeGreaterThan(ub1);
    const [rr1, rg1, rb1] = getPixel(diff.referenceHighlighted, 8, 3, 0);
    expect(rg1).toBeGreaterThan(rr1);
    expect(rg1).toBeGreaterThan(rb1);

    // Modified pixel (6,0) blends amber (217, 119, 6) across unified/reference/previous
    const [ur2, ug2, ub2] = getPixel(diff.unifiedOverlay, 8, 6, 0);
    expect(ur2).toBeGreaterThan(ub2);
    expect(ug2).toBeGreaterThan(ub2);
    const [rr2, rg2, rb2] = getPixel(diff.referenceHighlighted, 8, 6, 0);
    expect(rr2).toBeGreaterThan(rb2);
    expect(rg2).toBeGreaterThan(rb2);
    const [pr2, pg2, pb2] = getPixel(diff.previousHighlighted, 8, 6, 0);
    // prev base is [20, 20, 180]; amber tint increases R & G and decreases B
    expect(pr2).toBeGreaterThan(20);
    expect(pg2).toBeGreaterThan(20);
    expect(pb2).toBeLessThan(180);

    // Whole added/removed pages
    const addedPage = computePageVisualDiff(null, ref, 24);
    expect(addedPage.status).toBe('added');
    expect(addedPage.changePercent).toBe(100);

    const removedPage = computePageVisualDiff(prev, null, 24);
    expect(removedPage.status).toBe('removed');
    expect(removedPage.changePercent).toBe(100);
    expect(removedPage.regions).toHaveLength(0);
    expect(getPixel(removedPage.unifiedOverlay, 8, 0, 0)).toEqual([0, 0, 0, 255]);
  });

  it('builds highlighted PDF filename and exports all reference pages with progress callbacks', async () => {
    expect(buildHighlightedDiffFilename('contract-v2.pdf')).toBe('contract-v2_diff.pdf');
    expect(buildHighlightedDiffFilename('dir/REPORT.PDF')).toBe('REPORT_diff.pdf');
    expect(buildHighlightedDiffFilename(undefined)).toBe('reference_diff.pdf');

    const prevHandle: LoadedPdfHandle = {
      numPages: 1,
      renderPage: vi.fn(async () => ({
        buffer: createSolidBuffer(4, 4, [255, 255, 255, 255]),
        text: 'p1',
      })),
      destroy: vi.fn(async () => {}),
    };
    const refHandle: LoadedPdfHandle = {
      numPages: 2,
      renderPage: vi.fn(async (page: number) => ({
        buffer: createSolidBuffer(
          4,
          4,
          [255, 255, 255, 255],
          page === 1 ? [{ x: 1, y: 0, rgba: [0, 0, 0, 255] }] : [],
        ),
        text: `p${page}`,
      })),
      destroy: vi.fn(async () => {}),
    };

    const progressStages: string[] = [];
    const fakePdf = new Uint8Array([0x25, 0x50, 0x44, 0x46]);
    const encodeImagesToPdf = vi.fn(async (images: Uint8Array[]) => {
      expect(images).toHaveLength(2);
      return fakePdf;
    });

    const out = await buildHighlightedDiffPdf({
      prevHandle,
      refHandle,
      tolerance: 24,
      onProgress: (p) => progressStages.push(p.stage),
      encodeCanvas: async () => new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
      encodeImagesToPdf,
    });

    expect(out).toBe(fakePdf);
    expect(encodeImagesToPdf).toHaveBeenCalledTimes(1);
    expect(progressStages).toEqual([
      'Rendering highlighted page 1 of 2...',
      'Rendering highlighted page 2 of 2...',
      'Building highlighted PDF...',
    ]);
  });

  it('generates multi-page diff stats, captures trailing removed page text, and omits removed pages from PDF output', async () => {
    expect(
      joinDiffPageTexts(
        [{ page: 1, status: 'identical', changePercent: 0, regionCount: 0, prevText: 'Only page', refText: '' }],
        'prevText',
      ),
    ).toBe('Only page');
    expect(
      joinDiffPageTexts(
        [
          { page: 1, status: 'changed', changePercent: 5, regionCount: 1, prevText: 'First', refText: '' },
          { page: 2, status: 'identical', changePercent: 0, regionCount: 0, prevText: '   ', refText: '' },
          { page: 3, status: 'removed', changePercent: 100, regionCount: 0, prevText: 'Third', refText: '' },
        ],
        'prevText',
      ),
    ).toBe('--- Page 1 ---\nFirst\n\n--- Page 3 ---\nThird');

    const block = [
      { x: 0, y: 0, rgba: [0, 0, 0, 255] as [number, number, number, number] },
      { x: 1, y: 0, rgba: [0, 0, 0, 255] as [number, number, number, number] },
      { x: 0, y: 1, rgba: [0, 0, 0, 255] as [number, number, number, number] },
      { x: 1, y: 1, rgba: [0, 0, 0, 255] as [number, number, number, number] },
    ];
    const prevHandle: LoadedPdfHandle = {
      numPages: 3,
      renderPage: vi.fn(async (page: number) => ({
        buffer: createSolidBuffer(4, 4),
        text: `Prev page ${page}`,
      })),
      destroy: vi.fn(async () => {}),
    };
    const refHandle: LoadedPdfHandle = {
      numPages: 2,
      renderPage: vi.fn(async (page: number) => ({
        buffer: createSolidBuffer(4, 4, [255, 255, 255, 255], page === 2 ? block : []),
        text: `Ref page ${page}`,
        pageWidthPt: 612,
        pageHeightPt: 792,
      })),
      destroy: vi.fn(async () => {}),
    };

    const fakePdf = new Uint8Array([0x25, 0x50, 0x44, 0x46]);
    const encodeImagesToPdf = vi.fn(
      async (images: Uint8Array[], pageSizesPt?: Array<[number, number]>) => {
        expect(images).toHaveLength(2);
        expect(pageSizesPt).toEqual([
          [612, 792],
          [612, 792],
        ]);
        return fakePdf;
      },
    );

    const result = await generateHighlightedDiffResult({
      prevHandle,
      refHandle,
      tolerance: 24,
      encodeCanvas: async () => new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
      encodeImagesToPdf,
    });

    expect(result.pdfBytes).toBe(fakePdf);
    expect(result.pageCount).toBe(2);
    expect(result.totalComparedPages).toBe(3);
    expect(result.changedPages).toBe(2);
    expect(result.pages.map((p) => p.status)).toEqual(['identical', 'changed', 'removed']);
    expect(result.prevFullText).toBe(
      '--- Page 1 ---\nPrev page 1\n\n--- Page 2 ---\nPrev page 2\n\n--- Page 3 ---\nPrev page 3',
    );
    expect(result.refFullText).toBe('--- Page 1 ---\nRef page 1\n\n--- Page 2 ---\nRef page 2');
    expect(encodeImagesToPdf).toHaveBeenCalledTimes(1);
    expect(prevHandle.renderPage).toHaveBeenLastCalledWith(3, 320);
  });

  it('suggests pdf-diff in smart detection when dropping 2 PDFs', () => {
    const pdfA = {
      name: 'v1.pdf',
      size: 16,
      type: 'application/pdf',
      bytes: new TextEncoder().encode('%PDF-1.7 a'),
    };
    const pdfB = {
      name: 'v2.pdf',
      size: 16,
      type: 'application/pdf',
      bytes: new TextEncoder().encode('%PDF-1.7 b'),
    };
    const res = detectFilesPayload([pdfA, pdfB]);
    expect(res.suggestions.map((s) => s.toolId)).toContain('pdf-diff');
  });
});

describe('PdfDiffTool direct generation & text summary', () => {
  const originalMatchMedia = window.matchMedia;

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: originalMatchMedia,
    });
  });

  function setupMockDocs(opts?: { prevText?: string; refText?: string; fakePdf?: Uint8Array }) {
    const fakePdf = opts?.fakePdf ?? new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]);
    const prevText = opts?.prevText ?? 'Alpha\nOld Line';
    const refText = opts?.refText ?? 'Alpha\nNew Line';

    const makeHandle = (label: string): LoadedPdfHandle => ({
      numPages: 2,
      renderPage: vi.fn(async () => ({ buffer: createSolidBuffer(4, 4), text: label })),
      destroy: vi.fn(async () => {}),
    });

    const loadSpy = vi.spyOn(pdfDiffEngine, 'loadPdfDocument').mockImplementation(async (bytes) => {
      const text = new TextDecoder().decode(bytes);
      return makeHandle(text.includes('previous.pdf') ? 'prev' : 'ref');
    });

    const genSpy = vi
      .spyOn(pdfDiffEngine, 'generateHighlightedDiffResult')
      .mockImplementation(async ({ prevHandle }) => {
        // Detect swap via which document handle was passed first
        const firstRender = await prevHandle.renderPage(1, 320);
        const swapped = firstRender.text === 'ref';
        return {
          pdfBytes: fakePdf,
          pageCount: 2,
          totalComparedPages: 2,
          changedPages: 1,
          pages: [
            {
              page: 1,
              status: 'changed',
              changePercent: 2.4,
              regionCount: 1,
              prevText: swapped ? refText : prevText,
              refText: swapped ? prevText : refText,
            },
            {
              page: 2,
              status: 'identical',
              changePercent: 0,
              regionCount: 0,
              prevText: '',
              refText: '',
            },
          ],
          prevFullText: swapped ? refText : prevText,
          refFullText: swapped ? prevText : refText,
        } satisfies HighlightedDiffResult;
      });

    const diffSpy = vi.spyOn(engines.text, 'diffTexts').mockImplementation(async (left, right) => {
      if (left === right) {
        return {
          unified: '',
          lines: [{ tag: 'equal', text: left, leftLine: 1, rightLine: 1 }],
          insertions: 0,
          deletions: 0,
          equal: 1,
        };
      }
      return {
        unified: '--- a\n+++ b\n-Old Line\n+New Line',
        lines: [
          { tag: 'equal', text: 'Alpha', leftLine: 1, rightLine: 1 },
          { tag: 'delete', text: 'Old Line', leftLine: 2, rightLine: null },
          { tag: 'insert', text: 'New Line', leftLine: null, rightLine: 2 },
        ],
        insertions: 1,
        deletions: 1,
        equal: 1,
      };
    });

    const viewerDocs: PdfViewerDocument[] = [];
    const openViewerSpy = vi
      .spyOn(pdfViewerEngine, 'openPdfDocument')
      .mockImplementation(async () => {
        const doc: PdfViewerDocument = {
          numPages: 2,
          metadata: { title: 'Highlighted Diff', pageCount: 2 },
          getPageSize: vi.fn(async () => ({ width: 612, height: 792 })),
          renderPageToCanvas: vi.fn(({ scale, rotation }) => ({
            promise: Promise.resolve({
              width: Math.round((rotation % 180 !== 0 ? 792 : 612) * scale),
              height: Math.round((rotation % 180 !== 0 ? 612 : 792) * scale),
            }),
            cancel: vi.fn(),
          })),
          getPageText: vi.fn(async (page: number) => (page === 1 ? prevText : refText)),
          getOutline: vi.fn(async () => []),
          destroy: vi.fn(async () => {}),
        };
        viewerDocs.push(doc);
        return doc;
      });

    return { fakePdf, loadSpy, genSpy, diffSpy, openViewerSpy, viewerDocs };
  }

  async function uploadBoth(container: HTMLElement) {
    const fileInputs = container.querySelectorAll('input[type="file"]');
    expect(fileInputs).toHaveLength(2);
    fireEvent.change(fileInputs[0], { target: { files: [makeMockPdfFile('previous.pdf')] } });
    fireEvent.change(fileInputs[1], { target: { files: [makeMockPdfFile('reference.pdf')] } });
  }

  it.each([
    { name: 'wide/desktop', matches: true },
    { name: 'narrow/mobile', matches: false },
  ])(
    'directly generates highlighted PDF with embedded scrollable PDF viewer, Save, Share, and Open with tool ($name)',
    async ({ matches }) => {
      installMockMatchMedia(matches);
      const { fakePdf, genSpy, openViewerSpy, viewerDocs } = setupMockDocs();
      const saveSpy = vi.spyOn(platform, 'saveFile').mockResolvedValue();
      const shareSpy = vi.spyOn(platform, 'shareFile').mockResolvedValue(true);

      const { container } = render(
        <ThemeProvider>
          <MemoryRouter>
            <PdfDiffTool />
          </MemoryRouter>
        </ThemeProvider>,
      );

      // Output stays empty before both files are loaded
      expect(screen.queryByText('Highlighted Diff PDF Ready')).toBeNull();
      expect(screen.queryByTestId('pdf-diff-pane-previous')).toBeNull();
      expect(screen.queryByTestId('pdf-diff-pane-reference')).toBeNull();
      expect(screen.queryByTestId('pdf-diff-pane-unified')).toBeNull();

      await uploadBoth(container);

      await waitFor(() => {
        expect(screen.getByText('Highlighted Diff PDF Ready')).toBeInTheDocument();
        expect(screen.getByTestId('pdf-diff-embedded-viewer')).toBeInTheDocument();
        expect(openViewerSpy).toHaveBeenCalledTimes(1);
      });

      expect(genSpy).toHaveBeenCalledTimes(1);
      expect(openViewerSpy.mock.calls[0][0]).toBe(fakePdf);
      expect(screen.getByText('reference_diff.pdf')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Share' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Open with tool/i })).toBeInTheDocument();

      // Embedded mini-app PDF viewer scrolls continuously and stays self-contained like an iframe
      const embeddedViewer = screen.getByTestId('pdf-diff-embedded-viewer');
      expect(embeddedViewer).toHaveAttribute('role', 'region');
      expect(embeddedViewer).toHaveAttribute('aria-label', 'PDF viewer: reference_diff.pdf');
      expect(embeddedViewer.className).toContain('overflow-hidden');

      await waitFor(() => {
        expect(within(embeddedViewer).getByTestId('pdf-diff-viewer-page-1')).toBeInTheDocument();
        expect(within(embeddedViewer).getByTestId('pdf-diff-viewer-page-2')).toBeInTheDocument();
      });
      const viewerStage = within(embeddedViewer).getByTestId('pdf-diff-viewer-stage');
      expect(viewerStage.className).toContain('overflow-auto');
      expect(viewerStage.className).toContain('overscroll-contain');
      expect(within(embeddedViewer).queryByRole('button', { name: 'Previous page' })).toBeNull();
      expect(within(embeddedViewer).queryByRole('button', { name: 'Next page' })).toBeNull();
      expect(within(embeddedViewer).getByTestId('pdf-diff-viewer-page-counter')).toBeInTheDocument();
      expect(within(embeddedViewer).getByRole('button', { name: 'Fit Width' })).toHaveAttribute(
        'aria-pressed',
        'true',
      );

      // In-frame controls operate strictly inside the mini-app viewer and zoom down below 50% to 10%
      const zoomReadout = within(embeddedViewer).getByTestId('pdf-diff-viewer-zoom-readout');
      const zoomOutBtn = within(embeddedViewer).getByRole('button', { name: 'Zoom out' });
      expect(zoomReadout).toHaveTextContent('Fit W');
      fireEvent.click(within(embeddedViewer).getByRole('button', { name: 'Zoom in' }));
      expect(zoomReadout.textContent).toMatch(/%$/);
      const getDiffPageWidth = () => {
        const box = within(embeddedViewer).getByTestId('pdf-diff-viewer-page-1')
          .firstElementChild as HTMLElement;
        return parseInt(box.style.width, 10);
      };
      const zoomedWidth = getDiffPageWidth();
      for (let i = 0; i < 16 && Number.parseInt(zoomReadout.textContent ?? '0', 10) > 10; i++) {
        fireEvent.click(zoomOutBtn);
      }
      expect(zoomReadout).toHaveTextContent('10%');
      expect(zoomOutBtn).toBeDisabled();
      expect(getDiffPageWidth()).toBeLessThan(zoomedWidth);
      fireEvent.click(within(embeddedViewer).getByRole('button', { name: 'Fit Width' }));
      expect(zoomReadout).toHaveTextContent('Fit W');
      fireEvent.click(within(embeddedViewer).getByRole('button', { name: 'Config' }));
      expect(within(embeddedViewer).getByRole('button', { name: 'Continuous' })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      fireEvent.click(within(embeddedViewer).getByRole('button', { name: 'Single Page' }));
      expect(within(embeddedViewer).queryByTestId('pdf-diff-viewer-page-2')).toBeNull();
      fireEvent.click(within(embeddedViewer).getByRole('button', { name: 'Continuous' }));
      expect(within(embeddedViewer).getByTestId('pdf-diff-viewer-page-2')).toBeInTheDocument();

      // Zero legacy side-by-side or per-page diff panes anywhere
      expect(screen.queryByTestId('pdf-diff-pane-previous')).toBeNull();
      expect(screen.queryByTestId('pdf-diff-pane-reference')).toBeNull();
      expect(screen.queryByTestId('pdf-diff-pane-unified')).toBeNull();
      expect(screen.queryByText('Reference PDF + Changes')).toBeNull();
      expect(screen.queryByText('Side-by-Side')).toBeNull();
      expect(screen.queryByText('Removed from Previous')).toBeNull();
      expect(screen.queryByText(/P1 ·/i)).toBeNull();
      expect(screen.queryByText(/P2 ·/i)).toBeNull();

      // Save & Share work immediately
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
      await waitFor(() => {
        expect(saveSpy).toHaveBeenCalledWith(fakePdf, 'reference_diff.pdf', 'application/pdf');
      });

      fireEvent.click(screen.getByRole('button', { name: 'Share' }));
      await waitFor(() => {
        expect(shareSpy).toHaveBeenCalledWith(fakePdf, 'reference_diff.pdf', 'application/pdf');
      });

      // Workflow session output remains the PDF artifact (not overwritten by text diff)
      const workflowArtifact = await getRegisteredStepOutput('pdf-diff');
      expect(workflowArtifact).toMatchObject({
        kind: 'file',
        dataType: 'pdf',
        file: {
          name: 'reference_diff.pdf',
          type: 'application/pdf',
        },
      });

      // Open with tool lists PDF Viewer first, includes compatible PDF tools, and excludes pdf-diff itself
      fireEvent.click(screen.getByRole('button', { name: /Open with tool/i }));
      const menu = screen.getByRole('menu', { name: /Compatible target tools/i });
      expect(within(menu).getAllByRole('menuitem')[0]).toHaveTextContent('PDF Viewer');
      expect(within(menu).getByText('PDF Compress')).toBeInTheDocument();
      expect(within(menu).getByText('PDF Split & Extract Pages')).toBeInTheDocument();
      expect(within(menu).queryByText('PDF Diff & Compare')).toBeNull();

      // Swap Reference button appears only in the input panel, not the output panel
      const inputSwapBtn = screen.getByRole('button', { name: 'Swap Previous and Reference PDFs' });
      expect(inputSwapBtn).toHaveTextContent('Swap Reference');
      expect(screen.queryByRole('button', { name: 'Use Previous PDF as Reference' })).toBeNull();
      expect(screen.getAllByText('Swap Reference')).toHaveLength(1);

      fireEvent.click(inputSwapBtn);
      await waitFor(() => {
        expect(screen.getByText('previous_diff.pdf')).toBeInTheDocument();
        expect(openViewerSpy).toHaveBeenCalledTimes(2);
      });
      expect(genSpy).toHaveBeenCalledTimes(2);
      expect(viewerDocs[0].destroy).toHaveBeenCalled();

      // Clicking the input Swap Reference button again swaps back cleanly
      fireEvent.click(inputSwapBtn);
      await waitFor(() => {
        expect(screen.getByText('reference_diff.pdf')).toBeInTheDocument();
        expect(openViewerSpy).toHaveBeenCalledTimes(3);
      });
      expect(genSpy).toHaveBeenCalledTimes(3);
      expect(viewerDocs[1].destroy).toHaveBeenCalled();
    },
  );

  it('shows Extracted Text Diff summary below generated PDF, copies unified diff, and handles identical/no-text PDFs', async () => {
    installMockMatchMedia(true);
    const { diffSpy } = setupMockDocs();
    const copySpy = vi.spyOn(platform, 'copyText').mockResolvedValue(true);

    const { container } = render(
      <ThemeProvider>
        <MemoryRouter>
          <PdfDiffTool />
        </MemoryRouter>
      </ThemeProvider>,
    );

    await uploadBoth(container);

    await waitFor(() => {
      expect(screen.getByTestId('pdf-diff-text-summary')).toBeInTheDocument();
    });
    const summary = screen.getByTestId('pdf-diff-text-summary');
    expect(within(summary).getByText('Extracted Text Diff')).toBeInTheDocument();
    expect(within(summary).getByText('Old Line')).toBeInTheDocument();
    expect(within(summary).getByText('New Line')).toBeInTheDocument();
    expect(diffSpy).toHaveBeenCalledWith('Alpha\nOld Line', 'Alpha\nNew Line', false);

    fireEvent.click(within(summary).getByRole('button', { name: 'Copy' }));
    await waitFor(() => {
      expect(copySpy).toHaveBeenCalledWith('--- a\n+++ b\n-Old Line\n+New Line');
      expect(within(summary).getByText('Copied')).toBeInTheDocument();
    });

    // Identical extracted text state
    cleanup();
    setupMockDocs({ prevText: 'Same text', refText: 'Same text' });
    const identicalView = render(
      <ThemeProvider>
        <MemoryRouter>
          <PdfDiffTool />
        </MemoryRouter>
      </ThemeProvider>,
    );
    await uploadBoth(identicalView.container);
    await waitFor(() => {
      expect(
        screen.getByText('Extracted text is identical between both PDFs.'),
      ).toBeInTheDocument();
    });

    // No selectable text (scanned / image-only) state
    cleanup();
    setupMockDocs({ prevText: '', refText: '' });
    const scannedView = render(
      <ThemeProvider>
        <MemoryRouter>
          <PdfDiffTool />
        </MemoryRouter>
      </ThemeProvider>,
    );
    await uploadBoth(scannedView.container);
    await waitFor(() => {
      expect(
        screen.getByText(/No selectable text detected in either PDF/),
      ).toBeInTheDocument();
    });
  });

  it('keeps uploaded PDFs inside their upload divs without truncating titles or showing verbose helper copy', async () => {
    installMockMatchMedia(true);
    setupMockDocs();

    render(
      <ThemeProvider>
        <MemoryRouter>
          <PdfDiffTool />
        </MemoryRouter>
      </ThemeProvider>,
    );

    // Full tool title and section title are preserved; verbose boilerplate is removed
    expect(screen.getByRole('heading', { name: 'PDF Diff & Compare' })).toBeInTheDocument();
    expect(screen.getByText('Compare Two PDF Documents')).toBeInTheDocument();
    expect(screen.queryByText(/100% local — files never leave your device/i)).toBeNull();
    expect(screen.queryByText(/Load a Previous PDF and a Reference PDF/i)).toBeNull();

    const prevSlot = screen.getByTestId('pdf-diff-upload-previous');
    const refSlot = screen.getByTestId('pdf-diff-upload-reference');
    expect(prevSlot).toHaveAttribute('data-has-file', 'false');
    expect(refSlot).toHaveAttribute('data-has-file', 'false');

    const longPrevName = '2026_quarterly_financial_report_draft_revision_01_previous.pdf';
    const longRefName = '2026_quarterly_financial_report_final_revision_02_reference.pdf';
    const prevInput = prevSlot.querySelector('input[type="file"]') as HTMLInputElement;
    const refInput = refSlot.querySelector('input[type="file"]') as HTMLInputElement;
    expect(prevInput).not.toBeNull();
    expect(refInput).not.toBeNull();

    fireEvent.change(prevInput, { target: { files: [makeMockPdfFile(longPrevName)] } });
    fireEvent.change(refInput, { target: { files: [makeMockPdfFile(longRefName)] } });

    await waitFor(() => {
      expect(prevSlot).toHaveAttribute('data-has-file', 'true');
      expect(refSlot).toHaveAttribute('data-has-file', 'true');
    });

    const prevFilenameEl = within(prevSlot).getByText(longPrevName);
    const refFilenameEl = within(refSlot).getByText(longRefName);
    expect(prevSlot.contains(prevInput)).toBe(true);
    expect(refSlot.contains(refInput)).toBe(true);
    expect(prevFilenameEl.className).not.toContain('truncate');
    expect(prevFilenameEl.className).not.toContain('line-clamp');
    expect(refFilenameEl.className).not.toContain('truncate');
    expect(refFilenameEl.className).not.toContain('line-clamp');

    // Swapping moves the full filenames between the two upload divs
    fireEvent.click(screen.getByRole('button', { name: 'Swap Previous and Reference PDFs' }));
    await waitFor(() => {
      expect(within(prevSlot).getByText(longRefName)).toBeInTheDocument();
      expect(within(refSlot).getByText(longPrevName)).toBeInTheDocument();
    });

    // Clearing removes only that slot's file back to its empty prompt inside the same upload div
    fireEvent.click(within(prevSlot).getByRole('button', { name: 'Remove Previous PDF' }));
    await waitFor(() => {
      expect(prevSlot).toHaveAttribute('data-has-file', 'false');
      expect(within(prevSlot).getByText('Previous PDF')).toBeInTheDocument();
      expect(within(prevSlot).getByText('Drop or select PDF')).toBeInTheDocument();
      expect(within(refSlot).getByText(longPrevName)).toBeInTheDocument();
    });
  });
});
