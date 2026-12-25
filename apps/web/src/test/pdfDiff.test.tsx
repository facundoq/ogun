import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider } from '../components/ui';
import { engines } from '../engines';
import * as platform from '../platform';
import { detectFilesPayload } from '../platform/smartDetect';
import PdfDiffTool from '../tools/pdf-diff';
import * as pdfDiffEngine from '../tools/pdf-diff/pdfDiffEngine';
import {
  buildHighlightedDiffFilename,
  buildHighlightedDiffPdf,
  computePageVisualDiff,
  extractLinesFromTextItems,
  normalizePageBuffers,
  type LoadedPdfHandle,
  type RgbaPageBuffer,
} from '../tools/pdf-diff/pdfDiffEngine';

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

interface MockMediaQueryController {
  setMatches: (next: boolean) => void;
}

function installMockMatchMedia(initialMatches: boolean): MockMediaQueryController {
  let widthMatches = initialMatches;
  const widthListeners = new Set<(e: MediaQueryListEvent) => void>();

  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: vi.fn().mockImplementation((query: string) => {
      const isWidthQuery = query.includes('min-width');
      const listeners = isWidthQuery ? widthListeners : new Set<(e: MediaQueryListEvent) => void>();
      return {
        get matches() {
          return isWidthQuery ? widthMatches : false;
        },
        media: query,
        onchange: null,
        addEventListener: (_event: string, cb: (e: MediaQueryListEvent) => void) => {
          listeners.add(cb);
        },
        removeEventListener: (_event: string, cb: (e: MediaQueryListEvent) => void) => {
          listeners.delete(cb);
        },
        addListener: (cb: (e: MediaQueryListEvent) => void) => {
          listeners.add(cb);
        },
        removeListener: (cb: (e: MediaQueryListEvent) => void) => {
          listeners.delete(cb);
        },
        dispatchEvent: () => true,
      };
    }),
  });

  return {
    setMatches(next: boolean) {
      widthMatches = next;
      const evt = { matches: next, media: '(min-width: 1024px)' } as MediaQueryListEvent;
      for (const cb of widthListeners) cb(evt);
    },
  };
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
});

