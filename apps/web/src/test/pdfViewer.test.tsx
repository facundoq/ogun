import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SmartDropHub, ThemeProvider } from '../components/ui';
import * as platform from '../platform';
import {
  clearPendingHandoff,
  clearSmartDropSnapshot,
  consumePendingHandoff,
  detectFilesPayload,
  isSinglePdfPayload,
  setPendingHandoff,
} from '../platform';
import { NativeShareListener } from '../platform/nativeShareBridge';
import { getCompatibleTargetTools } from '../registry/toolSpecs';
import { getToolById } from '../registry/tools';
import PdfViewerTool from '../tools/pdf-viewer';
import * as pdfViewerEngine from '../tools/pdf-viewer/pdfViewerEngine';
import {
  ZOOM_MAX,
  ZOOM_MIN,
  clampZoom,
  computeFitPageScale,
  computeFitWidthScale,
  highlightSearchMatchesInTextLayer,
  isPasswordRequiredError,
  searchPageTexts,
  stepZoomIn,
  stepZoomOut,
  type PdfOutlineItem,
  type PdfViewerDocument,
} from '../tools/pdf-viewer/pdfViewerEngine';
import { getRegisteredStepOutput } from '../workflows/session';

function makePdfFile(name = 'sample.pdf', marker = name): File {
  const bytes = new TextEncoder().encode(`%PDF-1.7\n% ${marker}`);
  const file = new File([bytes], name, { type: 'application/pdf' });
  Object.defineProperty(file, 'arrayBuffer', {
    value: async () => bytes.buffer.slice(0),
  });
  return file;
}

function makeLoadedPdf(name = 'sample.pdf', marker = name) {
  const bytes = new TextEncoder().encode(`%PDF-1.7\n% ${marker}`);
  return {
    name,
    size: bytes.byteLength,
    type: 'application/pdf',
    bytes,
  };
}

function makePngFile(name = 'photo.png'): File {
  const bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const file = new File([bytes], name, { type: 'image/png' });
  Object.defineProperty(file, 'arrayBuffer', {
    value: async () => bytes.buffer.slice(0),
  });
  return file;
}

function LocationProbe({ onChange }: { onChange: (path: string) => void }) {
  const loc = useLocation();
  onChange(loc.pathname);
  return <div data-testid="current-path">{loc.pathname}</div>;
}

function createMockViewerDoc(opts?: {
  pageTexts?: string[];
  outline?: PdfOutlineItem[];
  title?: string;
  author?: string;
}): PdfViewerDocument {
  const pageTexts = opts?.pageTexts ?? [
    'Introduction to Ogun local tools',
    'Second page discusses privacy and offline PDF reading',
    'Third page covers final summary and needle term',
  ];
  const outline = opts?.outline ?? [];

  return {
    numPages: pageTexts.length,
    metadata: {
      title: opts?.title ?? 'Sample Report',
      author: opts?.author ?? 'Ogun Author',
      subject: 'Testing',
      pageCount: pageTexts.length,
    },
    getPageSize: vi.fn(async () => ({ width: 612, height: 792 })),
    renderPageToCanvas: vi.fn(({ scale, rotation, textLayerContainer }) => {
      const promise = (async () => {
        if (textLayerContainer) {
          const span = document.createElement('span');
          span.textContent = pageTexts[0] ?? '';
          textLayerContainer.replaceChildren(span);
        }
        const w = rotation % 180 !== 0 ? 792 * scale : 612 * scale;
        const h = rotation % 180 !== 0 ? 612 * scale : 792 * scale;
        return { width: Math.round(w), height: Math.round(h) };
      })();
      return { promise, cancel: vi.fn() };
    }),
    getPageText: vi.fn(async (page: number) => pageTexts[page - 1] ?? ''),
    getOutline: vi.fn(async () => outline),
    destroy: vi.fn(async () => {}),
  };
}

