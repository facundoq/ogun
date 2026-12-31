import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Capacitor } from '@capacitor/core';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import {
  ANDROID_APK_URL,
  ErrorBanner,
  extractErrorLocation,
  GITHUB_REPO_URL,
  OGUN_LOGO_MARK_SRC,
  OgunLoader,
  OptionGroup,
  PreviewCanvas,
  ProgressOverlay,
  ResultStatBar,
  TextWorkbench,
  ThemeProvider,
  ToolShell,
} from '../components/ui';
import { buildVideoConvertArgs } from '../engines/media';
import { MOBILE_NATIVE_THRESHOLD_BYTES, shouldUseNativeStreaming } from '../engines/nativeRouter';
import HomePage from '../pages/HomePage';
import PrivacyPolicyPage from '../pages/PrivacyPolicyPage';
import * as platform from '../platform';
import { AI_MODEL_CATALOG, formatModelSize } from '../platform/modelCache';
import {
  CATEGORY_COLORS,
  getFavoriteToolIds,
  getFavoriteTools,
  getToolById,
  recordRecentTool,
  searchTools,
  toggleFavoriteTool,
  TOOL_CATEGORIES,
  TOOL_REGISTRY,
  type ToolCategory,
} from '../registry/tools';
import {
  buildMergedPdfFilename,
  buildPdfOutputFilename,
  ExtractedImagesList,
  isCannotCompressPdf,
} from '../tools/pdf-studio';

