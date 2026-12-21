import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  defaultCacheDir,
  hasCapacitorSafeExtension,
  INCLUDED_KEYS,
  isCacheComplete,
  prepareAiBgAssets,
  type AiBgManifest,
} from '../../scripts/prepare-ai-bg-assets.mjs';
import { AI_MODEL_CATALOG, buildAiBgRemovalOptions, downloadModel } from '../platform/modelCache';

const REPO_ROOT = resolve(__dirname, '../../../..');
const INDEX_HTML_BYTES = new Uint8Array(4781).fill(0x3c); // matches real dist/index.html size

function sha256Hex(buf: Uint8Array): string {
  return createHash('sha256').update(buf).digest('hex');
}

function buildSampleAssets(): {
  upstreamManifest: AiBgManifest;
  filesByName: Map<string, Uint8Array>;
} {
  const filesByName = new Map<string, Uint8Array>();

  const makeEntry = (seed: string, sizes: number[], mime: string) => {
    let offset = 0;
    const chunks = sizes.map((size, idx) => {
      const data = new Uint8Array(size);
      const label = `${seed}-${idx}`;
      for (let i = 0; i < size; i++) {
        data[i] = (label.charCodeAt(i % label.length) + i) & 0xff;
      }
      const hash = sha256Hex(data);
      filesByName.set(hash, data);
      const offsets: [number, number] = [offset, offset + size];
      offset += size;
      return { hash, name: hash, offsets };
    });
    return { chunks, size: offset, mime };
  };

  const upstreamManifest: AiBgManifest = {
    '/models/isnet_quint8': makeEntry('isnet', [128, 64], 'application/octet-stream'),
    '/onnxruntime-web/ort-wasm-simd-threaded.mjs': makeEntry('ort-mjs', [48], 'text/javascript'),
    '/onnxruntime-web/ort-wasm-simd-threaded.wasm': makeEntry('ort-wasm', [96], 'application/wasm'),
  };

  return { upstreamManifest, filesByName };
}

/**
 * Mirrors Capacitor Android WebViewLocalServer.handleLocalRequest() (line 504):
 * if (path.equals("/") || (!request.getUrl().getLastPathSegment().contains(".") && html5mode))
 *   -> serve index.html
 */
function simulateCapacitorAndroidFetch(
  serveDir: string,
  html5mode = true,
): typeof fetch {
  return (async (input: RequestInfo | URL) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    const path = url.pathname;
    const segments = path.split('/').filter(Boolean);
    const lastSegment = segments[segments.length - 1] ?? '';

    if (path === '/' || (!lastSegment.includes('.') && html5mode)) {
      return new Response(INDEX_HTML_BYTES, {
        status: 200,
        headers: { 'content-type': 'text/html; charset=utf-8' },
      });
    }

    const relPath = path.replace(/^\/ai-bg\//, '');
    const filePath = join(serveDir, relPath);
    if (!path.startsWith('/ai-bg/') || !existsSync(filePath)) {
      return new Response('Not Found', { status: 404 });
    }
    const body = readFileSync(filePath);
    return new Response(body, {
      status: 200,
      headers: {
        'content-type': relPath.endsWith('.json')
          ? 'application/json; charset=utf-8'
          : 'application/octet-stream',
      },
    });
  }) as typeof fetch;
}

function getAiBgSpec(baseOrigin: string) {
  const catalogSpec = AI_MODEL_CATALOG.find((m) => m.id === 'ai-bg-isnet-q8');
  expect(catalogSpec).toBeDefined();
  return {
    ...catalogSpec!,
    url: new URL('ai-bg/resources.json', baseOrigin).href,
  };
}