describe('pdfViewerEngine pure helpers', () => {
  it('clamps zoom, steps cleanly below 100% down to 10%, and floors Fit scales to prevent overflow', () => {
    expect(ZOOM_MIN).toBe(0.1);
    expect(ZOOM_MAX).toBe(3);
    expect(clampZoom(0.05)).toBe(0.1);
    expect(clampZoom(5)).toBe(3);
    expect(clampZoom(1.234)).toBe(1.23);
    expect(clampZoom(Number.NaN)).toBe(1);

    // Zoom step ladder decreases smoothly from 100% all the way to 10% and back up
    expect(stepZoomOut(1)).toBe(0.9);
    expect(stepZoomOut(0.9)).toBe(0.75);
    expect(stepZoomOut(0.5)).toBe(0.4);
    expect(stepZoomOut(0.25)).toBe(0.2);
    expect(stepZoomOut(0.15)).toBe(0.1);
    expect(stepZoomOut(0.1)).toBe(0.1);
    expect(stepZoomIn(0.1)).toBe(0.15);
    expect(stepZoomIn(0.9)).toBe(1);
    expect(stepZoomIn(1)).toBe(1.25);
    expect(stepZoomIn(3)).toBe(3);

    expect(computeFitWidthScale(612, 800, 32)).toBe(1.25);
    expect(computeFitWidthScale(612, 100, 32)).toBe(0.11);
    expect(computeFitWidthScale(612, 4000, 32)).toBe(3);
    expect(computeFitWidthScale(0, 800)).toBe(1);
    expect(computeFitWidthScale(612, 0)).toBe(1);

    // Mobile Fit Width never exceeds available width even for high-resolution/wide PDFs
    for (const [pageW, containerW, pad] of [
      [612, 322, 24],
      [612, 390, 24],
      [1200, 322, 24],
      [1200, 390, 24],
      [2400, 322, 24],
    ] as const) {
      const s = computeFitWidthScale(pageW, containerW, pad);
      expect(pageW * s).toBeLessThanOrEqual(containerW - pad + 0.01);
    }

    // Fit Page floors to pick a tight non-overflowing scale
    expect(computeFitPageScale(612, 792, 824, 624, 24, 24)).toBe(0.75);
    expect(computeFitPageScale(612, 792, 424, 1200, 24, 24)).toBe(0.65);
    expect(computeFitPageScale(612, 792, 100, 100, 24, 24)).toBe(0.1);
    expect(computeFitPageScale(612, 792, 4000, 4000, 24, 24)).toBe(3);
    expect(computeFitPageScale(0, 792, 800, 600)).toBe(1);
    expect(computeFitPageScale(612, 792, 800, 0)).toBe(1);
  });

  it('classifies PDF.js password exceptions accurately', () => {
    expect(isPasswordRequiredError({ name: 'PasswordException', code: 1 })).toBe('needed');
    expect(isPasswordRequiredError({ name: 'PasswordException', code: 2 })).toBe('incorrect');
    expect(isPasswordRequiredError({ name: 'PasswordException' })).toBe('needed');
    expect(isPasswordRequiredError(new Error('Other error'))).toBeNull();
    expect(isPasswordRequiredError(null)).toBeNull();
  });

  it('searches extracted page texts and highlights matching text-layer spans', () => {
    const pages = [
      'First page with nothing relevant',
      'Local PDF Viewer finds needle here and another NEEDLE later on the page',
      'Final page mentions Needle once',
    ];
    expect(searchPageTexts(pages, '   ')).toEqual([]);
    const matches = searchPageTexts(pages, 'needle');
    expect(matches).toHaveLength(2);
    expect(matches[0].page).toBe(2);
    expect(matches[0].count).toBe(2);
    expect(matches[0].snippet).toContain('needle');
    expect(matches[1].page).toBe(3);
    expect(matches[1].count).toBe(1);

    const container = document.createElement('div');
    const hitSpan = document.createElement('span');
    hitSpan.textContent = 'Find Needle text';
    const missSpan = document.createElement('span');
    missSpan.textContent = 'Unrelated line';
    container.append(hitSpan, missSpan);

    highlightSearchMatchesInTextLayer(container, 'needle');
    expect(hitSpan.classList.contains('ogun-pdf-search-hit')).toBe(true);
    expect(missSpan.classList.contains('ogun-pdf-search-hit')).toBe(false);

    highlightSearchMatchesInTextLayer(container, '');
    expect(hitSpan.classList.contains('ogun-pdf-search-hit')).toBe(false);
  });

  it('identifies single PDF payloads and prioritizes pdf-viewer everywhere', () => {
    const pdfA = makeLoadedPdf('a.pdf');
    const pdfB = makeLoadedPdf('b.pdf');
    const png = {
      name: 'pic.png',
      size: 8,
      type: 'image/png',
      bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
    };

    expect(isSinglePdfPayload([pdfA])).toBe(true);
    expect(isSinglePdfPayload([pdfA, pdfB])).toBe(false);
    expect(isSinglePdfPayload([png])).toBe(false);
    expect(isSinglePdfPayload([])).toBe(false);

    const singleDetect = detectFilesPayload([pdfA]);
    expect(singleDetect.suggestions[0].toolId).toBe('pdf-viewer');
    expect(singleDetect.suggestions[0].badge).toBe('Best Match');

    expect(getCompatibleTargetTools('pdf', 'pdf-diff')[0].id).toBe('pdf-viewer');
    expect(getToolById('pdf-viewer').aliases).toContain('/pdf');
    expect(getToolById('pdf-merge').aliases).not.toContain('/pdf');
  });
});

