import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { ErrorBanner, ResultStatBar, ThemeProvider } from '../components/ui';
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
  });
});
