import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { deduplicateFilename, ThemeProvider } from '../components/ui';
import {
  isHeicBytes,
  isJxlBytes,
  qualityToAvifCqLevel,
} from '../engines/imageCodecs';
import {
  buildVideoConvertArgs,
  mediaEngine,
  NATIVE_COMPATIBLE_VIDEO_CODECS,
  resetDesktopCapabilitiesCache,
} from '../engines/media';
import HomePage from '../pages/HomePage';
import {
  clearPendingHandoff,
  consumePendingHandoff,
  detectFilesPayload,
  detectTextPayload,
  setPendingHandoff,
} from '../platform';
import { decodeNativeSharePayload } from '../platform/nativeShareBridge';
import { TOOL_REGISTRY } from '../registry/tools';

const REPO_ROOT = resolve(__dirname, '../../../..');

describe('Highest-Leverage Upgrades: Smart Detection, Batch, Codecs, Share Target, Desktop & Docker', () => {
  afterEach(() => {
    clearPendingHandoff();
    resetDesktopCapabilitiesCache();
    delete window.ogunDesktop;
  });

  it('detects common developer, crypto, network, time, color, and document text payloads accurately', () => {
    const jwt = detectTextPayload(
      'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.sig123456',
    );
    expect(jwt?.detectedLabel).toBe('JWT Token');
    expect(jwt?.suggestions[0].toolId).toBe('crypto-jwt');

    const color = detectTextPayload('#EA580C');
    expect(color?.detectedLabel).toContain('#EA580C');
    expect(color?.suggestions[0].toolId).toBe('design-color');

    const cidr = detectTextPayload('192.168.1.42/24');
    expect(cidr?.detectedLabel).toBe('CIDR Subnet');
    expect(cidr?.suggestions[0].toolId).toBe('calc-subnet');

    const cron = detectTextPayload('*/15 * * * *');
    expect(cron?.detectedLabel).toBe('Cron Expression');
    expect(cron?.suggestions[0].toolId).toBe('text-cron');

    const ts = detectTextPayload('1700000000');
    expect(ts?.detectedLabel).toBe('Unix Timestamp');
    expect(ts?.suggestions[0].toolId).toBe('calc-timestamp');

    const json = detectTextPayload('{"name":"ogun","local":true}');
    expect(json?.detectedLabel).toBe('JSON Document');
    expect(json?.suggestions[0].toolId).toBe('text-formatter');
    expect(json?.suggestions[0].formatHint).toBe('json');

    const sql = detectTextPayload('SELECT id, name FROM users WHERE active = 1');
    expect(sql?.detectedLabel).toBe('SQL Query');
    expect(sql?.suggestions[0].toolId).toBe('text-formatter');
    expect(sql?.suggestions[0].formatHint).toBe('sql');

    const bib = detectTextPayload('@article{turing1950, author={Alan Turing}, year={1950}}');
    expect(bib?.detectedLabel).toBe('BibTeX Bibliography');
    expect(bib?.suggestions[0].toolId).toBe('doc-bibtex');

    const url = detectTextPayload('https://ogun.download/paint');
    expect(url?.detectedLabel).toBe('URL');
    expect(url?.suggestions[0].toolId).toBe('barcode-generate');

    const sha256 = detectTextPayload('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(sha256?.detectedLabel).toContain('SHA-256');
    expect(sha256?.suggestions[0].toolId).toBe('crypto-hash');
  });

  it('detects single files by magic bytes and promotes batch tools for multi-file drops', () => {
    const heicBytes = new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63]);
    const heicRes = detectFilesPayload([
      { name: 'IMG_001.heic', size: heicBytes.length, type: 'application/octet-stream', bytes: heicBytes },
    ]);
    expect(heicRes.detectedLabel).toBe('HEIC / HEIF Photo');
    expect(heicRes.suggestions[0].toolId).toBe('img-convert');

    const pdfBytes = new TextEncoder().encode('%PDF-1.7\n');
    const multiPdfRes = detectFilesPayload([
      { name: 'a.pdf', size: pdfBytes.length, type: 'application/pdf', bytes: pdfBytes },
      { name: 'b.pdf', size: pdfBytes.length, type: 'application/pdf', bytes: pdfBytes },
    ]);
    expect(multiPdfRes.kind).toBe('files');
    expect(multiPdfRes.suggestions.map((s) => s.toolId)).toEqual(
      expect.arrayContaining(['pdf-merge', 'pdf-compress', 'pdf-rotate', 'pdf-stamp']),
    );

    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const multiImgRes = detectFilesPayload([
      { name: 'one.png', size: 8, type: 'image/png', bytes: pngBytes },
      { name: 'two.png', size: 8, type: 'image/png', bytes: pngBytes },
    ]);
    expect(multiImgRes.detectedLabel).toContain('Batch');
    expect(multiImgRes.suggestions.map((s) => s.toolId)).toEqual(
      expect.arrayContaining(['img-convert', 'img-compress', 'img-exif', 'ai-ocr']),
    );
  });

  it('queues, scopes, and consumes tool handoffs and decodes Android share payloads cleanly', () => {
    setPendingHandoff({ targetToolId: 'crypto-jwt', text: 'eyJ.eyJ.sig', source: 'smart-drop' });
    expect(consumePendingHandoff('crypto-hash')).toBeNull();
    const consumed = consumePendingHandoff('crypto-jwt');
    expect(consumed?.text).toBe('eyJ.eyJ.sig');
    expect(consumePendingHandoff('crypto-jwt')).toBeNull();

    const decoded = decodeNativeSharePayload({
      files: [{ name: 'photo.heic', mimeType: 'application/octet-stream', base64: btoa('fakeheic') }],
    });
    expect(decoded?.files?.[0].name).toBe('photo.heic');
    expect(decoded?.files?.[0].type).toBe('image/heic');
    expect(decoded?.files?.[0].size).toBe(8);
  });

  it('renders prominent Drop or Paste Anything hub on HomePage above Categories and surfaces Smart Match in HeaderSearchBar', () => {
    render(
      <ThemeProvider>
        <MemoryRouter>
          <HomePage />
        </MemoryRouter>
      </ThemeProvider>,
    );

    const dropHub = screen.getByRole('region', { name: 'Drop or paste anything' });
    const categoriesHeading = screen.getByRole('heading', {
      name: /Category \(\d+ tools? available\)/i,
    });
    expect(
      Boolean(dropHub.compareDocumentPosition(categoriesHeading) & Node.DOCUMENT_POSITION_FOLLOWING),
    ).toBe(true);

    const pasteBox = within(dropHub).getByRole('textbox', {
      name: /Paste text, JSON, JWT/i,
    });
    fireEvent.change(pasteBox, { target: { value: '192.168.10.1/24' } });
    expect(within(dropHub).getByText('Detected: CIDR Subnet')).toBeInTheDocument();
    expect(within(dropHub).getByRole('button', { name: /CIDR & Subnet Calculator/i })).toBeInTheDocument();

    // HeaderSearchBar also offers a Smart Match option for pasted payloads
    const searchInput = screen.getByRole('combobox', { name: /Search tools or enter path/i });
    fireEvent.focus(searchInput);
    fireEvent.change(searchInput, { target: { value: '#EA580C' } });
    expect(screen.getByRole('listbox', { name: 'Matching tools' })).toHaveTextContent(
      /Open Color \(#EA580C\) in Color & OKLCH Converter/i,
    );
  });

  it('handles deduplicated batch filenames, HEIC/JXL magic detection, and AVIF quality mapping', () => {
    const used = new Set<string>();
    expect(deduplicateFilename('photo.webp', used)).toBe('photo.webp');
    expect(deduplicateFilename('photo.webp', used)).toBe('photo_2.webp');
    expect(deduplicateFilename('photo.webp', used)).toBe('photo_3.webp');

    expect(isHeicBytes(new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63]))).toBe(true);
    expect(isHeicBytes(new Uint8Array([0x89, 0x50, 0x4e, 0x47]), 'photo.png')).toBe(false);
    expect(isJxlBytes(new Uint8Array([0xff, 0x0a, 0x00, 0x00]))).toBe(true);
    expect(isJxlBytes(new Uint8Array([0x00, 0x00, 0x00, 0x0c, 0x4a, 0x58, 0x4c, 0x20, 0x0d, 0x0a, 0x87, 0x0a]))).toBe(true);
    expect(qualityToAvifCqLevel(100)).toBe(0);
    expect(qualityToAvifCqLevel(10)).toBe(56);
    expect(qualityToAvifCqLevel(75)).toBeGreaterThan(0);
    expect(qualityToAvifCqLevel(75)).toBeLessThan(30);
  });

  it('unlocks native H.265/VP9/AV1 args and routes Electron desktop transcoding through window.ogunDesktop', async () => {
    expect(NATIVE_COMPATIBLE_VIDEO_CODECS.mp4).toEqual(
      expect.arrayContaining(['libx265', 'libsvtav1']),
    );
    expect(NATIVE_COMPATIBLE_VIDEO_CODECS.webm).toEqual(
      expect.arrayContaining(['libvpx-vp9', 'libsvtav1']),
    );
    expect(
      buildVideoConvertArgs('__INPUT__', '__OUTPUT__', {
        outputFormat: 'mp4',
        videoCodec: 'libx265',
      }),
    ).toEqual([
      '-i',
      '__INPUT__',
      '-c:v',
      'libx265',
      '-preset',
      'fast',
      '-pix_fmt',
      'yuv420p',
      '-tag:v',
      'hvc1',
      '-movflags',
      '+faststart',
      '__OUTPUT__',
    ]);

    const runNativeFfmpeg = vi.fn(async () => ({ bytes: new Uint8Array([1, 2, 3, 4]) }));
    window.ogunDesktop = {
      getCapabilities: vi.fn(async () => ({
        platform: 'linux',
        arch: 'x64',
        nativeFfmpeg: true,
        ffmpegVersion: 'ffmpeg version 7.0',
        nativeCli: true,
        cliVersion: 'ogun 0.4.14',
      })),
      runNativeFfmpeg,
    };

    const out = await mediaEngine.convertVideo(new Uint8Array([9, 8, 7]), 'clip.mp4', {
      outputFormat: 'mp4',
      videoCodec: 'libx265',
    });
    expect(runNativeFfmpeg).toHaveBeenCalledTimes(1);
    expect(out.stats.engine).toBe('native-ffmpeg');
    expect(Array.from(out.bytes)).toEqual([1, 2, 3, 4]);
  });

  it('ships valid Docker self-hosting, PWA Share Target, Android share intents, and macOS Electron config', () => {
    expect(existsSync(resolve(REPO_ROOT, 'Dockerfile'))).toBe(true);
    expect(existsSync(resolve(REPO_ROOT, 'docker-compose.yml'))).toBe(true);
    expect(existsSync(resolve(REPO_ROOT, '.dockerignore'))).toBe(true);
    expect(existsSync(resolve(REPO_ROOT, 'packaging/docker/nginx.conf'))).toBe(true);
    expect(existsSync(resolve(REPO_ROOT, '.github/workflows/docker.yml'))).toBe(true);
    expect(existsSync(resolve(REPO_ROOT, 'apps/web/public/share-target-sw.js'))).toBe(true);

    const nginx = readFileSync(resolve(REPO_ROOT, 'packaging/docker/nginx.conf'), 'utf8');
    expect(nginx).toContain('application/wasm wasm');
    expect(nginx).toContain('try_files $uri $uri/ /index.html');
    expect(nginx).toContain('/healthz');

    const manifest = readFileSync(
      resolve(REPO_ROOT, 'apps/web/android/app/src/main/AndroidManifest.xml'),
      'utf8',
    );
    expect(manifest).toContain('android.intent.action.SEND');
    expect(manifest).toContain('android.intent.action.SEND_MULTIPLE');
    expect(manifest).toContain('android.intent.action.VIEW');

    const electronBuilder = readFileSync(
      resolve(REPO_ROOT, 'apps/web/electron/electron-builder.config.js'),
      'utf8',
    );
    expect(electronBuilder).toContain("target: ['dmg', 'zip']");
  });

  it('keeps Smart Detection suggestions 100% consistent with TOOL_REGISTRY and useToolHandoff handlers', () => {
    const smartDetectSrc = readFileSync(
      resolve(REPO_ROOT, 'apps/web/src/platform/smartDetect.ts'),
      'utf8',
    );
    const suggestedIds = Array.from(
      new Set(Array.from(smartDetectSrc.matchAll(/toolId:\s*'([^']+)'/g), (m) => m[1])),
    );
    expect(suggestedIds.length).toBeGreaterThan(25);

    const registeredIds = new Set(TOOL_REGISTRY.map((t) => t.id));
    for (const id of suggestedIds) {
      expect(registeredIds.has(id), `smartDetect toolId "${id}" missing from TOOL_REGISTRY`).toBe(true);
    }

    const toolsDir = resolve(REPO_ROOT, 'apps/web/src/tools');
    const handoffIds = new Set<string>();
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir)) {
        const full = join(dir, entry);
        if (statSync(full).isDirectory()) {
          walk(full);
        } else if (entry.endsWith('.tsx') || entry.endsWith('.ts')) {
          const src = readFileSync(full, 'utf8');
          for (const m of src.matchAll(/useToolHandoff\(\s*'([^']+)'/g)) {
            handoffIds.add(m[1]);
          }
          if (/useToolHandoff\(\s*(toolId|tool\.id)\b/.test(src)) {
            for (const m of src.matchAll(/toolId="([^"]+)"/g)) {
              handoffIds.add(m[1]);
            }
            for (const m of src.matchAll(/getToolById\(\s*'([^']+)'\s*\)/g)) {
              handoffIds.add(m[1]);
            }
          }
        }
      }
    };
    walk(toolsDir);

    const missingHandoffs = suggestedIds.filter((id) => !handoffIds.has(id));
    expect(missingHandoffs).toEqual([]);
  });
});