describe('AI background removal assets for Capacitor Android', () => {
  const tempDirs: string[] = [];
  const originalFetch = globalThis.fetch;
  const originalCaches = (globalThis as { caches?: CacheStorage }).caches;
  const silentLogger = { log: () => {}, warn: () => {}, error: () => {} };

  function makeTempDir(prefix: string): string {
    const dir = mkdtempSync(join(tmpdir(), prefix));
    tempDirs.push(dir);
    return dir;
  }

  afterEach(() => {
    globalThis.fetch = originalFetch;
    if (originalCaches === undefined) {
      delete (globalThis as { caches?: CacheStorage }).caches;
    } else {
      (globalThis as { caches?: CacheStorage }).caches = originalCaches;
    }
    vi.restoreAllMocks();
    for (const dir of tempDirs.splice(0)) {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('reproduces the 4781-byte SPA fallback bug for extensionless chunks and fixes it with .bin staging', async () => {
    const { upstreamManifest, filesByName } = buildSampleAssets();
    const legacyDir = makeTempDir('ogun-ai-bg-legacy-');
    const stagedDir = makeTempDir('ogun-ai-bg-staged-');

    // Legacy layout: extensionless SHA-256 filenames directly in ai-bg/
    writeFileSync(join(legacyDir, 'resources.json'), JSON.stringify(upstreamManifest, null, 2));
    for (const [name, buf] of filesByName) {
      writeFileSync(join(legacyDir, name), buf);
    }

    delete (globalThis as { caches?: CacheStorage }).caches;
    const spec = getAiBgSpec('https://localhost/');

    // Confirm Capacitor Android SPA fallback returns 4,781-byte index.html for extensionless chunks
    globalThis.fetch = simulateCapacitorAndroidFetch(legacyDir);
    await expect(downloadModel(spec)).rejects.toThrow(/with size \d+ but got 4781/);

    // Stage via prepareAiBgAssets using mocked upstream fetch
    const upstreamFetch = (async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.endsWith('/resources.json')) {
        return new Response(JSON.stringify(upstreamManifest), { status: 200 });
      }
      const name = url.split('/').pop() ?? '';
      const bytes = filesByName.get(name);
      if (!bytes) return new Response('Not Found', { status: 404 });
      return new Response(Buffer.from(bytes), { status: 200 });
    }) as typeof fetch;

    const result = await prepareAiBgAssets({
      cacheDir: stagedDir,
      upstreamBase: 'https://staticimgly.example/dist/',
      fetchImpl: upstreamFetch,
      copyLicenses: false,
      logger: silentLogger,
    });
    expect(result.status).toBe('downloaded');
    expect(isCacheComplete(stagedDir)).toBe(true);

    const stagedManifest = JSON.parse(
      readFileSync(join(stagedDir, 'resources.json'), 'utf8'),
    ) as AiBgManifest;
    const { publicPath } = buildAiBgRemovalOptions('/', 'https://localhost/');
    for (const key of INCLUDED_KEYS) {
      for (const chunk of stagedManifest[key].chunks) {
        expect(chunk.name).toMatch(/\.bin$/);
        expect(hasCapacitorSafeExtension(chunk.name)).toBe(true);
        const resolved = new URL(chunk.name, publicPath);
        const lastSeg = resolved.pathname.split('/').pop() ?? '';
        expect(lastSeg.includes('.')).toBe(true);
      }
    }

    // Serve staged dir through the Capacitor Android router simulator and download every chunk
    const progressCalls: Array<[number, number]> = [];
    globalThis.fetch = simulateCapacitorAndroidFetch(stagedDir);
    await expect(
      downloadModel(spec, (loaded, total) => progressCalls.push([loaded, total])),
    ).resolves.toBeUndefined();

    const expectedTotal = INCLUDED_KEYS.reduce(
      (sum, key) => sum + stagedManifest[key].size,
      0,
    );
    expect(progressCalls[progressCalls.length - 1]).toEqual([expectedTotal, expectedTotal]);
  });

  it('migrates a legacy extensionless cache in place without re-downloading and stays cached afterwards', async () => {
    const { upstreamManifest, filesByName } = buildSampleAssets();
    const cacheDir = makeTempDir('ogun-ai-bg-migrate-');

    writeFileSync(join(cacheDir, 'resources.json'), JSON.stringify(upstreamManifest, null, 2));
    for (const [name, buf] of filesByName) {
      writeFileSync(join(cacheDir, name), buf);
    }

    expect(isCacheComplete(cacheDir)).toBe(false);

    const noNetworkFetch = (() => {
      throw new Error('Unexpected network request during legacy cache migration');
    }) as typeof fetch;

    const migrated = await prepareAiBgAssets({
      cacheDir,
      fetchImpl: noNetworkFetch,
      copyLicenses: false,
      logger: silentLogger,
    });
    expect(migrated.status).toBe('migrated');
    expect(isCacheComplete(cacheDir)).toBe(true);

    const files = readdirSync(cacheDir);
    expect(files.every((name) => hasCapacitorSafeExtension(name))).toBe(true);
    const binFiles = files.filter((name) => name.endsWith('.bin'));
    expect(binFiles).toHaveLength(filesByName.size);

    const rewritten = JSON.parse(
      readFileSync(join(cacheDir, 'resources.json'), 'utf8'),
    ) as AiBgManifest;
    for (const key of INCLUDED_KEYS) {
      for (const chunk of rewritten[key].chunks) {
        expect(chunk.name).toBe(`${chunk.hash}.bin`);
        const bytes = readFileSync(join(cacheDir, chunk.name));
        expect(sha256Hex(bytes)).toBe(chunk.hash);
      }
    }

    const secondRun = await prepareAiBgAssets({
      cacheDir,
      fetchImpl: noNetworkFetch,
      copyLicenses: false,
      logger: silentLogger,
    });
    expect(secondRun.status).toBe('cached');
  });

  it('enforces Capacitor-safe chunk extensions in Vite, Nginx revalidation, and bumped CI cache keys', () => {
    const viteConfig = readFileSync(resolve(REPO_ROOT, 'apps/web/vite.config.ts'), 'utf8');
    expect(viteConfig).toContain("lastSeg.includes('.')");
    expect(viteConfig).toMatch(/urlPattern:\s*\/\\\/ai-bg\\\/resources\\\.json\$\/i[\s\S]*?handler:\s*'NetworkFirst'/);
    expect(viteConfig).toMatch(/urlPattern:\s*\/\\\/ai-bg\\\/\.\*\\\.bin\$\/i[\s\S]*?handler:\s*'CacheFirst'/);

    const nginx = readFileSync(resolve(REPO_ROOT, 'packaging/docker/nginx.conf'), 'utf8');
    expect(nginx).toContain('location = /ai-bg/resources.json');

    for (const wf of [
      'android.yml',
      'ci.yml',
      'deploy-pages.yml',
      'desktop.yml',
      'release.yml',
    ]) {
      const content = readFileSync(resolve(REPO_ROOT, '.github/workflows', wf), 'utf8');
      expect(content).toContain('key: ai-bg-1.7.0-bin');
      expect(content).not.toMatch(/key:\s*ai-bg-1\.7\.0\s*$/m);
    }
  });

  it('validates the local staged ai-bg cache when present', () => {
    if (!existsSync(join(defaultCacheDir, 'resources.json'))) {
      return;
    }

    expect(isCacheComplete(defaultCacheDir)).toBe(true);

    const manifest = JSON.parse(
      readFileSync(join(defaultCacheDir, 'resources.json'), 'utf8'),
    ) as AiBgManifest;
    const { publicPath } = buildAiBgRemovalOptions('/', 'https://localhost/');

    for (const key of INCLUDED_KEYS) {
      expect(manifest[key]).toBeDefined();
      for (const chunk of manifest[key].chunks) {
        expect(chunk.name).toMatch(/\.bin$/);
        expect(hasCapacitorSafeExtension(chunk.name)).toBe(true);
        const resolved = new URL(chunk.name, publicPath);
        const lastSeg = resolved.pathname.split('/').pop() ?? '';
        expect(lastSeg.includes('.')).toBe(true);
      }
    }

    for (const name of readdirSync(defaultCacheDir)) {
      expect(hasCapacitorSafeExtension(name)).toBe(true);
    }
  });
});
