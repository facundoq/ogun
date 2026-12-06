import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import {
  ANDROID_APK_URL,
  ErrorBanner,
  OGUN_LOGO_ANIMATED_SRC,
  OGUN_LOGO_STATIC_SRC,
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
    const footer = screen.getByRole('contentinfo');
    const preInstallLink = screen.getByRole('link', { name: /Pre-install/i });
    const apkLink = screen.getByRole('link', { name: /Android APK/i });
    expect(footer).toContainElement(preInstallLink);
    expect(footer).toContainElement(apkLink);
    expect(preInstallLink).toHaveAttribute('href', '/offline');
    expect(apkLink).toHaveAttribute('href', ANDROID_APK_URL);

    // Search bar appears before Categories, which appears before Ogun explanation
    const searchInput = screen.getByLabelText('Filter tools');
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
      </>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Not a GIF');
    expect(screen.getByText('(-50%)')).toBeInTheDocument();
    expect(screen.getByText('14 ms')).toBeInTheDocument();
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