describe('Tool Registry & Core UI Primitives', () => {
  it('registers all 4 Phase 0 pilot tools with valid CLI templates', () => {
    expect(TOOL_REGISTRY.length).toBeGreaterThanOrEqual(4);
    for (const tool of TOOL_REGISTRY) {
      const cli = tool.cliTemplate();
      if (
        tool.id === 'img-paint' ||
        tool.id === 'calc-stats' ||
        tool.id === 'calc-compound' ||
        tool.id === 'calc-loan' ||
        tool.id === 'net-url' ||
        tool.id === 'design-css-gen' ||
        tool.id === 'doc-markdown' ||
        tool.id === 'doc-explorer' ||
        tool.id === 'doc-viewer' ||
        tool.id === 'sheet-viewer' ||
        tool.id === 'slides-viewer' ||
        tool.id === 'img-obfuscate' ||
        tool.id === 'img-compare' ||
        tool.id === 'img-collage' ||
        tool.id === 'pdf-viewer' ||
        tool.id === 'pdf-diff' ||
        tool.id === 'pdf-to-images' ||
        tool.id === 'pdf-text' ||
        tool.id === 'audio-edit' ||
        tool.id === 'video-frames' ||
        tool.id === 'video-edit'
      ) {
        expect(cli).toBeUndefined();
      } else {
        expect(cli).toMatch(/^ogun /);
      }
    }
    expect(searchTools('blake3').map((t) => t.id)).toContain('crypto-hash');
    expect(searchTools('reverse', 'gif').map((t) => t.id)).toContain('gif-reverse');
    expect(searchTools('speed', 'gif').map((t) => t.id)).toContain('gif-speed');
  });

  it('renders HomePage with all pilot tools', () => {
    render(
      <ThemeProvider>
        <MemoryRouter>
          <HomePage />
        </MemoryRouter>
      </ThemeProvider>,
    );
    expect(screen.getByText('Ogun Tools: 100% local and private')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Drop or paste anything' })).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: /Category .+ \(\d+ tools? available\)/i }),
    ).toBeNull();
    expect(screen.queryByText('Hash & Checksum Generator')).toBeNull();
    expect(screen.queryByText('GIF Player & Inspector')).toBeNull();

    const mainEl = screen.getByRole('main');
    const heroLogo = within(mainEl).getByAltText('Ogun Tools logo') as HTMLImageElement;
    expect(heroLogo.getAttribute('src')).toBe(OGUN_LOGO_MARK_SRC);
    expect(heroLogo.closest('button')).toBeNull();
    expect(heroLogo.parentElement).toContainElement(
      screen.getByRole('heading', { name: 'Ogun Tools: 100% local and private' }),
    );

    // Header has Config button to the right of the search bar; expandable section opens between header and main
    const header = screen.getByRole('banner');
    expect(header).not.toHaveTextContent(/Offline Ready/i);
    const navIcon = header.querySelector('img');
    expect(navIcon?.getAttribute('src')).toBe(OGUN_LOGO_MARK_SRC);
    expect(OGUN_LOGO_MARK_SRC).toMatch(/favicon\.svg$/);

    const footer = screen.getByRole('contentinfo');
    expect(within(footer).queryByRole('link', { name: /Android APK/i })).not.toBeInTheDocument();
    expect(within(footer).queryByRole('link', { name: /GitHub/i })).not.toBeInTheDocument();
    expect(within(footer).queryByRole('link', { name: /Configuration/i })).not.toBeInTheDocument();
    expect(within(footer).queryByRole('link', { name: 'CLI' })).not.toBeInTheDocument();
    expect(within(footer).queryByRole('button', { name: /Dark|Light|System/i })).not.toBeInTheDocument();
    expect(footer).not.toHaveTextContent(/Powered by Rust WebAssembly/i);
    expect(footer).toHaveTextContent(/Build v\d+\.\d+\.\d+/);
    expect(footer).toHaveTextContent(/Built:/i);
    expect(footer).toHaveTextContent(/Commit:/i);
    expect(footer).toHaveTextContent(/\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2} UTC/);
    expect(screen.getByRole('main')).not.toHaveTextContent(/WebAssembly|Rust WASM|\$ ogun/i);

    // Address-style search bar and Config button live in the header (Config to the right of search)
    const searchInput = screen.getByRole('combobox', { name: /Search tools or enter path/i });
    const configBtn = within(header).getByRole('button', { name: /Configuration/i });
    expect(header).toContainElement(searchInput);
    expect(header).toContainElement(configBtn);
    expect(
      searchInput.compareDocumentPosition(configBtn) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.queryByLabelText('Filter tools')).not.toBeInTheDocument();

    // Expandable configuration section opens between header and main with distinct surface class
    expect(screen.queryByRole('region', { name: 'Configuration' })).not.toBeInTheDocument();
    fireEvent.click(configBtn);
    const configPanel = screen.getByRole('region', { name: 'Configuration' });
    expect(configPanel.className).toContain('bg-surface-config');
    expect(
      header.compareDocumentPosition(configPanel) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      configPanel.compareDocumentPosition(screen.getByRole('main')) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    // Offline plugin/model management controls and offline badge are removed from Config
    expect(
      within(configPanel).queryByRole('link', { name: /Tool Plugins & Models/i }),
    ).not.toBeInTheDocument();
    expect(
      within(configPanel).queryByRole('switch', { name: /Preload plugins & models/i }),
    ).not.toBeInTheDocument();
    expect(within(configPanel).queryByText('Offline')).not.toBeInTheDocument();
    const githubLink = within(configPanel).getByRole('link', { name: /GitHub/i });
    // Android APK download button is hidden on non-Android platforms
    expect(within(configPanel).queryByRole('link', { name: /Android APK/i })).not.toBeInTheDocument();
    expect(githubLink).toHaveAttribute('href', GITHUB_REPO_URL);
    expect(within(configPanel).getByRole('link', { name: 'CLI' })).toBeInTheDocument();
    expect(configPanel).toHaveTextContent(/Powered by Rust WebAssembly/i);
    expect(configPanel).toHaveTextContent(
      /Ogun Tools v\d+\.\d+\.\d+ · \d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2} UTC/,
    );
    const wasmInfoBtn = within(configPanel).getByRole('button', {
      name: /What does Powered by Rust WebAssembly mean/i,
    });
    expect(wasmInfoBtn).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(wasmInfoBtn);
    expect(wasmInfoBtn).toHaveAttribute('aria-expanded', 'true');
    expect(within(configPanel).getByRole('note')).toHaveTextContent(/sandboxed bytecode/i);
    expect(within(configPanel).getByRole('button', { name: 'Dark' })).toBeInTheDocument();
    expect(within(configPanel).getByRole('button', { name: 'Light' })).toBeInTheDocument();
    expect(within(configPanel).getByRole('button', { name: 'System' })).toBeInTheDocument();

    // Even when navigator.onLine is false, Config button & panel show normal UI (no offline badge)
    const origOnLine = Object.getOwnPropertyDescriptor(window.navigator, 'onLine');
    try {
      Object.defineProperty(window.navigator, 'onLine', {
        configurable: true,
        get: () => false,
      });
      fireEvent(window, new Event('offline'));
      expect(screen.getByRole('button', { name: 'Configuration' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Configuration \(Offline\)/i })).toBeNull();
      expect(within(configPanel).queryByText('Offline')).not.toBeInTheDocument();
    } finally {
      if (origOnLine) {
        Object.defineProperty(window.navigator, 'onLine', origOnLine);
      }
      fireEvent(window, new Event('online'));
    }

    fireEvent.click(configBtn);
    expect(screen.queryByRole('region', { name: 'Configuration' })).not.toBeInTheDocument();

    fireEvent.focus(searchInput);
    fireEvent.change(searchInput, { target: { value: '/barcode' } });
    expect(screen.getByRole('listbox', { name: 'Matching tools' })).toHaveTextContent(
      'QR Code & Barcode Generator',
    );

    const dropHub = screen.getByRole('region', { name: 'Drop or paste anything' });
    const aboutHeading = screen.getByRole('heading', { name: 'Ogun Tools: 100% local and private' });
    expect(
      Boolean(searchInput.compareDocumentPosition(aboutHeading) & Node.DOCUMENT_POSITION_FOLLOWING),
    ).toBe(true);
    expect(
      Boolean(aboutHeading.compareDocumentPosition(dropHub) & Node.DOCUMENT_POSITION_FOLLOWING),
    ).toBe(true);

    // Search results render in the main section only while a query is active, with no Category heading
    expect(
      screen.queryByRole('heading', { name: /Category .+ \(\d+ tools? available\)/i }),
    ).toBeNull();
    const searchResults = screen.getByRole('region', { name: 'Search results' });
    expect(within(searchResults).getByText('QR Code & Barcode Generator')).toBeInTheDocument();

    fireEvent.change(searchInput, { target: { value: '' } });
    expect(screen.queryByRole('region', { name: 'Search results' })).toBeNull();
    expect(
      screen.queryByRole('heading', { name: /Category .+ \(\d+ tools? available\)/i }),
    ).toBeNull();
  });

  it('renders ErrorBanner and ResultStatBar cleanly', () => {
    render(
      <>
        <ErrorBanner error={{ code: 'UnsupportedFormat', message: 'Not a GIF' }} />
        <ResultStatBar beforeBytes={2048} afterBytes={1024} durationMs={14} />
        <ProgressOverlay visible progress={{ current: 1, total: 2, stage: 'Hashing...' }} />
        <OgunLoader size="lg" label="Loading tool..." />
      </>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Not a GIF');
    expect(screen.getByText('(-50%)')).toBeInTheDocument();
    expect(screen.getByText('14 ms')).toBeInTheDocument();
    expect(screen.getByText('Hashing...')).toBeInTheDocument();
    expect(screen.getByText('Loading tool...')).toBeInTheDocument();
    const loaderImg = screen.getByAltText('Loading') as HTMLImageElement;
    expect(loaderImg.getAttribute('src')).toBe(OGUN_LOGO_MARK_SRC);
  });

  it('hides CLI command by default in ToolShell, shows it when toggled on with an info disclosure, and places actionBar between input and output', () => {
    localStorage.clear();
    const hashTool = getToolById('crypto-hash');
    render(
      <ThemeProvider>
        <MemoryRouter initialEntries={['/hash']}>
          <ToolShell
            tool={hashTool}
            cliCommand="ogun crypto hash - --all"
            inputPanel={<div>input-zone</div>}
            actionBar={<button type="button">Run Action</button>}
            outputPanel={<div>output-zone</div>}
          />
        </MemoryRouter>
      </ThemeProvider>,
    );

    const main = screen.getByRole('main');
    const footer = screen.getByRole('contentinfo');
    expect(within(footer).queryByText('Local')).not.toBeInTheDocument();
    expect(within(footer).queryByRole('button', { name: 'CLI' })).not.toBeInTheDocument();

    const inputEl = within(main).getByText('input-zone');
    const actionBtn = within(main).getByRole('button', { name: 'Run Action' });
    const outputEl = within(main).getByText('output-zone');
    expect(Boolean(inputEl.compareDocumentPosition(actionBtn) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
    expect(Boolean(actionBtn.compareDocumentPosition(outputEl) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);

    // CLI command is hidden by default
    expect(within(main).queryByRole('region', { name: 'CLI command' })).not.toBeInTheDocument();

    // Local badge, Powered by Rust WebAssembly, version, and Show CLI toggle live inside the Config panel
    fireEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: /Configuration/i }));
    const configPanel = screen.getByRole('region', { name: 'Configuration' });
    expect(within(configPanel).getByText('Local')).toBeInTheDocument();
    expect(configPanel).toHaveTextContent(/Powered by Rust WebAssembly/i);
    expect(configPanel).toHaveTextContent(
      /Ogun Tools v\d+\.\d+\.\d+ · \d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2} UTC/,
    );

    // Toggling Show CLI command on reveals the CLI command section after output with info disclosure
    const cliToggle = within(configPanel).getByRole('switch', { name: /Show CLI command/i });
    expect(cliToggle.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(cliToggle);
    expect(cliToggle.getAttribute('aria-checked')).toBe('true');

    const cliRegion = within(main).getByRole('region', { name: 'CLI command' });
    expect(Boolean(outputEl.compareDocumentPosition(cliRegion) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
    expect(within(cliRegion).getByText('$ ogun crypto hash - --all')).toBeInTheDocument();
    expect(within(cliRegion).queryByText(/command-line app/i)).not.toBeInTheDocument();
    const infoBtn = within(cliRegion).getByRole('button', { name: 'About ogun CLI' });
    expect(infoBtn.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(infoBtn);
    expect(infoBtn.getAttribute('aria-expanded')).toBe('true');
    expect(within(cliRegion).getByText(/command-line app/i)).toBeInTheDocument();

    // Toggling Show CLI command back off hides it again
    fireEvent.click(cliToggle);
    expect(cliToggle.getAttribute('aria-checked')).toBe('false');
    expect(within(main).queryByRole('region', { name: 'CLI command' })).not.toBeInTheDocument();
    localStorage.clear();
  });

  it('formats merged PDF filenames as name_date_n.pdf using up to 10 chars of the first file', () => {
    const fixedDate = new Date(2026, 11, 6); // 2026-12-06 local
    expect(buildMergedPdfFilename('invoice_123456789.pdf', 3, fixedDate)).toBe(
      'invoice_12_2026-12-06_3.pdf',
    );
    expect(buildMergedPdfFilename('My Report Final.pdf', 2, fixedDate)).toBe(
      'My_Report_2026-12-06_2.pdf',
    );
    expect(buildMergedPdfFilename('doc.pdf', 4, fixedDate)).toBe('doc_2026-12-06_4.pdf');
  });

  it('flags PDF compress as cannot compress when reduction is < 1% or output is larger', () => {
    expect(isCannotCompressPdf(1000, 1050)).toBe(true);
    expect(isCannotCompressPdf(1000, 1000)).toBe(true);
    expect(isCannotCompressPdf(1000, 991)).toBe(true);
    expect(isCannotCompressPdf(1000, 990)).toBe(false);
    expect(isCannotCompressPdf(1000, 800)).toBe(false);
  });

  it('respects original filenames across all PDF tool outputs', () => {
    expect(buildPdfOutputFilename('rotate', 'Annual Report.pdf', 1, [])).toBe(
      'Annual Report_rotated.pdf',
    );
    expect(buildPdfOutputFilename('compress', 'slides.pdf', 1, [])).toBe('slides_compressed.pdf');
    expect(buildPdfOutputFilename('stamp', 'contract.pdf', 1, [])).toBe('contract_watermarked.pdf');
    expect(buildPdfOutputFilename('unlock', 'bank.pdf', 1, [])).toBe('bank_unlocked.pdf');
    expect(buildPdfOutputFilename('extract', 'brochure.pdf', 1, [], 'zip')).toBe('brochure.zip');
    expect(buildPdfOutputFilename('fromImages', 'scan_01.png', 1, [])).toBe('scan_01.pdf');
    expect(buildPdfOutputFilename('split', 'handbook.pdf', 1, ['1-2', '4'])).toBe(
      'handbook_p1-2_4.pdf',
    );
  });

  it('builds FFmpeg args for codecs, custom resolution, downscaling, and audio removal', () => {
    expect(
      buildVideoConvertArgs('input.mp4', 'output.mp4', {
        outputFormat: 'mp4',
        maxHeight: 720,
        removeAudio: true,
      }),
    ).toEqual([
      '-i',
      'input.mp4',
      '-vf',
      "scale=-2:'min(ih,720)'",
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-pix_fmt',
      'yuv420p',
      '-an',
      '-movflags',
      '+faststart',
      'output.mp4',
    ]);

    expect(
      buildVideoConvertArgs('input.mp4', 'output.mp4', {
        outputFormat: 'mp4',
        videoCodec: 'libx264',
        customWidth: 1025,
        customHeight: 577,
      }),
    ).toEqual([
      '-i',
      'input.mp4',
      '-vf',
      'scale=1024:576',
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-pix_fmt',
      'yuv420p',
      '-movflags',
      '+faststart',
      'output.mp4',
    ]);

    expect(
      buildVideoConvertArgs('input.mp4', 'output.webm', {
        outputFormat: 'webm',
        videoCodec: 'libvpx',
        customWidth: 1280,
      }),
    ).toEqual([
      '-i',
      'input.mp4',
      '-vf',
      'scale=1280:-2',
      '-c:v',
      'libvpx',
      '-b:v',
      '1M',
      '-c:a',
      'libvorbis',
      'output.webm',
    ]);

    expect(
      buildVideoConvertArgs('input.mp4', 'output.mkv', {
        outputFormat: 'mkv',
        videoCodec: 'copy',
      }),
    ).toEqual(['-i', 'input.mp4', '-c:v', 'copy', 'output.mkv']);

    // WebM Auto explicitly selects VP8 (libvpx) + Vorbis rather than broken WASM VP9
    expect(
      buildVideoConvertArgs('input.mp4', 'output.webm', {
        outputFormat: 'webm',
      }),
    ).toEqual(['-i', 'input.mp4', '-c:v', 'libvpx', '-b:v', '1M', '-c:a', 'libvorbis', 'output.webm']);
  });

  it('shows only favorite tools on HomePage and omits recently used tools', () => {
    localStorage.clear();
    recordRecentTool('crypto-hash');
    recordRecentTool('pdf-merge');
    recordRecentTool('text-diff');

    // With no favorites, recent tools do not render a Favorites or Recently Used section
    const { unmount } = render(
      <ThemeProvider>
        <MemoryRouter>
          <HomePage />
        </MemoryRouter>
      </ThemeProvider>,
    );
    expect(screen.queryByRole('region', { name: 'Favorite tools' })).toBeNull();
    expect(screen.queryByText('Recently Used')).toBeNull();
    unmount();

    toggleFavoriteTool('pdf-merge');
    toggleFavoriteTool('gif-reverse');
    expect(getFavoriteToolIds()).toEqual(['pdf-merge', 'gif-reverse']);
    expect(getFavoriteTools().map((t) => t.id)).toEqual(['pdf-merge', 'gif-reverse']);

    render(
      <ThemeProvider>
        <MemoryRouter>
          <HomePage />
        </MemoryRouter>
      </ThemeProvider>,
    );

    const dropHub = screen.getByRole('region', { name: 'Drop or paste anything' });
    const favSection = screen.getByRole('region', { name: 'Favorite tools' });
    expect(
      Boolean(dropHub.compareDocumentPosition(favSection) & Node.DOCUMENT_POSITION_FOLLOWING),
    ).toBe(true);
    const links = within(favSection).getAllByRole('link');
    expect(links.map((l) => l.textContent)).toEqual(['PDF Merge', 'GIF Reverser']);
    expect(screen.queryByText('Recently Used')).toBeNull();

    // Unfavoriting PDF Merge via search results removes it completely (no fallback to recent history)
    const searchInput = screen.getByRole('combobox', { name: /Search tools or enter path/i });
    fireEvent.change(searchInput, { target: { value: 'PDF Merge' } });
    fireEvent.click(screen.getByRole('button', { name: 'Remove PDF Merge from favorites' }));
    fireEvent.change(searchInput, { target: { value: '' } });
    const updatedLinks = within(screen.getByRole('region', { name: 'Favorite tools' })).getAllByRole('link');
    expect(updatedLinks.map((l) => l.textContent)).toEqual(['GIF Reverser']);

    // Unfavoriting the last favorite hides the Favorites section completely
    fireEvent.change(searchInput, { target: { value: 'GIF Reverser' } });
    fireEvent.click(screen.getByRole('button', { name: 'Remove GIF Reverser from favorites' }));
    fireEvent.change(searchInput, { target: { value: '' } });
    expect(screen.queryByRole('region', { name: 'Favorite tools' })).toBeNull();
    localStorage.clear();
  });

  it('collapses web intro after first tool use, toggles via title click, and hides intro on non-web platforms', () => {
    localStorage.clear();
    const origDesktop = (window as { ogunDesktop?: unknown }).ogunDesktop;

    try {
      // Web with no recent tool usage: starts expanded and toggles on title click
      const { unmount } = render(
        <ThemeProvider>
          <MemoryRouter>
            <HomePage />
          </MemoryRouter>
        </ThemeProvider>,
      );
      const expandBtn = screen.getByRole('button', {
        name: 'Ogun Tools: 100% local and private',
      });
      expect(expandBtn).toHaveAttribute('aria-expanded', 'true');
      expect(
        screen.getByText(/fast, open-source, 100% local utility suite/i),
      ).toBeInTheDocument();

      fireEvent.click(expandBtn);
      expect(expandBtn).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByText(/fast, open-source, 100% local utility suite/i)).toBeNull();

      fireEvent.click(expandBtn);
      expect(expandBtn).toHaveAttribute('aria-expanded', 'true');
      expect(
        screen.getByText(/fast, open-source, 100% local utility suite/i),
      ).toBeInTheDocument();
      unmount();

      // Web after using at least one tool: starts collapsed and opens when clicking title
      recordRecentTool('crypto-hash');
      const { unmount: unmountCollapsed } = render(
        <ThemeProvider>
          <MemoryRouter>
            <HomePage />
          </MemoryRouter>
        </ThemeProvider>,
      );
      const collapsedBtn = screen.getByRole('button', {
        name: 'Ogun Tools: 100% local and private',
      });
      expect(collapsedBtn).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByText(/fast, open-source, 100% local utility suite/i)).toBeNull();

      fireEvent.click(collapsedBtn);
      expect(collapsedBtn).toHaveAttribute('aria-expanded', 'true');
      expect(
        screen.getByText(/fast, open-source, 100% local utility suite/i),
      ).toBeInTheDocument();

      fireEvent.click(collapsedBtn);
      expect(collapsedBtn).toHaveAttribute('aria-expanded', 'false');
      unmountCollapsed();

      // Direct isWebPlatform() checks for native mobile and Electron desktop
      expect(platform.isWebPlatform()).toBe(true);
      const nativeSpy = vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
      expect(platform.isWebPlatform()).toBe(false);
      nativeSpy.mockRestore();

      (window as { ogunDesktop?: unknown }).ogunDesktop = {};
      expect(platform.isWebPlatform()).toBe(false);
      delete (window as { ogunDesktop?: unknown }).ogunDesktop;

      // Non-web HomePage hides both title card and explanation completely
      const webSpy = vi.spyOn(platform, 'isWebPlatform').mockReturnValue(false);
      render(
        <ThemeProvider>
          <MemoryRouter>
            <HomePage />
          </MemoryRouter>
        </ThemeProvider>,
      );
      expect(screen.queryByRole('region', { name: 'About Ogun Tools' })).toBeNull();
      expect(screen.queryByText('Ogun Tools: 100% local and private')).toBeNull();
      expect(screen.queryByText(/fast, open-source, 100% local utility suite/i)).toBeNull();
      expect(screen.getByRole('heading', { level: 1, name: 'Ogun Tools' })).toHaveClass('sr-only');
      webSpy.mockRestore();
    } finally {
      if (origDesktop === undefined) {
        delete (window as { ogunDesktop?: unknown }).ogunDesktop;
      } else {
        (window as { ogunDesktop?: unknown }).ogunDesktop = origDesktop;
      }
      vi.restoreAllMocks();
      localStorage.clear();
    }
  });

  it('covers all categories, 98 separated tools, native router threshold, and AI model catalog', () => {
    expect(TOOL_CATEGORIES).toHaveLength(15);
    expect(TOOL_REGISTRY).toHaveLength(98);
    expect(getToolById('img-paint').name).toBe('Pixel Image Editor & Drawing');
    expect(searchTools('sumopaint', 'image').map((t) => t.id)).toContain('img-paint');
    const categoryColorSet = new Set(
      TOOL_CATEGORIES.filter((c): c is { id: ToolCategory; label: string; emoji: string } => c.id !== 'all').map(
        (c) => CATEGORY_COLORS[c.id].color,
      ),
    );
    expect(categoryColorSet.size).toBe(14);
    expect(getToolById('calc-scientific').category).toBe('math');
    expect(getToolById('calc-units').category).toBe('math');
    expect(getToolById('calc-stats').category).toBe('math');
    expect(getToolById('calc-compound').category).toBe('math');
    expect(getToolById('calc-subnet').category).toBe('network');
    expect(TOOL_REGISTRY.some((t) => t.id === 'calc-ip')).toBe(false);
    const indexHtml = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8');
    expect(indexHtml).not.toContain('api.ipify.org');
    expect(getToolById('calc-programmer').category).toBe('dev');
    expect(getToolById('calc-chmod').category).toBe('dev');
    expect(getToolById('calc-date').category).toBe('time');
    expect(getToolById('calc-timestamp').category).toBe('time');
    expect(getToolById('calc-clock').category).toBe('time');
    expect(getToolById('calc-bill').category).toBe('everyday');
    expect(getToolById('calc-pomodoro').category).toBe('everyday');
    expect(getToolById('barcode-scan').category).toBe('everyday');
    expect(searchTools('ffmpeg', 'media').map((t) => t.id)).toContain('video-convert');
    expect(searchTools('ocr', 'image').map((t) => t.id)).toContain('ai-ocr');
    expect(searchTools('chroma', 'image').map((t) => t.id)).toContain('ai-bg-remove');

    // Web runtime never invokes native mobile streaming even above threshold
    expect(MOBILE_NATIVE_THRESHOLD_BYTES).toBe(200 * 1024 * 1024);
    expect(shouldUseNativeStreaming(500 * 1024 * 1024)).toBe(false);

    expect(AI_MODEL_CATALOG.length).toBeGreaterThanOrEqual(3);
    for (const model of AI_MODEL_CATALOG) {
      expect(formatModelSize(model)).toMatch(/^~/);
    }

    // All tool paths and aliases are short (no /tools/ prefix) and globally unique
    const seen = new Set<string>([
      '/',
      '/offline',
      '/pre-install',
      '/settings/offline',
      '/share-target',
      '/privacy',
      '/privacy-policy',
      '/workflows',
      '/workflow',
    ]);
    for (const tool of TOOL_REGISTRY) {
      expect(tool.path).toMatch(/^\/[a-z0-9-]+$/);
      expect(tool.path).not.toMatch(/^\/tools\//);
      expect(seen.has(tool.path)).toBe(false);
      seen.add(tool.path);
      for (const alias of tool.aliases) {
        expect(alias).toMatch(/^\/[a-z0-9-]+$/);
        expect(seen.has(alias)).toBe(false);
        seen.add(alias);
      }
    }
  });

  it('maintains WCAG AAA contrast and distinct colors across all 11 categories in light and dark themes', () => {
    const css = readFileSync(resolve(__dirname, '../styles/tokens.css'), 'utf8');
    const parseVars = (blockRegex: RegExp): Record<string, string> => {
      const match = css.match(blockRegex);
      expect(match).not.toBeNull();
      const vars: Record<string, string> = {};
      for (const m of match![1].matchAll(/(--[\w-]+):\s*(#[0-9A-Fa-f]{6})/g)) {
        vars[m[1]] = m[2].toUpperCase();
      }
      return vars;
    };
    const relLum = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => {
        const c = parseInt(hex.slice(i, i + 2), 16) / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const contrast = (a: string, b: string) => {
      const [l1, l2] = [relLum(a), relLum(b)].sort((x, y) => y - x);
      return (l1 + 0.05) / (l2 + 0.05);
    };

    const categories = TOOL_CATEGORIES.filter(
      (c): c is { id: ToolCategory; label: string; emoji: string } => c.id !== 'all',
    ).map((c) => c.id);

    for (const [themeName, regex] of [
      ['light', /:root\s*\{([\s\S]*?)\}/],
      ['dark', /\.dark\s*\{([\s\S]*?)\}/],
    ] as const) {
      const vars = parseVars(regex);
      const onSolid = vars['--cat-on-solid'];
      const canvasBg = vars['--surface-canvas'];
      const cardBg = vars['--surface-card'];
      const subtleBg = vars['--surface-subtle'];
      const configBg = vars['--surface-config'];
      const accentSoft = vars['--accent-soft'];

      // Core text & status tokens meet WCAG 2.1 AA (>= 4.5:1) across all surfaces
      for (const bg of [canvasBg, cardBg, subtleBg, configBg]) {
        expect(contrast(vars['--text-primary'], bg), `${themeName} text-primary`).toBeGreaterThanOrEqual(7.0);
        expect(contrast(vars['--text-muted'], bg), `${themeName} text-muted`).toBeGreaterThanOrEqual(4.5);
        expect(contrast(vars['--border-default'], bg), `${themeName} border-default`).toBeGreaterThanOrEqual(3.0);
        expect(contrast(vars['--border-strong'], bg), `${themeName} border-strong`).toBeGreaterThanOrEqual(3.0);
      }
      expect(contrast(vars['--accent'], cardBg), `${themeName} accent/card`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(vars['--accent'], subtleBg), `${themeName} accent/subtle`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(vars['--accent'], accentSoft), `${themeName} accent/soft`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(vars['--accent-foreground'], vars['--accent']), `${themeName} on-accent`).toBeGreaterThanOrEqual(4.5);
      for (const statusKey of ['--status-success', '--status-warning', '--status-danger']) {
        expect(contrast(vars[statusKey], cardBg), `${themeName} ${statusKey}/card`).toBeGreaterThanOrEqual(4.5);
        expect(contrast(vars[statusKey], subtleBg), `${themeName} ${statusKey}/subtle`).toBeGreaterThanOrEqual(4.5);
      }

      const fgSet = new Set<string>();
      const softSet = new Set<string>();

      for (const cat of categories) {
        const fg = vars[`--cat-${cat}`];
        const soft = vars[`--cat-${cat}-soft`];
        const border = vars[`--cat-${cat}-border`];
        expect(fg, `${themeName} --cat-${cat}`).toBeDefined();
        expect(soft, `${themeName} --cat-${cat}-soft`).toBeDefined();
        expect(border, `${themeName} --cat-${cat}-border`).toBeDefined();

        expect(contrast(fg, soft), `${themeName} ${cat} fg/soft`).toBeGreaterThanOrEqual(7.0);
        expect(contrast(onSolid, fg), `${themeName} ${cat} onSolid/fg`).toBeGreaterThanOrEqual(7.0);
        expect(contrast(fg, cardBg), `${themeName} ${cat} fg/card`).toBeGreaterThanOrEqual(7.0);
        expect(contrast(border, cardBg), `${themeName} ${cat} border/card`).toBeGreaterThanOrEqual(3.0);
        expect(contrast(border, soft), `${themeName} ${cat} border/soft`).toBeGreaterThanOrEqual(3.0);

        fgSet.add(fg);
        softSet.add(soft);
      }

      expect(fgSet.size).toBe(14);
      expect(softSet.size).toBe(14);
    }
  });

  it('PreviewCanvas supports click-to-toggle Before/After, optional matte toggle, and true light/dark matte classes', () => {
    const { rerender } = render(
      <PreviewCanvas
        beforeUrl="blob:before"
        afterUrl="blob:after"
        alt="sample.webp"
        showMatteToggle={false}
      />,
    );

    expect(screen.queryByRole('button', { name: 'checker' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'light' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'dark' })).toBeNull();

    const beforeBtn = screen.getByRole('button', { name: 'Before' });
    const afterBtn = screen.getByRole('button', { name: 'After' });
    expect(afterBtn.getAttribute('aria-pressed')).toBe('true');
    expect(beforeBtn.getAttribute('aria-pressed')).toBe('false');

    // Clicking the preview image toggles Before / After
    const imgBtn = screen.getByRole('button', { name: /Showing after/i });
    fireEvent.click(imgBtn);
    expect(beforeBtn.getAttribute('aria-pressed')).toBe('true');
    expect(afterBtn.getAttribute('aria-pressed')).toBe('false');

    fireEvent.click(screen.getByRole('button', { name: /Showing before/i }));
    expect(afterBtn.getAttribute('aria-pressed')).toBe('true');

    // When matte toggle is enabled, light/dark switch to true white/dark stage classes
    rerender(
      <PreviewCanvas
        beforeUrl="blob:before"
        afterUrl="blob:after"
        alt="cutout.png"
        showMatteToggle
      />,
    );
    const lightBtn = screen.getByRole('button', { name: 'light' });
    const darkBtn = screen.getByRole('button', { name: 'dark' });
    fireEvent.click(lightBtn);
    expect(document.querySelector('.bg-white')).not.toBeNull();
    fireEvent.click(darkBtn);
    expect(document.querySelector('.bg-zinc-950')).not.toBeNull();
  });

  it('extractErrorLocation parses all formatter error formats and TextWorkbench highlights offending tokens', () => {
    expect(extractErrorLocation(new Error('Invalid JSON: key must be a string at line 2 column 5'))).toEqual({
      line: 2,
      column: 5,
    });
    expect(
      extractErrorLocation(new Error('Invalid SQL: Expected SELECT, found: hello at Line: 1, Column: 1')),
    ).toEqual({ line: 1, column: 1 });
    expect(extractErrorLocation(new Error('Invalid JAVASCRIPT: Unexpected token (3:12)'))).toEqual({
      line: 3,
      column: 12,
    });
    expect(
      extractErrorLocation(new Error('Invalid CSV: CSV error: record 2 (line: 2, byte: 6): found 2 fields')),
    ).toEqual({ line: 2 });

    render(
      <TextWorkbench
        inputValue={'{\n  bad: 1\n}'}
        onInputChange={() => {}}
        outputValue={undefined}
        singlePane
        errorLocation={{ line: 2, column: 3 }}
      />,
    );

    const mark = screen.getByTestId('error-highlight');
    expect(mark.textContent).toBe('bad');
    expect(screen.getByText(/Error at line 2, col 3/)).toBeInTheDocument();
  });

  it('never duplicates Save/Share binary ActionBar buttons between sidebar and output panels across all tools', () => {
    const toolsRoot = resolve(__dirname, '../tools');
    const toolFiles: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.name.endsWith('.tsx')) toolFiles.push(full);
      }
    };
    walk(toolsRoot);
    expect(toolFiles.length).toBeGreaterThanOrEqual(20);

    for (const file of toolFiles) {
      const src = readFileSync(file, 'utf8');
      const actionBars = Array.from(src.matchAll(/<ActionBar\b[\s\S]*?\/>/g), (m) => m[0]);
      const sidebarBinaryBars = actionBars.filter(
        (tag) => tag.includes('verticalOnDesktop') && tag.includes('binary='),
      );
      const outputBinaryBars = actionBars.filter(
        (tag) => !tag.includes('verticalOnDesktop') && tag.includes('binary='),
      );
      // No tool should render binary Save/Share in BOTH sidebar and output panel
      expect(
        sidebarBinaryBars.length > 0 && outputBinaryBars.length > 0,
        `${file} duplicates binary Save/Share ActionBar between sidebar and output`,
      ).toBe(false);
    }
  });

  it('OptionGroup hides technical info behind an info icon button until clicked', () => {
    render(
      <OptionGroup
        title="Source Video"
        info="FFmpeg WASM Engine · Runtime: Single-Threaded (no COOP/COEP required)."
      >
        <div>Body</div>
      </OptionGroup>,
    );

    expect(screen.queryByText(/FFmpeg WASM Engine/i)).toBeNull();
    const infoBtn = screen.getByRole('button', { name: 'Technical details for Source Video' });
    expect(infoBtn.getAttribute('aria-expanded')).toBe('false');

    fireEvent.click(infoBtn);
    expect(infoBtn.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText(/FFmpeg WASM Engine/i)).toBeInTheDocument();

    fireEvent.click(infoBtn);
    expect(screen.queryByText(/FFmpeg WASM Engine/i)).toBeNull();
  });

  it('shows the Android APK download link in Configuration only on Android devices', () => {
    const uaDesc = Object.getOwnPropertyDescriptor(window.navigator, 'userAgent');
    try {
      Object.defineProperty(window.navigator, 'userAgent', {
        value: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36',
        configurable: true,
      });

      const { unmount } = render(
        <ThemeProvider>
          <MemoryRouter>
            <HomePage />
          </MemoryRouter>
        </ThemeProvider>,
      );

      fireEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: /Configuration/i }));
      const configPanel = screen.getByRole('region', { name: 'Configuration' });
      const apkLink = within(configPanel).getByRole('link', { name: /Android APK/i });
      expect(apkLink).toHaveAttribute('href', ANDROID_APK_URL);
      unmount();

      Object.defineProperty(window.navigator, 'userAgent', {
        value: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1',
        configurable: true,
      });

      render(
        <ThemeProvider>
          <MemoryRouter>
            <HomePage />
          </MemoryRouter>
        </ThemeProvider>,
      );

      fireEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: /Configuration/i }));
      expect(
        within(screen.getByRole('region', { name: 'Configuration' })).queryByRole('link', {
          name: /Android APK/i,
        }),
      ).not.toBeInTheDocument();
    } finally {
      if (uaDesc) {
        Object.defineProperty(window.navigator, 'userAgent', uaDesc);
      }
    }
  });

  it('renders ExtractedImagesList with individual image sizes and download triggers', () => {
    const saveSpy = vi.spyOn(platform, 'saveFile').mockResolvedValue(undefined);
    try {
      const img1 = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
      const img2 = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
      render(
        <ThemeProvider>
          <ExtractedImagesList
            items={[
              { filename: 'brochure_1.jpg', mimeType: 'image/jpeg', bytes: img1 },
              { filename: 'brochure_2.jpg', mimeType: 'image/jpeg', bytes: img2 },
            ]}
          />
        </ThemeProvider>,
      );

      expect(screen.getByText('Individual Images (2)')).toBeInTheDocument();
      expect(screen.getByText('brochure_1.jpg')).toBeInTheDocument();
      expect(screen.getByText('6 B')).toBeInTheDocument();
      expect(screen.getByText('brochure_2.jpg')).toBeInTheDocument();
      expect(screen.getByText('4 B')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Download brochure_2.jpg' }));
      expect(saveSpy).toHaveBeenCalledTimes(1);
      expect(saveSpy).toHaveBeenCalledWith(img2, 'brochure_2.jpg', 'image/jpeg');
    } finally {
      saveSpy.mockRestore();
    }
  });

  it('renders PrivacyPolicyPage for com.facundoq.ogun and links to /privacy in footer and config', () => {
    const { unmount } = render(
      <ThemeProvider>
        <MemoryRouter initialEntries={['/privacy']}>
          <PrivacyPolicyPage />
        </MemoryRouter>
      </ThemeProvider>,
    );

    expect(screen.getByRole('heading', { level: 1, name: 'Privacy Policy' })).toBeInTheDocument();
    expect(screen.getByText('com.facundoq.ogun')).toBeInTheDocument();
    expect(screen.getByText(/zero data collection/i)).toBeInTheDocument();
    expect(screen.getAllByText(/iOS/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/no trackers/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/no ads/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/app sandbox/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/contacts no servers/i).length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: 'contact@ogun.download' })).toHaveAttribute(
      'href',
      'mailto:contact@ogun.download',
    );
    unmount();

    render(
      <ThemeProvider>
        <MemoryRouter>
          <HomePage />
        </MemoryRouter>
      </ThemeProvider>,
    );

    const footer = screen.getByRole('contentinfo');
    expect(within(footer).getByRole('link', { name: 'Privacy Policy' })).toHaveAttribute(
      'href',
      '/privacy',
    );

    fireEvent.click(
      within(screen.getByRole('banner')).getByRole('button', { name: /Configuration/i }),
    );
    const configPanel = screen.getByRole('region', { name: 'Configuration' });
    expect(within(configPanel).getByRole('link', { name: 'Privacy Policy' })).toHaveAttribute(
      'href',
      '/privacy',
    );
  });
});
