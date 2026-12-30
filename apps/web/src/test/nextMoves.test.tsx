import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { deduplicateFilename, ThemeProvider } from '../components/ui';
import { engines } from '../engines';
import {
  isAvifBytes,
  isHeicBytes,
  isJxlBytes,
  normalizeImageInput,
  qualityToAvifCqLevel,
  resolveTargetDimensions,
} from '../engines/imageCodecs';
import {
  buildVideoConvertArgs,
  isLikelyAv1Bytes,
  mediaEngine,
  NATIVE_COMPATIBLE_VIDEO_CODECS,
  resetDesktopCapabilitiesCache,
} from '../engines/media';
import HomePage from '../pages/HomePage';
import {
  clearPendingHandoff,
  clearSmartDropSnapshot,
  consumePendingHandoff,
  detectFilesPayload,
  detectTextPayload,
  detectZipBatchFromEntries,
  setPendingHandoff,
  ZIP_BATCH_MAX_BYTES,
} from '../platform';
import { decodeNativeSharePayload } from '../platform/nativeShareBridge';
import { AI_MODEL_CATALOG, preloadAllInBackground, TOOL_PLUGINS } from '../platform/modelCache';
import { applyPageSeo, buildToolSeo } from '../platform/seo';
import { getToolById, TOOL_CATEGORIES, TOOL_REGISTRY } from '../registry/tools';
import { PdfFromImagesTool } from '../tools/pdf-studio';

const REPO_ROOT = resolve(__dirname, '../../../..');

