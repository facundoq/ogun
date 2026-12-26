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
  clampZoom,
  computeFitWidthScale,
  highlightSearchMatchesInTextLayer,
  isPasswordRequiredError,
  searchPageTexts,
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
  it('clamps zoom and computes Fit Width scale safely', () => {
    expect(clampZoom(0.1)).toBe(0.5);
    expect(clampZoom(5)).toBe(3);
    expect(clampZoom(1.234)).toBe(1.23);
    expect(clampZoom(Number.NaN)).toBe(1);

    expect(computeFitWidthScale(612, 800, 32)).toBe(1.25);
    expect(computeFitWidthScale(612, 100, 32)).toBe(0.5);
    expect(computeFitWidthScale(612, 4000, 32)).toBe(3);
    expect(computeFitWidthScale(0, 800)).toBe(1);
    expect(computeFitWidthScale(612, 0)).toBe(1);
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

  it('routes Android single-PDF share/view intents directly to /pdf-viewer and others to /', async () => {
    let latestPath = '/';
    render(
      <ThemeProvider>
        <MemoryRouter initialEntries={['/']}>
          <NativeShareListener />
          <LocationProbe
            onChange={(p) => {
              latestPath = p;
            }}
          />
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
      expect(latestPath).toBe('/pdf-viewer');
    });
    const handoff = consumePendingHandoff('pdf-viewer');
    expect(handoff?.files?.[0].name).toBe('manual.pdf');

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

  it('navigates directly to /pdf-viewer when selecting a single PDF in SmartDropHub, and stays on / for 2 PDFs', async () => {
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
      expect(screen.getByText('first.pdf')).toBeInTheDocument();
      expect(screen.getByTestId('pdf-viewer-page-1')).toBeInTheDocument();
    });
    expect(screen.getByText('3 pages')).toBeInTheDocument();
    expect(openSpy).toHaveBeenCalledTimes(1);

    // Save & Share
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(saveSpy).toHaveBeenCalledWith(firstPdf.bytes, 'first.pdf', 'application/pdf');
    });

    fireEvent.click(screen.getByRole('button', { name: 'Share' }));
    await waitFor(() => {
      expect(shareSpy).toHaveBeenCalledWith(firstPdf.bytes, 'first.pdf', 'application/pdf');
    });

    // Workflow step output registers the PDF file artifact
    const artifact = await getRegisteredStepOutput('pdf-viewer');
    expect(artifact).toMatchObject({
      kind: 'file',
      dataType: 'pdf',
      file: { name: 'first.pdf', type: 'application/pdf' },
    });

    // Open with Tool lists compatible PDF tools and excludes PDF Viewer itself
    fireEvent.click(screen.getByRole('button', { name: /Open with tool/i }));
    const menu = screen.getByRole('menu', { name: /Compatible target tools/i });
    expect(within(menu).getByText('PDF Compress')).toBeInTheDocument();
    expect(within(menu).getByText('PDF Sign & Image Stamp')).toBeInTheDocument();
    expect(within(menu).getByText('PDF Diff & Compare')).toBeInTheDocument();
    expect(within(menu).getByText('PDF Split & Extract Pages')).toBeInTheDocument();
    expect(within(menu).queryByText('PDF Viewer')).toBeNull();

    // Live re-handoff while PdfViewerTool is already mounted loads the second PDF
    const secondPdf = makeLoadedPdf('second.pdf', 'second-bytes');
    act(() => {
      setPendingHandoff({ targetToolId: 'pdf-viewer', files: [secondPdf], source: 'android-share' });
    });
    await waitFor(() => {
      expect(screen.getByText('second.pdf')).toBeInTheDocument();
      expect(screen.getByText('1 page')).toBeInTheDocument();
    });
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

    // Page navigation
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    expect(pageInput.value).toBe('2');
    fireEvent.click(screen.getByRole('button', { name: 'Previous page' }));
    expect(pageInput.value).toBe('1');
    fireEvent.change(pageInput, { target: { value: '3' } });
    expect(pageInput.value).toBe('3');

    // Zoom controls
    const zoomReadout = screen.getByTestId('pdf-viewer-zoom-readout');
    expect(zoomReadout).toHaveTextContent('Fit');
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    expect(zoomReadout.textContent).toMatch(/%$/);
    fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }));
    fireEvent.click(screen.getByRole('button', { name: 'Fit Width' }));
    expect(zoomReadout).toHaveTextContent('Fit');

    // Single page layout & rotation
    fireEvent.click(screen.getByRole('button', { name: 'Single Page' }));
    expect(screen.getByTestId('pdf-viewer-page-3')).toBeInTheDocument();
    expect(screen.queryByTestId('pdf-viewer-page-1')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Rotate 90° clockwise' }));
    await waitFor(() => {
      expect(mockDoc.renderPageToCanvas).toHaveBeenCalledWith(
        expect.objectContaining({ rotation: 90 }),
      );
    });

    // Outline jump
    fireEvent.click(screen.getByRole('button', { name: 'Outline' }));
    fireEvent.click(screen.getByRole('button', { name: /Chapter 2/ }));
    expect(pageInput.value).toBe('2');

    // Find in PDF
    fireEvent.click(screen.getByRole('button', { name: 'Find' }));
    const searchInput = screen.getByRole('searchbox', { name: 'Search inside PDF' });
    fireEvent.change(searchInput, { target: { value: 'needle' } });
    await waitFor(() => {
      expect(screen.getByText('1 / 1 pages')).toBeInTheDocument();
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
});