describe('PdfDiffTool responsive layout & interactions', () => {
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

  function setupMockDocs() {
    const prevPage1 = createSolidBuffer(4, 4, [255, 255, 255, 255], [
      { x: 0, y: 0, rgba: [0, 0, 0, 255] },
    ]);
    const refPage1 = createSolidBuffer(4, 4, [255, 255, 255, 255], [
      { x: 1, y: 0, rgba: [0, 0, 0, 255] },
    ]);
    const page2Same = createSolidBuffer(4, 4, [255, 255, 255, 255]);

    const makeHandle = (pages: Array<{ buffer: RgbaPageBuffer; text: string }>): LoadedPdfHandle => ({
      numPages: pages.length,
      renderPage: vi.fn(async (pageNumber: number) => pages[pageNumber - 1]),
      destroy: vi.fn(async () => {}),
    });

    const loadSpy = vi.spyOn(pdfDiffEngine, 'loadPdfDocument').mockImplementation(async (bytes) => {
      const text = new TextDecoder().decode(bytes);
      if (text.includes('previous.pdf')) {
        return makeHandle([
          { buffer: prevPage1, text: 'Alpha\nOld Line' },
          { buffer: page2Same, text: 'Page 2 same' },
        ]);
      }
      return makeHandle([
        { buffer: refPage1, text: 'Alpha\nNew Line' },
        { buffer: page2Same, text: 'Page 2 same' },
      ]);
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

    return { loadSpy, diffSpy };
  }

  async function uploadBoth(container: HTMLElement) {
    const fileInputs = container.querySelectorAll('input[type="file"]');
    expect(fileInputs).toHaveLength(2);
    fireEvent.change(fileInputs[0], { target: { files: [makeMockPdfFile('previous.pdf')] } });
    fireEvent.change(fileInputs[1], { target: { files: [makeMockPdfFile('reference.pdf')] } });
  }

  it('shows side-by-side PDFs on wide/desktop screens, supports overlay toggle, page nav, and swap', async () => {
    installMockMatchMedia(true);
    const { diffSpy } = setupMockDocs();

    const { container } = render(
      <ThemeProvider>
        <MemoryRouter>
          <PdfDiffTool />
        </MemoryRouter>
      </ThemeProvider>,
    );

    // Output stays empty before both files are loaded
    expect(screen.queryByTestId('pdf-diff-pane-previous')).toBeNull();
    expect(screen.queryByTestId('pdf-diff-pane-reference')).toBeNull();
    expect(screen.queryByTestId('pdf-diff-pane-unified')).toBeNull();

    await uploadBoth(container);

    await waitFor(() => {
      expect(screen.getByTestId('pdf-diff-pane-previous')).toBeInTheDocument();
      expect(screen.getByTestId('pdf-diff-pane-reference')).toBeInTheDocument();
    });
    expect(screen.queryByTestId('pdf-diff-pane-unified')).toBeNull();
    expect(screen.getByText('Added in Reference')).toBeInTheDocument();
    expect(screen.getByText('Modified')).toBeInTheDocument();
    expect(screen.queryByText('Removed from Previous')).toBeNull();
    expect(screen.getByText('Old Line')).toBeInTheDocument();
    expect(screen.getByText('New Line')).toBeInTheDocument();
    expect(diffSpy).toHaveBeenCalledWith('Alpha\nOld Line', 'Alpha\nNew Line', false);

    // Desktop allows toggling to unified Reference + Changes view
    fireEvent.click(screen.getByRole('radio', { name: 'Reference + Changes' }));
    expect(screen.getByTestId('pdf-diff-pane-unified')).toBeInTheDocument();
    expect(screen.queryByTestId('pdf-diff-pane-previous')).toBeNull();

    // Switch back to side-by-side and navigate to page 2
    fireEvent.click(screen.getByRole('radio', { name: 'Side-by-Side' }));
    expect(screen.getByTestId('pdf-diff-pane-previous')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    await waitFor(() => {
      expect(screen.getByText('Page 2 / 2')).toBeInTheDocument();
      expect(screen.getByText(/Extracted text on page 2 is identical/)).toBeInTheDocument();
    });

    // Swap Previous and Reference PDFs
    fireEvent.click(screen.getByRole('button', { name: 'Swap Previous and Reference PDFs' }));
    await waitFor(() => {
      expect(screen.getByTestId('pdf-diff-pane-previous')).toHaveTextContent('reference.pdf');
      expect(screen.getByTestId('pdf-diff-pane-reference')).toHaveTextContent('previous.pdf');
    });
  });

  it('shows only the single Reference PDF with changes on narrow/mobile screens and adapts on resize', async () => {
    const mq = installMockMatchMedia(false);
    setupMockDocs();

    const { container } = render(
      <ThemeProvider>
        <MemoryRouter>
          <PdfDiffTool />
        </MemoryRouter>
      </ThemeProvider>,
    );

    await uploadBoth(container);

    await waitFor(() => {
      expect(screen.getByTestId('pdf-diff-pane-unified')).toBeInTheDocument();
    });
    expect(screen.queryByTestId('pdf-diff-pane-previous')).toBeNull();
    expect(screen.queryByTestId('pdf-diff-pane-reference')).toBeNull();
    expect(screen.queryByRole('radio', { name: 'Side-by-Side' })).toBeNull();
    expect(screen.getByTestId('pdf-diff-pane-unified')).toHaveTextContent('reference.pdf');
    expect(screen.getByTestId('pdf-diff-pane-unified')).toHaveTextContent('previous.pdf');

    // Resizing to desktop switches to side-by-side automatically
    act(() => {
      mq.setMatches(true);
    });
    await waitFor(() => {
      expect(screen.getByTestId('pdf-diff-pane-previous')).toBeInTheDocument();
      expect(screen.getByTestId('pdf-diff-pane-reference')).toBeInTheDocument();
    });
    expect(screen.queryByTestId('pdf-diff-pane-unified')).toBeNull();

    // Resizing back to narrow returns to single Reference + Changes view
    act(() => {
      mq.setMatches(false);
    });
    await waitFor(() => {
      expect(screen.getByTestId('pdf-diff-pane-unified')).toBeInTheDocument();
    });
    expect(screen.queryByTestId('pdf-diff-pane-previous')).toBeNull();
  });

  it('exports and saves the highlighted Reference PDF and exposes Share afterwards', async () => {
    installMockMatchMedia(true);
    setupMockDocs();
    const fakePdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]);
    const buildSpy = vi.spyOn(pdfDiffEngine, 'buildHighlightedDiffPdf').mockResolvedValue(fakePdf);
    const saveSpy = vi.spyOn(platform, 'saveFile').mockResolvedValue();

    const { container } = render(
      <ThemeProvider>
        <MemoryRouter>
          <PdfDiffTool />
        </MemoryRouter>
      </ThemeProvider>,
    );

    await uploadBoth(container);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Download Highlighted PDF' })).toBeInTheDocument();
    });

    expect(screen.queryByRole('button', { name: 'Share' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Download Highlighted PDF' }));

    await waitFor(() => {
      expect(buildSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          tolerance: 24,
        }),
      );
      expect(saveSpy).toHaveBeenCalledWith(fakePdf, 'reference_diff.pdf', 'application/pdf');
      expect(screen.getByRole('button', { name: 'Share' })).toBeInTheDocument();
    });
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