describe('Default PDF routing (SmartDropHub & NativeShareListener)', () => {
  afterEach(() => {
    cleanup();
    clearPendingHandoff();
    clearSmartDropSnapshot();
    vi.restoreAllMocks();
    delete window.__OGUN_PENDING_ANDROID_SHARE__;
  });

  it('routes Android single-PDF share/view intents to Home SmartDropHub like other formats', async () => {
    let latestPath = '/hash';
    render(
      <ThemeProvider>
        <MemoryRouter initialEntries={['/hash']}>
          <NativeShareListener />
          <LocationProbe
            onChange={(p) => {
              latestPath = p;
            }}
          />
          <SmartDropHub />
        </MemoryRouter>
      </ThemeProvider>,
    );

    const pdfBytes = btoa('%PDF-1.7\n% android-open');
    act(() => {
      window.dispatchEvent(
        new CustomEvent('ogun:android-share', {
          detail: {
            files: [{ name: 'manual.pdf', mimeType: 'application/pdf', base64: pdfBytes }],
          },
        }),
      );
    });

    await waitFor(() => {
      expect(latestPath).toBe('/');
      expect(screen.getByText('manual.pdf')).toBeInTheDocument();
      expect(screen.getByText(/PDF Document/i)).toBeInTheDocument();
      expect(screen.getByText('PDF Viewer')).toBeInTheDocument();
    });
    expect(consumePendingHandoff('pdf-viewer')).toBeNull();

    // Sending 2 PDFs goes to Home SmartDropHub
    act(() => {
      window.dispatchEvent(
        new CustomEvent('ogun:android-share', {
          detail: {
            files: [
              { name: 'one.pdf', mimeType: 'application/pdf', base64: pdfBytes },
              { name: 'two.pdf', mimeType: 'application/pdf', base64: pdfBytes },
            ],
          },
        }),
      );
    });
    await waitFor(() => {
      expect(latestPath).toBe('/');
    });

    // Sending a PNG goes to Home SmartDropHub
    act(() => {
      window.dispatchEvent(
        new CustomEvent('ogun:android-share', {
          detail: {
            files: [{ name: 'scan.png', mimeType: 'image/png', base64: btoa('pngbytes') }],
          },
        }),
      );
    });
    await waitFor(() => {
      expect(latestPath).toBe('/');
    });
  });

  it('keeps single PDFs in SmartDropHub on / until the user picks a tool, just like 2 PDFs and PNGs', async () => {
    let latestPath = '/';
    const { container } = render(
      <ThemeProvider>
        <MemoryRouter initialEntries={['/']}>
          <Routes>
            <Route
              path="*"
              element={
                <>
                  <LocationProbe
                    onChange={(p) => {
                      latestPath = p;
                    }}
                  />
                  <SmartDropHub />
                </>
              }
            />
          </Routes>
        </MemoryRouter>
      </ThemeProvider>,
    );

    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(fileInput, { target: { files: [makePdfFile('single.pdf')] } });
    await waitFor(() => {
      expect(screen.getByText('single.pdf')).toBeInTheDocument();
      expect(screen.getByText(/PDF Document/i)).toBeInTheDocument();
      expect(screen.getByText('PDF Viewer')).toBeInTheDocument();
      expect(screen.getByText('PDF Sign & Image Stamp')).toBeInTheDocument();
    });
    expect(latestPath).toBe('/');
    expect(consumePendingHandoff('pdf-viewer')).toBeNull();

    // Choosing PDF Viewer explicitly hands off and navigates to /pdf-viewer
    fireEvent.click(screen.getByRole('button', { name: /PDF Viewer/i }));
    await waitFor(() => {
      expect(latestPath).toBe('/pdf-viewer');
    });
    expect(consumePendingHandoff('pdf-viewer')?.files?.[0].name).toBe('single.pdf');

    cleanup();
    clearSmartDropSnapshot();
    let multiPath = '/';
    const multiView = render(
      <ThemeProvider>
        <MemoryRouter initialEntries={['/']}>
          <LocationProbe
            onChange={(p) => {
              multiPath = p;
            }}
          />
          <SmartDropHub />
        </MemoryRouter>
      </ThemeProvider>,
    );
    const multiInput = multiView.container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(multiInput, {
      target: { files: [makePdfFile('a.pdf'), makePdfFile('b.pdf')] },
    });
    await waitFor(() => {
      expect(multiView.getByText('PDF Merge')).toBeInTheDocument();
      expect(multiView.getByText('PDF Diff & Compare')).toBeInTheDocument();
    });
    expect(multiPath).toBe('/');

    // PNG stays on Home SmartDropHub
    fireEvent.change(multiInput, { target: { files: [makePngFile()] } });
    await waitFor(() => {
      expect(multiPath).toBe('/');
    });
  });
});

