import { fireEvent, render, screen } from '@testing-library/react';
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
} from '../components/ui';
import { MOBILE_NATIVE_THRESHOLD_BYTES, shouldUseNativeStreaming } from '../engines/nativeRouter';
import HomePage from '../pages/HomePage';
import { AI_MODEL_CATALOG, formatModelSize } from '../platform/modelCache';
import { searchTools, TOOL_CATEGORIES, TOOL_REGISTRY } from '../registry/tools';

describe('Tool Registry & Core UI Primitives', () => {
  it('registers all 4 Phase 0 pilot tools with valid CLI templates', () => {
    expect(TOOL_REGISTRY.length).toBeGreaterThanOrEqual(4);
    for (const tool of TOOL_REGISTRY) {
      expect(tool.cliTemplate()).toMatch(/^ogun /);
    }
    expect(searchTools('blake3').map((t) => t.id)).toContain('crypto-hash');
    expect(searchTools('reverse', 'gif').map((t) => t.id)).toContain('gif-reverse-speed');
  });

  it('renders HomePage with all pilot tools', () => {
    render(
      <ThemeProvider>
        <MemoryRouter>
          <HomePage />
        </MemoryRouter>
      </ThemeProvider>,
    );
    expect(screen.getByText('Your Precision Offline Multitool')).toBeInTheDocument();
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
    const preInstallLink = screen.getByRole('link', { name: /Pre-install/i });
    const apkLink = screen.getByRole('link', { name: /Android APK/i });
    const githubLink = screen.getByRole('link', { name: /GitHub/i });
    expect(footer).toContainElement(preInstallLink);
    expect(footer).toContainElement(apkLink);
    expect(footer).toContainElement(githubLink);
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
      'QR Code & Barcode Generator / Scanner',
    );

    const categoriesHeading = screen.getByRole('heading', { name: /Categories/i });
    const aboutHeading = screen.getByRole('heading', { name: 'Your Precision Offline Multitool' });
    expect(
      Boolean(searchInput.compareDocumentPosition(categoriesHeading) & Node.DOCUMENT_POSITION_FOLLOWING),
    ).toBe(true);
    expect(
      Boolean(categoriesHeading.compareDocumentPosition(aboutHeading) & Node.DOCUMENT_POSITION_FOLLOWING),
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

  it('covers all Phase 0-3 categories, native router threshold, and AI model catalog', () => {
    expect(TOOL_CATEGORIES.length).toBeGreaterThanOrEqual(11);
    expect(TOOL_REGISTRY.length).toBeGreaterThanOrEqual(27);
    expect(searchTools('ffmpeg', 'media').map((t) => t.id)).toContain('video-audio-studio');
    expect(searchTools('ocr', 'ai').map((t) => t.id)).toContain('ai-ocr');
    expect(searchTools('chroma', 'ai').map((t) => t.id)).toContain('ai-bg-remove');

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