describe('Highest-Leverage Upgrades: Smart Detection, Batch, Codecs, Share Target, Desktop & Docker', () => {
  afterEach(() => {
    clearPendingHandoff();
    clearSmartDropSnapshot();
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
      expect.arrayContaining(['img-convert', 'img-exif', 'ai-ocr']),
    );
    expect(getToolById('img-convert').aliases).toContain('/image-compress');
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
      name: /Category .+ \(\d+ tools? available\)/i,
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

    const dockerfile = readFileSync(resolve(REPO_ROOT, 'Dockerfile'), 'utf8');
    expect(dockerfile).toContain('FROM --platform=$BUILDPLATFORM rust:1-bookworm AS wasm-builder');
    expect(dockerfile).toContain('FROM --platform=$BUILDPLATFORM node:22-bookworm-slim AS web-builder');
    expect(dockerfile).toContain('binaryen-version_123');
    expect(dockerfile).not.toContain('rust:1.85-bookworm');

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
    expect(manifest).toContain('xmlns:tools="http://schemas.android.com/tools"');
    expect(manifest).not.toContain(
      '<uses-permission android:name="android.permission.INTERNET" />',
    );
    expect(manifest).toMatch(
      /<uses-permission\s+android:name="android\.permission\.INTERNET"\s+tools:node="remove"\s*\/>/,
    );

    const viteConfig = readFileSync(resolve(REPO_ROOT, 'apps/web/vite.config.ts'), 'utf8');
    expect(viteConfig).toContain("new URL('./src/registry/tools.ts', import.meta.url)");
    expect(viteConfig).not.toContain('import.meta.url).pathname');
    expect(viteConfig).not.toContain('.pathname');

    const electronBuilder = readFileSync(
      resolve(REPO_ROOT, 'apps/web/electron/electron-builder.config.js'),
      'utf8',
    );
    expect(electronBuilder).toContain("target: ['dmg', 'zip']");
    expect(electronBuilder).not.toContain('${target}');
    expect(electronBuilder).toContain('ogun-desktop-windows-${arch}-setup.${ext}');
    expect(electronBuilder).toContain('ogun-desktop-windows-${arch}-portable.${ext}');

    const releaseWorkflow = readFileSync(
      resolve(REPO_ROOT, '.github/workflows/release.yml'),
      'utf8',
    );
    expect(releaseWorkflow).toContain('bundleRelease');
    expect(releaseWorkflow).toContain('ogun-android-${VER}.aab');
    expect(releaseWorkflow).toContain('aapt2');
    expect(releaseWorkflow).toContain('dump badging');
    expect(releaseWorkflow).not.toContain('OGUN_VERSION_CODE: ${{ github.run_number }}');
    expect(releaseWorkflow).toContain('android.permission.INTERNET');
    expect(releaseWorkflow).toContain('publish-play-store');
    expect(releaseWorkflow).toContain('r0adkll/upload-google-play@v1');
    expect(releaseWorkflow).toContain('packageName: com.facundoq.ogun');
    expect(releaseWorkflow).toContain('GOOGLE_PLAY_SERVICE_ACCOUNT_JSON');
    expect(releaseWorkflow).toContain('PLAY_STORE_TRACK');
    expect(releaseWorkflow).toContain('PLAY_STORE_STATUS');

    const playStoreWorkflow = readFileSync(
      resolve(REPO_ROOT, '.github/workflows/play-store.yml'),
      'utf8',
    );
    expect(playStoreWorkflow).toContain('workflow_dispatch');
    expect(playStoreWorkflow).toContain('gh release download');
    expect(playStoreWorkflow).toContain('jarsigner');
    expect(playStoreWorkflow).toContain('r0adkll/upload-google-play@v1');
    expect(playStoreWorkflow).toContain('packageName: com.facundoq.ogun');

    const playStoreDoc = readFileSync(resolve(REPO_ROOT, 'docs/play-store-release.md'), 'utf8');
    expect(playStoreDoc).toContain('GOOGLE_PLAY_SERVICE_ACCOUNT_JSON');
    expect(playStoreDoc).toContain('PLAY_STORE_TRACK');
    expect(playStoreDoc).toContain('PLAY_STORE_STATUS');
    expect(playStoreDoc).toContain('com.facundoq.ogun');

    const androidWorkflow = readFileSync(
      resolve(REPO_ROOT, '.github/workflows/android.yml'),
      'utf8',
    );
    expect(androidWorkflow).toContain('aapt2');
    expect(androidWorkflow).toContain('dump badging');
    expect(androidWorkflow).not.toContain('OGUN_VERSION_CODE: ${{ github.run_number }}');
    expect(androidWorkflow).toContain('android.permission.INTERNET');

    const androidBuildGradle = readFileSync(
      resolve(REPO_ROOT, 'apps/web/android/app/build.gradle'),
      'utf8',
    );
    expect(androidBuildGradle).toContain('major * 1000000 + minor * 1000 + patch');

    // Ensure CSPs block all third-party network hosts while keeping unsafe-eval for WASM runtimes
    const indexHtml = readFileSync(resolve(REPO_ROOT, 'apps/web/index.html'), 'utf8');
    expect(indexHtml).toContain("connect-src 'self' blob: data:;");
    expect(indexHtml).not.toContain('staticimgly.com');
    expect(indexHtml).not.toContain('cdn.jsdelivr.net');
    expect(indexHtml).not.toContain('unpkg.com');
    expect(indexHtml).not.toContain('api.ipify.org');
    expect(indexHtml).toContain("'unsafe-eval'");
    expect(indexHtml).toContain('rel="canonical"');
    expect(indexHtml).toContain('property="og:title"');
    expect(indexHtml).toContain('application/ld+json');
    expect(indexHtml).toContain('<title>Ogun Tools: 100% local and private');
    expect(viteConfig).toContain("name: 'Ogun Tools'");
    expect(viteConfig).toContain("short_name: 'Ogun Tools'");
    expect(readFileSync(resolve(REPO_ROOT, 'apps/web/capacitor.config.ts'), 'utf8')).toContain(
      "appName: 'Ogun Tools'",
    );
    expect(
      readFileSync(resolve(REPO_ROOT, 'apps/web/android/app/src/main/res/values/strings.xml'), 'utf8'),
    ).toContain('<string name="app_name">Ogun Tools</string>');
    expect(
      readFileSync(resolve(REPO_ROOT, 'apps/web/ios/App/App/Info.plist'), 'utf8'),
    ).toContain('<string>Ogun Tools</string>');
    expect(
      readFileSync(resolve(REPO_ROOT, 'apps/web/electron/package.json'), 'utf8'),
    ).toContain('"productName": "Ogun Tools"');
    expect(
      readFileSync(resolve(REPO_ROOT, 'apps/web/electron/electron-builder.config.js'), 'utf8'),
    ).toContain("productName: 'Ogun Tools'");
    expect(readFileSync(resolve(REPO_ROOT, 'README.md'), 'utf8')).toContain('Ogun Tools');

    const electronCfg = readFileSync(
      resolve(REPO_ROOT, 'apps/web/electron/capacitor.electron.config.ts'),
      'utf8',
    );
    expect(electronCfg).toContain("connect-src 'self' blob: data:;");
    expect(electronCfg).not.toContain('staticimgly.com');
    expect(electronCfg).not.toContain('cdn.jsdelivr.net');
    expect(electronCfg).not.toContain('unpkg.com');
    expect(electronCfg).not.toContain('api.ipify.org');
    expect(electronCfg).toContain('Menu.setApplicationMenu(null)');
    expect(electronCfg).toContain('win.removeMenu()');
    expect(electronCfg).toContain('win.setMenuBarVisibility(false)');

    for (const model of AI_MODEL_CATALOG) {
      expect(model.url).not.toMatch(/^https?:\/\//i);
    }

    // Runtime per-route SEO helper updates title, description, canonical, OG tags, and JSON-LD
    applyPageSeo(buildToolSeo(getToolById('calc-stats')));
    expect(document.title).toContain('Statistical Toolbox');
    expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
      'https://ogun.download/stats',
    );
    expect(document.head.querySelector('meta[property="og:url"]')?.getAttribute('content')).toBe(
      'https://ogun.download/stats',
    );
    expect(document.getElementById('ogun-ld-json')?.textContent).toContain('BreadcrumbList');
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

  it('preloads uncached Tool Plugins in the background and skips already-cached plugins', async () => {
    const store = new Map<string, Response>();
    // Pre-seed the first plugin so preloader skips it
    store.set(TOOL_PLUGINS[0].wasmUrl, new Response(new Uint8Array([1, 2, 3])));

    const mockCache = {
      match: vi.fn(async (url: string) => store.get(url)),
      put: vi.fn(async (url: string, res: Response) => {
        store.set(url, res);
      }),
    };
    const origCaches = globalThis.caches;
    const origFetch = globalThis.fetch;
    Object.defineProperty(globalThis, 'caches', {
      configurable: true,
      value: {
        keys: vi.fn(async () => ['ogun-wasm-packs']),
        open: vi.fn(async () => mockCache),
      },
    });
    const fetchSpy = vi.fn(async () => new Response(new Uint8Array([4, 5, 6]), { status: 200 }));
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    try {
      const completed: string[] = [];
      await preloadAllInBackground({
        includeModels: false,
        onItemComplete: (id) => completed.push(id),
      });
      // First plugin was already cached, so remaining 7 should be preloaded
      expect(completed).toHaveLength(TOOL_PLUGINS.length - 1);
      expect(completed).not.toContain(`plugin:${TOOL_PLUGINS[0].domain}`);
      expect(completed).toContain(`plugin:${TOOL_PLUGINS[1].domain}`);
      expect(fetchSpy).toHaveBeenCalledTimes((TOOL_PLUGINS.length - 1) * 2);
    } finally {
      Object.defineProperty(globalThis, 'caches', { configurable: true, value: origCaches });
      globalThis.fetch = origFetch;
    }
  });

  it('detects AV1 markers, computes resize target dimensions, assigns unique category emojis, and detects uniform ZIP batches (< 100 MB)', () => {
    // AV1 container markers
    expect(isLikelyAv1Bytes(new TextEncoder().encode('\x1aE\xdf\xa3webm...V_AV1...'))).toBe(true);
    expect(isLikelyAv1Bytes(new TextEncoder().encode('\x00\x00\x00\x18ftypav01'))).toBe(true);
    expect(isLikelyAv1Bytes(new TextEncoder().encode('normal h264 mp4 header'))).toBe(false);

    // Image Converter resize calculations
    expect(resolveTargetDimensions(100, 50, { scaleFactor: 2 })).toEqual({ width: 200, height: 100 });
    expect(resolveTargetDimensions(100, 50, { scaleFactor: 0.5 })).toEqual({ width: 50, height: 25 });
    expect(resolveTargetDimensions(100, 50, { width: 40 })).toEqual({ width: 40, height: 20 });
    expect(resolveTargetDimensions(100, 50, { width: 80, height: 80 })).toEqual({ width: 80, height: 80 });

    // Every category has a unique colorful emoji icon
    const emojis = TOOL_CATEGORIES.map((c) => c.emoji);
    expect(emojis.every((e) => e.length > 0)).toBe(true);
    expect(new Set(emojis).size).toBe(TOOL_CATEGORIES.length);

    // Uniform ZIP batch detection (< 100 MB)
    const imgZip = detectZipBatchFromEntries(
      [
        { name: '__MACOSX/', isDir: true },
        { name: '__MACOSX/._a.png', isDir: false },
        { name: 'photos/', isDir: true },
        { name: 'photos/a.png', isDir: false },
        { name: 'photos/b.jpg', isDir: false },
        { name: '.DS_Store', isDir: false },
      ],
      'album.zip',
      1024 * 50,
    );
    expect(imgZip?.kind).toBe('images');
    expect(imgZip?.entryPaths).toEqual(['photos/a.png', 'photos/b.jpg']);
    expect(imgZip?.suggestions[0].toolId).toBe('img-convert');
    expect(imgZip?.suggestions[0].extractZipForBatch).toBe(true);

    const pdfZip = detectZipBatchFromEntries(
      [
        { name: 'one.pdf', isDir: false },
        { name: 'two.pdf', isDir: false },
      ],
      'docs.zip',
      2048,
    );
    expect(pdfZip?.kind).toBe('pdfs');
    expect(pdfZip?.suggestions[0].toolId).toBe('pdf-merge');

    // Mixed formats or >= 100 MB should NOT trigger uniform ZIP batch mode
    expect(
      detectZipBatchFromEntries(
        [
          { name: 'a.png', isDir: false },
          { name: 'notes.txt', isDir: false },
        ],
        'mixed.zip',
        1024,
      ),
    ).toBeNull();
    expect(
      detectZipBatchFromEntries([{ name: 'a.png', isDir: false }], 'huge.zip', ZIP_BATCH_MAX_BYTES),
    ).toBeNull();
  });

  it('detects AVIF magic bytes (including mif1+avif compatible brand) and normalizes AVIF to PNG for Images to PDF', async () => {
    const ftypAvif = new Uint8Array([
      0, 0, 0, 16,
      0x66, 0x74, 0x79, 0x70, // ftyp
      0x61, 0x76, 0x69, 0x66, // avif
      0, 0, 0, 0,
    ]);
    const ftypMif1WithAvif = new Uint8Array([
      0, 0, 0, 24,
      0x66, 0x74, 0x79, 0x70, // ftyp
      0x6d, 0x69, 0x66, 0x31, // mif1
      0, 0, 0, 0,
      0x6d, 0x69, 0x66, 0x31, // mif1
      0x61, 0x76, 0x69, 0x66, // avif
    ]);
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

    expect(isAvifBytes(ftypAvif)).toBe(true);
    expect(isAvifBytes(ftypMif1WithAvif)).toBe(true);
    expect(isAvifBytes(new Uint8Array([1, 2, 3]), 'photo.avif')).toBe(true);
    expect(isAvifBytes(new Uint8Array([1, 2, 3]), 'blob', 'image/avif')).toBe(true);
    expect(isAvifBytes(pngBytes, 'photo.png', 'image/png')).toBe(false);

    const origImage = globalThis.Image;
    const origCreateObjectURL = URL.createObjectURL;
    const origRevokeObjectURL = URL.revokeObjectURL;
    const origGetContext = HTMLCanvasElement.prototype.getContext;
    const origToBlob = HTMLCanvasElement.prototype.toBlob;

    URL.createObjectURL = vi.fn(() => 'blob:mock-avif');
    URL.revokeObjectURL = vi.fn();
    class MockImage {
      naturalWidth = 64;
      naturalHeight = 48;
      width = 64;
      height = 48;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_val: string) {
        queueMicrotask(() => this.onload?.());
      }
    }
    globalThis.Image = MockImage as unknown as typeof Image;
    HTMLCanvasElement.prototype.getContext = vi.fn(() => ({
      drawImage: vi.fn(),
    })) as unknown as typeof HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.toBlob = vi.fn(function (cb: BlobCallback, type?: string) {
      expect(type).toBe('image/png');
      const copy = new Uint8Array(pngBytes.byteLength);
      copy.set(pngBytes);
      const blob = new Blob([copy.buffer], { type: 'image/png' });
      Object.defineProperty(blob, 'arrayBuffer', {
        value: async () => copy.buffer.slice(0),
      });
      cb(blob);
    }) as unknown as typeof HTMLCanvasElement.prototype.toBlob;

    const imagesToPdfSpy = vi.spyOn(engines.pdf, 'imagesToPdf').mockResolvedValue({
      bytes: new TextEncoder().encode('%PDF-1.7\n'),
      mimeType: 'application/pdf',
      suggestedExt: 'pdf',
      stats: { pages: 1 },
    });

    let view: ReturnType<typeof render> | null = null;
    try {
      // mif1+avif must be normalized via AVIF path, not misrouted to HEIC
      const normalized = await normalizeImageInput(ftypMif1WithAvif, 'photo.heif', 'image/avif');
      expect(normalized.decodedFrom).toBe('avif');
      expect(normalized.mimeType).toBe('image/png');
      expect(normalized.bytes).toEqual(pngBytes);

      view = render(
        <ThemeProvider>
          <MemoryRouter initialEntries={['/img-to-pdf']}>
            <PdfFromImagesTool />
          </MemoryRouter>
        </ThemeProvider>,
      );

      const avifCopy = new Uint8Array(ftypAvif.byteLength);
      avifCopy.set(ftypAvif);
      const avifFile = new File([avifCopy.buffer], 'sample.avif', { type: 'image/avif' });
      Object.defineProperty(avifFile, 'arrayBuffer', {
        value: async () => avifCopy.buffer.slice(0),
      });

      const input = view.container.querySelector('input[type="file"]') as HTMLInputElement;
      fireEvent.change(input, { target: { files: [avifFile] } });

      const runBtn = await screen.findByRole('button', { name: 'Create PDF from Images' });
      await waitFor(() => expect(runBtn).not.toBeDisabled());
      fireEvent.click(runBtn);

      await waitFor(() => {
        expect(imagesToPdfSpy).toHaveBeenCalledTimes(1);
      });
      const passedImages = imagesToPdfSpy.mock.calls[0][0];
      expect(passedImages).toHaveLength(1);
      expect(passedImages[0]).toEqual(pngBytes);
      expect(passedImages[0]).not.toEqual(ftypAvif);
    } finally {
      view?.unmount();
      imagesToPdfSpy.mockRestore();
      globalThis.Image = origImage;
      URL.createObjectURL = origCreateObjectURL;
      URL.revokeObjectURL = origRevokeObjectURL;
      HTMLCanvasElement.prototype.getContext = origGetContext;
      HTMLCanvasElement.prototype.toBlob = origToBlob;
    }
  });
});