describe('PdfViewerTool interactions', () => {
  afterEach(() => {
    cleanup();
    clearPendingHandoff();
    clearSmartDropSnapshot();
    vi.restoreAllMocks();
  });

  it('loads handed-off PDF, exposes Save/Share/Open with Tool, supports live re-handoff and workflow artifact registration', async () => {
    const firstDoc = createMockViewerDoc({ title: 'First Doc' });
    const secondDoc = createMockViewerDoc({ title: 'Second Doc', pageTexts: ['Only page'] });
    const openSpy = vi
      .spyOn(pdfViewerEngine, 'openPdfDocument')
      .mockResolvedValueOnce(firstDoc)
      .mockResolvedValueOnce(secondDoc);
    const saveSpy = vi.spyOn(platform, 'saveFile').mockResolvedValue();
    const shareSpy = vi.spyOn(platform, 'shareFile').mockResolvedValue(true);

    const firstPdf = makeLoadedPdf('first.pdf', 'first-bytes');
    setPendingHandoff({ targetToolId: 'pdf-viewer', files: [firstPdf], source: 'smart-drop' });

    render(
      <ThemeProvider>
        <MemoryRouter initialEntries={['/pdf-viewer']}>
          <PdfViewerTool />
        </MemoryRouter>
      </ThemeProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('pdf-viewer-page-1')).toBeInTheDocument();
      expect(screen.getByTestId('pdf-viewer-bottom-toolbar')).toBeInTheDocument();
    });
    expect(openSpy).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('pdf-viewer-details')).toBeNull();
    expect(screen.queryByTestId('pdf-viewer-toolbar')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Fullscreen' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Exit fullscreen' })).toBeNull();

    // Strict visual/DOM order: PDF stage -> bottom toolbar (no top toolbar without outline)
    const stage = screen.getByTestId('pdf-viewer-stage');
    const bottomToolbar = screen.getByTestId('pdf-viewer-bottom-toolbar');
    const lockedRoot = document.querySelector('[data-viewport-locked="true"]');
    expect(lockedRoot).not.toBeNull();
    expect(lockedRoot?.className).toContain('h-dvh');
    expect(lockedRoot?.className).toContain('overflow-hidden');
    expect(stage.className).toContain('flex-1');
    expect(stage.className).toContain('min-h-0');
    expect(screen.queryByRole('contentinfo')).toBeNull();

    expect(
      Boolean(stage.compareDocumentPosition(bottomToolbar) & Node.DOCUMENT_POSITION_FOLLOWING),
    ).toBe(true);

    // Single-line transparent, borderless bottom toolbar row (never wraps)
    expect(bottomToolbar.className).toContain('bg-transparent');
    expect(bottomToolbar.className).not.toContain('bg-surface-card');
    expect(bottomToolbar.className).not.toContain('border-t');
    expect(bottomToolbar.className).not.toContain('border-border-default');
    const bottomToolbarRow = screen.getByTestId('pdf-viewer-bottom-toolbar-row');
    expect(bottomToolbarRow.className).toContain('flex-nowrap');
    expect(bottomToolbarRow.className).not.toContain('flex-wrap');

    // No Prev/Next buttons anywhere
    expect(screen.queryByRole('button', { name: 'Previous page' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Next page' })).toBeNull();

    // Bottom toolbar holds zoom (left), centered page counter (center), Find & Config (right)
    const zoomInBtn = within(bottomToolbar).getByRole('button', { name: 'Zoom in' });
    const pageCounter = within(bottomToolbar).getByTestId('pdf-viewer-page-counter');
    const findBtn = within(bottomToolbar).getByRole('button', { name: 'Find' });
    const configToggle = within(bottomToolbar).getByTestId('pdf-viewer-config-toggle');
    expect(within(bottomToolbar).getByRole('button', { name: 'Zoom out' })).toBeInTheDocument();
    expect(within(bottomToolbar).getByTestId('pdf-viewer-zoom-readout')).toBeInTheDocument();
    expect(zoomInBtn).toBeInTheDocument();
    expect(within(bottomToolbar).getByRole('button', { name: 'Fit Page' })).toBeInTheDocument();
    expect(within(bottomToolbar).getByRole('button', { name: 'Fit Width' })).toBeInTheDocument();
    expect(within(pageCounter).getByRole('spinbutton', { name: 'Current page' })).toBeInTheDocument();
    expect(within(pageCounter).getByText('/ 3')).toBeInTheDocument();
    expect(findBtn).toBeInTheDocument();
    expect(configToggle).toBeInTheDocument();
    expect(
      Boolean(zoomInBtn.compareDocumentPosition(pageCounter) & Node.DOCUMENT_POSITION_FOLLOWING),
    ).toBe(true);
    expect(
      Boolean(pageCounter.compareDocumentPosition(findBtn) & Node.DOCUMENT_POSITION_FOLLOWING),
    ).toBe(true);

    // Config & Info start collapsed inside the bottom toolbar
    expect(configToggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByTestId('pdf-viewer-config-panel')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Single Page' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Continuous' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Rotate 90° clockwise' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Info' })).toBeNull();
    expect(screen.queryByTestId('pdf-viewer-info-panel')).toBeNull();

    // Workflow step output registers the PDF file artifact even while Config/Info is collapsed
    const initialArtifact = await getRegisteredStepOutput('pdf-viewer');
    expect(initialArtifact).toMatchObject({
      kind: 'file',
      dataType: 'pdf',
      file: { name: 'first.pdf', type: 'application/pdf' },
    });

    // Clicking Config splits into left (layout, rotate, info) and right (save, share, open with, open pdf) columns
    fireEvent.click(configToggle);
    expect(configToggle).toHaveAttribute('aria-expanded', 'true');
    const configPanel = within(bottomToolbar).getByTestId('pdf-viewer-config-panel');
    const configColumns = within(configPanel).getByTestId('pdf-viewer-config-columns');
    expect(configColumns.className).toContain('grid-cols-2');
    expect(configColumns.className).toContain('divide-x');

    const configLeft = within(configPanel).getByTestId('pdf-viewer-config-left');
    expect(configLeft.className).toContain('items-start');
    expect(within(configLeft).getByRole('button', { name: 'Single Page' })).toBeInTheDocument();
    expect(within(configLeft).getByRole('button', { name: 'Continuous' })).toBeInTheDocument();
    expect(
      within(configLeft).getByRole('button', { name: 'Rotate 90° clockwise' }),
    ).toBeInTheDocument();
    const infoToggle = within(configLeft).getByTestId('pdf-viewer-info-toggle');
    expect(infoToggle).toHaveAttribute('aria-expanded', 'false');

    const configRight = within(configPanel).getByTestId('pdf-viewer-config-actions');
    expect(configRight.className).toContain('items-end');
    expect(within(configRight).getByRole('button', { name: 'Save' })).toBeInTheDocument();
    expect(within(configRight).getByRole('button', { name: 'Share' })).toBeInTheDocument();
    const openWithBtn = within(configRight).getByRole('button', { name: /Open with tool/i });
    expect(openWithBtn).toBeInTheDocument();
    expect(openWithBtn.querySelector('img[src*="favicon.svg"]')).not.toBeNull();
    expect(within(configRight).getByRole('button', { name: 'Open PDF' })).toBeInTheDocument();
    expect(screen.queryByTestId('pdf-viewer-info-panel')).toBeNull();

    // Clicking Info expands metadata details only (no duplicate action buttons)
    fireEvent.click(infoToggle);
    expect(infoToggle).toHaveAttribute('aria-expanded', 'true');
    const infoPanel = within(configPanel).getByTestId('pdf-viewer-info-panel');
    expect(
      Boolean(stage.compareDocumentPosition(infoPanel) & Node.DOCUMENT_POSITION_FOLLOWING),
    ).toBe(true);
    expect(within(infoPanel).getByText('first.pdf')).toBeInTheDocument();
    expect(within(infoPanel).getByText('3 pages')).toBeInTheDocument();
    expect(within(infoPanel).getByText('First Doc')).toBeInTheDocument();
    expect(within(infoPanel).getByText('Ogun Author')).toBeInTheDocument();
    expect(within(infoPanel).queryByRole('button', { name: 'Open PDF' })).toBeNull();
    expect(within(infoPanel).queryByRole('button', { name: 'Save' })).toBeNull();
    expect(within(infoPanel).queryByRole('button', { name: 'Share' })).toBeNull();
    expect(within(infoPanel).queryByRole('button', { name: /Open with tool/i })).toBeNull();

    // Save & Share work directly from Config even with Info collapsed
    fireEvent.click(infoToggle);
    expect(infoToggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(saveSpy).toHaveBeenCalledWith(firstPdf.bytes, 'first.pdf', 'application/pdf');
    });

    fireEvent.click(screen.getByRole('button', { name: 'Share' }));
    await waitFor(() => {
      expect(shareSpy).toHaveBeenCalledWith(firstPdf.bytes, 'first.pdf', 'application/pdf');
    });

    // Open with Tool lists compatible PDF tools and excludes PDF Viewer itself
    fireEvent.click(screen.getByRole('button', { name: /Open with tool/i }));
    const menu = screen.getByRole('menu', { name: /Compatible target tools/i });
    expect(within(menu).getByText('PDF Compress')).toBeInTheDocument();
    expect(within(menu).getByText('PDF Sign & Image Stamp')).toBeInTheDocument();
    expect(within(menu).getByText('PDF Diff & Compare')).toBeInTheDocument();
    expect(within(menu).getByText('PDF Split & Extract Pages')).toBeInTheDocument();
    expect(within(menu).queryByText('PDF Viewer')).toBeNull();

    // Workflow artifact remains registered
    const artifact = await getRegisteredStepOutput('pdf-viewer');
    expect(artifact).toMatchObject({
      kind: 'file',
      dataType: 'pdf',
      file: { name: 'first.pdf', type: 'application/pdf' },
    });

    // Expand Info again, then live re-handoff loads second PDF and collapses Config & Info
    fireEvent.click(infoToggle);
    expect(infoToggle).toHaveAttribute('aria-expanded', 'true');
    const secondPdf = makeLoadedPdf('second.pdf', 'second-bytes');
    act(() => {
      setPendingHandoff({ targetToolId: 'pdf-viewer', files: [secondPdf], source: 'android-share' });
    });
    await waitFor(() => {
      expect(secondDoc.getPageSize).toHaveBeenCalled();
    });
    expect(configToggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByTestId('pdf-viewer-config-panel')).toBeNull();
    fireEvent.click(configToggle);
    const secondConfigPanel = within(bottomToolbar).getByTestId('pdf-viewer-config-panel');
    const secondInfoToggle = within(secondConfigPanel).getByTestId('pdf-viewer-info-toggle');
    expect(secondInfoToggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(secondInfoToggle);
    const secondInfoPanel = within(secondConfigPanel).getByTestId('pdf-viewer-info-panel');
    expect(within(secondInfoPanel).getByText('second.pdf')).toBeInTheDocument();
    expect(within(secondInfoPanel).getByText('1 page')).toBeInTheDocument();
    expect(firstDoc.destroy).toHaveBeenCalled();
  });

  it('supports page navigation, zoom, layout toggle, rotation, search, and outline jumps', async () => {
    const mockDoc = createMockViewerDoc({
      outline: [{ title: 'Chapter 2', page: 2, items: [] }],
    });
    vi.spyOn(pdfViewerEngine, 'openPdfDocument').mockResolvedValue(mockDoc);

    setPendingHandoff({
      targetToolId: 'pdf-viewer',
      files: [makeLoadedPdf('guide.pdf')],
      source: 'smart-drop',
    });

    render(
      <ThemeProvider>
        <MemoryRouter initialEntries={['/pdf-viewer']}>
          <PdfViewerTool />
        </MemoryRouter>
      </ThemeProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('pdf-viewer-page-1')).toBeInTheDocument();
    });

    const pageInput = screen.getByRole('spinbutton', { name: 'Current page' }) as HTMLInputElement;
    expect(pageInput.value).toBe('1');
    expect(screen.queryByRole('button', { name: 'Previous page' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Next page' })).toBeNull();

    // Panning/dragging directly on the PDF stage flips pages (horizontal & vertical touch + mouse drag)
    const stage = screen.getByTestId('pdf-viewer-stage');
    fireEvent.touchStart(stage, { touches: [{ clientX: 250, clientY: 200 }] });
    fireEvent.touchMove(stage, { touches: [{ clientX: 180, clientY: 202 }] });
    fireEvent.touchEnd(stage, { changedTouches: [{ clientX: 120, clientY: 205 }] });
    expect(pageInput.value).toBe('2');
    fireEvent.touchStart(stage, { touches: [{ clientX: 120, clientY: 200 }] });
    fireEvent.touchEnd(stage, { changedTouches: [{ clientX: 250, clientY: 205 }] });
    expect(pageInput.value).toBe('1');

    // Vertical touch pan up/down flips pages when stage has no vertical scroll overflow
    fireEvent.touchStart(stage, { touches: [{ clientX: 200, clientY: 300 }] });
    fireEvent.touchEnd(stage, { changedTouches: [{ clientX: 204, clientY: 180 }] });
    expect(pageInput.value).toBe('2');
    fireEvent.touchStart(stage, { touches: [{ clientX: 200, clientY: 180 }] });
    fireEvent.touchEnd(stage, { changedTouches: [{ clientX: 202, clientY: 300 }] });
    expect(pageInput.value).toBe('1');

    // Desktop mouse drag pan flips pages
    fireEvent.mouseDown(stage, { button: 0, clientX: 300, clientY: 220 });
    fireEvent.mouseMove(stage, { clientX: 220, clientY: 220 });
    fireEvent.mouseUp(stage, { clientX: 160, clientY: 220 });
    expect(pageInput.value).toBe('2');
    fireEvent.mouseDown(stage, { button: 0, clientX: 160, clientY: 220 });
    fireEvent.mouseMove(stage, { clientX: 240, clientY: 220 });
    fireEvent.mouseUp(stage, { clientX: 300, clientY: 220 });
    expect(pageInput.value).toBe('1');

    // Direct page counter jump
    fireEvent.change(pageInput, { target: { value: '3' } });
    expect(pageInput.value).toBe('3');

    // Default layout is Single Page + Fit Page (layout toggle & rotate live inside Config)
    expect(screen.getByRole('button', { name: 'Fit Page' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.queryByTestId('pdf-viewer-page-2')).toBeNull();

    // Zoom controls step cleanly below 100% down to 10% and shrink page box immediately
    const zoomReadout = screen.getByTestId('pdf-viewer-zoom-readout');
    const zoomOutBtn = screen.getByRole('button', { name: 'Zoom out' });
    expect(zoomReadout).toHaveTextContent('Fit');
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    expect(zoomReadout.textContent).toMatch(/%$/);
    const getPageBoxWidth = () => {
      const box = screen.getByTestId('pdf-viewer-page-3').firstElementChild as HTMLElement;
      return parseInt(box.style.width, 10);
    };
    const zoomedInWidth = getPageBoxWidth();
    for (let i = 0; i < 12 && Number.parseInt(zoomReadout.textContent ?? '0', 10) > 10; i++) {
      fireEvent.click(zoomOutBtn);
    }
    expect(zoomReadout).toHaveTextContent('10%');
    expect(zoomOutBtn).toBeDisabled();
    expect(getPageBoxWidth()).toBeLessThan(zoomedInWidth);
    fireEvent.click(screen.getByRole('button', { name: /Fit Width|Width/ }));
    expect(zoomReadout).toHaveTextContent('Fit W');
    expect(zoomOutBtn).not.toBeDisabled();

    // Horizontal touch pan also flips pages in Fit Width mode when stage has no horizontal scroll room
    fireEvent.change(pageInput, { target: { value: '1' } });
    fireEvent.touchStart(stage, { touches: [{ clientX: 260, clientY: 200 }] });
    fireEvent.touchEnd(stage, { changedTouches: [{ clientX: 140, clientY: 200 }] });
    expect(pageInput.value).toBe('2');

    // When zoomed in with horizontal overflow and scrollLeft in the middle, mouse drag pans instead of turning page
    Object.defineProperty(stage, 'scrollWidth', { configurable: true, value: 1200 });
    Object.defineProperty(stage, 'clientWidth', { configurable: true, value: 400 });
    stage.scrollLeft = 300;
    fireEvent.mouseDown(stage, { button: 0, clientX: 300, clientY: 220 });
    fireEvent.mouseMove(stage, { clientX: 200, clientY: 220 });
    fireEvent.mouseUp(stage, { clientX: 150, clientY: 220 });
    expect(pageInput.value).toBe('2');
    expect(stage.scrollLeft).toBe(400);

    fireEvent.click(screen.getByRole('button', { name: 'Fit Page' }));
    expect(zoomReadout).toHaveTextContent('Fit');
    fireEvent.change(pageInput, { target: { value: '3' } });
    expect(pageInput.value).toBe('3');

    // Open Config in the bottom toolbar to access Single Page / Continuous and Rotate
    const bottomToolbar = screen.getByTestId('pdf-viewer-bottom-toolbar');
    const topToolbar = screen.getByTestId('pdf-viewer-toolbar');
    fireEvent.click(within(bottomToolbar).getByRole('button', { name: 'Config' }));
    const configPanel = within(bottomToolbar).getByTestId('pdf-viewer-config-panel');
    expect(within(configPanel).getByRole('button', { name: 'Single Page' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    // Continuous layout renders all page slots; switching back to Single Page shows only current page
    fireEvent.click(within(configPanel).getByRole('button', { name: 'Continuous' }));
    expect(screen.getByTestId('pdf-viewer-page-1')).toBeInTheDocument();
    expect(screen.getByTestId('pdf-viewer-page-2')).toBeInTheDocument();
    expect(screen.getByTestId('pdf-viewer-page-3')).toBeInTheDocument();

    fireEvent.click(within(configPanel).getByRole('button', { name: 'Single Page' }));
    expect(screen.getByTestId('pdf-viewer-page-3')).toBeInTheDocument();
    expect(screen.queryByTestId('pdf-viewer-page-1')).toBeNull();
    fireEvent.click(within(configPanel).getByRole('button', { name: 'Rotate 90° clockwise' }));
    await waitFor(() => {
      expect(mockDoc.renderPageToCanvas).toHaveBeenCalledWith(
        expect.objectContaining({ rotation: 90 }),
      );
    });

    // Outline jump (top toolbar renders above stage with only Outline, no Fullscreen)
    expect(
      Boolean(topToolbar.compareDocumentPosition(stage) & Node.DOCUMENT_POSITION_FOLLOWING),
    ).toBe(true);
    const topToolbarRow = screen.getByTestId('pdf-viewer-toolbar-row');
    expect(topToolbarRow.className).toContain('flex-nowrap');
    expect(topToolbarRow.className).not.toContain('flex-wrap');
    expect(within(topToolbar).queryByRole('button', { name: 'Fullscreen' })).toBeNull();
    expect(within(topToolbar).getByRole('button', { name: 'Outline' })).toBeInTheDocument();
    fireEvent.click(within(topToolbar).getByRole('button', { name: 'Outline' }));
    fireEvent.click(screen.getByRole('button', { name: /Chapter 2/ }));
    expect(pageInput.value).toBe('2');

    // Find in PDF (inside bottom toolbar; closes Config panel)
    fireEvent.click(within(bottomToolbar).getByRole('button', { name: 'Find' }));
    expect(screen.queryByTestId('pdf-viewer-config-panel')).toBeNull();
    const searchInput = within(bottomToolbar).getByRole('searchbox', { name: 'Search inside PDF' });
    expect(within(topToolbar).queryByRole('searchbox', { name: 'Search inside PDF' })).toBeNull();
    fireEvent.change(searchInput, { target: { value: 'needle' } });
    await waitFor(() => {
      expect(within(bottomToolbar).getByText('1 / 1 pages')).toBeInTheDocument();
      expect(pageInput.value).toBe('3');
    });
  });

  it('prompts for password on encrypted PDFs, shows incorrect error, and unlocks cleanly', async () => {
    const unlockedDoc = createMockViewerDoc({ pageTexts: ['Secret content'] });
    const openSpy = vi
      .spyOn(pdfViewerEngine, 'openPdfDocument')
      .mockRejectedValueOnce({ name: 'PasswordException', code: 1 })
      .mockRejectedValueOnce({ name: 'PasswordException', code: 2 })
      .mockResolvedValueOnce(unlockedDoc);

    setPendingHandoff({
      targetToolId: 'pdf-viewer',
      files: [makeLoadedPdf('locked.pdf')],
      source: 'smart-drop',
    });

    render(
      <ThemeProvider>
        <MemoryRouter initialEntries={['/pdf-viewer']}>
          <PdfViewerTool />
        </MemoryRouter>
      </ThemeProvider>,
    );

    await waitFor(() => {
      expect(screen.getByRole('form', { name: 'Unlock password-protected PDF' })).toBeInTheDocument();
    });

    // Config actions remain directly accessible in bottom toolbar even while doc is locked (doc === null)
    const lockedBottomToolbar = screen.getByTestId('pdf-viewer-bottom-toolbar');
    const lockedConfigToggle = within(lockedBottomToolbar).getByTestId('pdf-viewer-config-toggle');
    fireEvent.click(lockedConfigToggle);
    const lockedConfigPanel = within(lockedBottomToolbar).getByTestId('pdf-viewer-config-panel');
    expect(within(lockedConfigPanel).getByRole('button', { name: 'Open PDF' })).toBeInTheDocument();
    expect(
      within(lockedConfigPanel).getByRole('button', { name: /Open with tool/i }),
    ).toBeInTheDocument();
    fireEvent.click(lockedConfigToggle);

    const pwInput = screen.getByLabelText('PDF password');
    fireEvent.change(pwInput, { target: { value: 'wrong' } });
    fireEvent.click(screen.getByRole('button', { name: /Unlock & View/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Incorrect password. Please try again.');
    });

    fireEvent.change(pwInput, { target: { value: 'secret123' } });
    fireEvent.click(screen.getByRole('button', { name: /Unlock & View/i }));

    await waitFor(() => {
      expect(screen.getByTestId('pdf-viewer-page-1')).toBeInTheDocument();
    });
    const lastCall = openSpy.mock.calls[openSpy.mock.calls.length - 1];
    expect(ArrayBuffer.isView(lastCall[0])).toBe(true);
    expect(lastCall[1]).toBe('secret123');
  });

  it('hides all toolbars when the PDF is clicked and reshows them when clicked again', async () => {
    const mockDoc = createMockViewerDoc({
      outline: [{ title: 'Chapter 1', page: 1, items: [] }],
    });
    vi.spyOn(pdfViewerEngine, 'openPdfDocument').mockResolvedValue(mockDoc);

    setPendingHandoff({
      targetToolId: 'pdf-viewer',
      files: [makeLoadedPdf('reader.pdf')],
      source: 'smart-drop',
    });

    render(
      <ThemeProvider>
        <MemoryRouter initialEntries={['/pdf-viewer']}>
          <PdfViewerTool />
        </MemoryRouter>
      </ThemeProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('pdf-viewer-page-1')).toBeInTheDocument();
    });

    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.getByTestId('pdf-viewer-toolbar')).toBeInTheDocument();
    expect(screen.getByTestId('pdf-viewer-bottom-toolbar')).toBeInTheDocument();

    const page = screen.getByTestId('pdf-viewer-page-1');
    const stage = screen.getByTestId('pdf-viewer-stage');

    // Click PDF page -> hides app bar, top outline toolbar, and bottom toolbar
    fireEvent.click(page);
    expect(screen.queryByRole('banner')).toBeNull();
    expect(screen.queryByTestId('pdf-viewer-toolbar')).toBeNull();
    expect(screen.queryByTestId('pdf-viewer-bottom-toolbar')).toBeNull();

    // Click PDF again -> reshows all toolbars
    fireEvent.click(page);
    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.getByTestId('pdf-viewer-toolbar')).toBeInTheDocument();
    expect(screen.getByTestId('pdf-viewer-bottom-toolbar')).toBeInTheDocument();

    // Drag/swipe to flip page does NOT hide toolbars (even if browser fires click afterwards)
    fireEvent.mouseDown(stage, { button: 0, clientX: 300, clientY: 200 });
    fireEvent.mouseMove(stage, { clientX: 200, clientY: 200 });
    fireEvent.mouseUp(stage, { clientX: 140, clientY: 200 });
    fireEvent.click(stage);
    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.getByTestId('pdf-viewer-toolbar')).toBeInTheDocument();
    expect(screen.getByTestId('pdf-viewer-bottom-toolbar')).toBeInTheDocument();

    // Active text selection does NOT toggle toolbars
    const getSelectionSpy = vi.spyOn(window, 'getSelection').mockReturnValue({
      toString: () => 'selected text',
    } as Selection);
    fireEvent.click(stage);
    expect(screen.getByTestId('pdf-viewer-bottom-toolbar')).toBeInTheDocument();
    getSelectionSpy.mockRestore();

    // Hide via click, then reshow with Escape
    fireEvent.click(stage);
    expect(screen.queryByTestId('pdf-viewer-bottom-toolbar')).toBeNull();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.getByTestId('pdf-viewer-toolbar')).toBeInTheDocument();
    expect(screen.getByTestId('pdf-viewer-bottom-toolbar')).toBeInTheDocument();

    // Clean touch tap hides toolbars; touch swipe does NOT trigger toggle
    fireEvent.touchStart(stage, { touches: [{ clientX: 200, clientY: 200 }] });
    fireEvent.touchEnd(stage, { changedTouches: [{ clientX: 202, clientY: 201 }] });
    fireEvent.click(stage);
    expect(screen.queryByTestId('pdf-viewer-bottom-toolbar')).toBeNull();
    fireEvent.touchStart(stage, { touches: [{ clientX: 260, clientY: 200 }] });
    fireEvent.touchMove(stage, { touches: [{ clientX: 160, clientY: 200 }] });
    fireEvent.touchEnd(stage, { changedTouches: [{ clientX: 120, clientY: 200 }] });
    fireEvent.click(stage);
    expect(screen.queryByTestId('pdf-viewer-bottom-toolbar')).toBeNull();
  });
});
