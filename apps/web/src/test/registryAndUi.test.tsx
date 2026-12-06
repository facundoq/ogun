import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import {
  ANDROID_APK_URL,
  ErrorBanner,
  GITHUB_REPO_URL,
  OGUN_LOGO_ANIMATED_SRC,
  OGUN_LOGO_MARK_SRC,
  OGUN_LOGO_STATIC_SRC,
  OgunLoader,
  ProgressOverlay,
  ResultStatBar,
  ThemeProvider,
  ToolShell,
} from '../components/ui';
import { MOBILE_NATIVE_THRESHOLD_BYTES, shouldUseNativeStreaming } from '../engines/nativeRouter';
import HomePage from '../pages/HomePage';
import { AI_MODEL_CATALOG, formatModelSize } from '../platform/modelCache';
import {
  CATEGORY_COLORS,
  getToolById,
  searchTools,
  TOOL_CATEGORIES,
  TOOL_REGISTRY,
  type ToolCategory,
} from '../registry/tools';

describe('Tool Registry & Core UI Primitives', () => {
  it('registers all 4 Phase 0 pilot tools with valid CLI templates', () => {
    expect(TOOL_REGISTRY.length).toBeGreaterThanOrEqual(4);
    for (const tool of TOOL_REGISTRY) {
      expect(tool.cliTemplate()).toMatch(/^ogun /);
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
    expect(screen.getByText('Ogun: Offline Tool Collection')).toBeInTheDocument();
    expect(screen.getByText('Hash & Checksum Generator')).toBeInTheDocument();
    expect(screen.getByText('GIF Player & Inspector')).toBeInTheDocument();

    const heroLogo = screen.getByAltText('Ogun logo') as HTMLImageElement;
    expect(heroLogo.getAttribute('src')).toBe(OGUN_LOGO_ANIMATED_SRC);
    fireEvent.click(heroLogo.closest('button')!);
    expect(heroLogo.getAttribute('src')).toBe(OGUN_LOGO_STATIC_SRC);

    // Footer contains Pre-install and Android APK links (removed from top header)
    const header = screen.getByRole('banner');
    expect(header).not.toHaveTextContent(/Offline Ready/i);
    const navIcon = header.querySelector('img');
    expect(navIcon?.getAttribute('src')).toBe(OGUN_LOGO_MARK_SRC);
    expect(OGUN_LOGO_MARK_SRC).toMatch(/favicon\.svg$/);
    const footer = screen.getByRole('contentinfo');
    const preInstallLink = within(footer).getByRole('link', { name: /Pre-install/i });
    const apkLink = within(footer).getByRole('link', { name: /Android APK/i });
    const githubLink = within(footer).getByRole('link', { name: /GitHub/i });
    const themeToggle = within(footer).getByRole('button', { name: /Switch theme/i });
    expect(footer).toContainElement(preInstallLink);
    expect(footer).toContainElement(apkLink);
    expect(footer).toContainElement(githubLink);
    expect(footer).toContainElement(themeToggle);
    expect(footer).toHaveTextContent(/Powered by Rust WebAssembly/i);
    expect(within(footer).getByRole('link', { name: 'CLI' })).toBeInTheDocument();
    const versionBtn = within(footer).getByRole('button', { name: /^v\d+\.\d+\.\d+/ });
    expect(versionBtn).toBeInTheDocument();
    expect(within(footer).queryByText(/Built:/i)).not.toBeInTheDocument();
    fireEvent.click(versionBtn);
    expect(within(footer).getByText(/Built:/i)).toBeInTheDocument();
    expect(within(footer).getByText(/Commit:/i)).toBeInTheDocument();
    expect(within(footer).getByText(/\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2} UTC/)).toBeInTheDocument();
    expect(screen.getByRole('main')).not.toHaveTextContent(/WebAssembly|Rust WASM|\$ ogun/i);
    expect(within(header).queryByRole('button', { name: /Switch theme/i })).not.toBeInTheDocument();
    expect(preInstallLink).toHaveAttribute('href', '/offline');
    expect(apkLink).toHaveAttribute('href', ANDROID_APK_URL);
    expect(githubLink).toHaveAttribute('href', GITHUB_REPO_URL);

    // Address-style search bar lives in the header (no duplicate search bar in main)
    const searchInput = screen.getByRole('combobox', { name: /Search tools or enter path/i });
    expect(header).toContainElement(searchInput);
    expect(screen.queryByLabelText('Filter tools')).not.toBeInTheDocument();

    fireEvent.focus(searchInput);
    fireEvent.change(searchInput, { target: { value: '/barcode' } });
    expect(screen.getByRole('listbox', { name: 'Matching tools' })).toHaveTextContent(
      'QR Code & Barcode Generator',
    );

    const categoriesHeading = screen.getByRole('heading', { name: /Categories/i });
    const aboutHeading = screen.getByRole('heading', { name: 'Ogun: Offline Tool Collection' });
    expect(
      Boolean(searchInput.compareDocumentPosition(aboutHeading) & Node.DOCUMENT_POSITION_FOLLOWING),
    ).toBe(true);
    expect(
      Boolean(
        aboutHeading.compareDocumentPosition(categoriesHeading) & Node.DOCUMENT_POSITION_FOLLOWING,
      ),
    ).toBe(true);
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
    expect(loaderImg.getAttribute('src')).toBe(OGUN_LOGO_ANIMATED_SRC);
  });

  it('places Local badge and CLI toggle inside the ToolShell footer and actionBar between input and output', () => {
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
    expect(within(main).queryByRole('button', { name: 'CLI' })).not.toBeInTheDocument();
    expect(within(footer).getByText('Local')).toBeInTheDocument();

    const inputEl = within(main).getByText('input-zone');
    const actionBtn = within(main).getByRole('button', { name: 'Run Action' });
    const outputEl = within(main).getByText('output-zone');
    expect(Boolean(inputEl.compareDocumentPosition(actionBtn) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
    expect(Boolean(actionBtn.compareDocumentPosition(outputEl) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);

    const cliBtn = within(footer).getByRole('button', { name: 'CLI' });
    fireEvent.click(cliBtn);
    expect(within(footer).getByText('$ ogun crypto hash - --all')).toBeInTheDocument();
  });

  it('covers all categories, 67 separated tools, native router threshold, and AI model catalog', () => {
    expect(TOOL_CATEGORIES).toHaveLength(12);
    expect(TOOL_REGISTRY).toHaveLength(67);
    const categoryColorSet = new Set(
      TOOL_CATEGORIES.filter((c): c is { id: ToolCategory; label: string } => c.id !== 'all').map(
        (c) => CATEGORY_COLORS[c.id].color,
      ),
    );
    expect(categoryColorSet.size).toBe(11);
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
    const seen = new Set<string>(['/', '/offline', '/pre-install', '/settings/offline']);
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
});
