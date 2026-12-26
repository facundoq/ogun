import { execSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
  version: string;
};

function resolveGitCommit(): string {
  const envSha = process.env.GITHUB_SHA?.trim();
  if (envSha) return envSha;
  try {
    return execSync('git rev-parse HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString('utf8')
      .trim();
  } catch {
    return 'dev';
  }
}

const buildTime = new Date().toISOString();
const gitCommit = resolveGitCommit();
const wasmCacheVersion = `${pkg.version}-${gitCommit}`;

const rawBase = process.env.VITE_BASE_PATH || '/';
const base = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;

const TESSERACT_BUNDLED_LANGS = ['eng', 'spa', 'fra', 'deu', 'por'] as const;
const AI_BG_CACHE_DIR = fileURLToPath(new URL('./.cache/ai-bg-1.7.0', import.meta.url));

function contentTypeForAiBgFile(filename: string): string {
  if (filename.endsWith('.json')) return 'application/json; charset=utf-8';
  if (filename.endsWith('.md')) return 'text/markdown; charset=utf-8';
  return 'application/octet-stream';
}

interface SelfHostedAsset {
  srcPath: string;
  contentType: string;
}

function resolveSelfHostedAssets(_bundleOfflineAssets: boolean): Record<string, SelfHostedAsset> {
  const requireFromWeb = createRequire(import.meta.url);
  const tessPkg = requireFromWeb.resolve('tesseract.js/package.json');
  const requireFromTess = createRequire(tessPkg);
  const coreDir = dirname(requireFromTess.resolve('tesseract.js-core/package.json'));

  const assets: Record<string, SelfHostedAsset> = {
    'tesseract/worker.min.js': {
      srcPath: join(dirname(tessPkg), 'dist', 'worker.min.js'),
      contentType: 'application/javascript; charset=utf-8',
    },
    'tesseract/tesseract-core-lstm.wasm.js': {
      srcPath: join(coreDir, 'tesseract-core-lstm.wasm.js'),
      contentType: 'application/javascript; charset=utf-8',
    },
    'tesseract/tesseract-core-simd-lstm.wasm.js': {
      srcPath: join(coreDir, 'tesseract-core-simd-lstm.wasm.js'),
      contentType: 'application/javascript; charset=utf-8',
    },
    'tesseract/tesseract-core-relaxedsimd-lstm.wasm.js': {
      srcPath: join(coreDir, 'tesseract-core-relaxedsimd-lstm.wasm.js'),
      contentType: 'application/javascript; charset=utf-8',
    },
  };

  for (const lang of TESSERACT_BUNDLED_LANGS) {
    const langPkgDir = dirname(requireFromWeb.resolve(`@tesseract.js-data/${lang}/package.json`));
    assets[`tesseract/lang/${lang}.traineddata.gz`] = {
      srcPath: join(langPkgDir, '4.0.0_best_int', `${lang}.traineddata.gz`),
      contentType: 'application/gzip',
    };
  }

  const ffmpegDistDir = dirname(dirname(requireFromWeb.resolve('@ffmpeg/core')));
  assets['ffmpeg/ffmpeg-core.js'] = {
    srcPath: join(ffmpegDistDir, 'esm', 'ffmpeg-core.js'),
    contentType: 'text/javascript; charset=utf-8',
  };
  assets['ffmpeg/ffmpeg-core.wasm'] = {
    srcPath: join(ffmpegDistDir, 'esm', 'ffmpeg-core.wasm'),
    contentType: 'application/wasm',
  };

  const aiBgManifestPath = join(AI_BG_CACHE_DIR, 'resources.json');
  if (existsSync(aiBgManifestPath)) {
    const manifest = JSON.parse(readFileSync(aiBgManifestPath, 'utf8')) as Record<
      string,
      { chunks?: Array<{ name: string }> }
    >;
    assets['ai-bg/resources.json'] = {
      srcPath: aiBgManifestPath,
      contentType: contentTypeForAiBgFile('resources.json'),
    };
    for (const [key, entry] of Object.entries(manifest)) {
      for (const chunk of entry.chunks ?? []) {
        const lastSeg = chunk.name.split('/').pop() ?? '';
        if (!lastSeg.includes('.') || lastSeg.startsWith('.') || lastSeg.endsWith('.')) {
          throw new Error(
            `AI background removal chunk "${chunk.name}" (${key}) has no file extension, which breaks Capacitor Android WebViewLocalServer (SPA fallback serves index.html). Run "pnpm --filter @ogun/web prepare:ai-bg" to regenerate .bin-suffixed assets.`,
          );
        }
        const srcPath = join(AI_BG_CACHE_DIR, chunk.name);
        if (!existsSync(srcPath)) {
          throw new Error(
            `Missing staged AI background removal chunk "${chunk.name}" (${key}) in ${AI_BG_CACHE_DIR}. Run "pnpm --filter @ogun/web prepare:ai-bg" first.`,
          );
        }
        assets[`ai-bg/${chunk.name}`] = {
          srcPath,
          contentType: contentTypeForAiBgFile(chunk.name),
        };
      }
    }
    for (const licenseFile of ['LICENSE.md', 'ThirdPartyLicenses.json']) {
      const srcPath = join(AI_BG_CACHE_DIR, licenseFile);
      if (existsSync(srcPath)) {
        assets[`ai-bg/${licenseFile}`] = {
          srcPath,
          contentType: contentTypeForAiBgFile(licenseFile),
        };
      }
    }
  }

  return assets;
}

function selfHostOfflineAssetsPlugin(basePath: string, bundleOfflineAssets: boolean): Plugin {
  const assets = resolveSelfHostedAssets(bundleOfflineAssets);

  return {
    name: 'ogun-self-host-offline-assets',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const urlPath = req.url?.split('?')[0];
        if (!urlPath || !urlPath.startsWith(basePath)) return next();
        const relPath = urlPath.slice(basePath.length);
        const asset = assets[relPath];
        if (!asset) return next();
        res.setHeader('Content-Type', asset.contentType);
        res.end(readFileSync(asset.srcPath));
      });
    },
    writeBundle(options) {
      const baseOutDir = options.dir ?? 'dist';
      const hasAiBg = Boolean(assets['ai-bg/resources.json']);
      if (!hasAiBg && process.env.OGUN_ALLOW_MISSING_AI_BG !== 'true') {
        throw new Error(
          'Missing staged AI background removal assets in apps/web/.cache/ai-bg-1.7.0/. Run "pnpm --filter @ogun/web prepare:ai-bg" first.',
        );
      }
      for (const [relPath, asset] of Object.entries(assets)) {
        const destPath = join(baseOutDir, relPath);
        mkdirSync(dirname(destPath), { recursive: true });
        copyFileSync(asset.srcPath, destPath);
      }
    },
  };
}

const SITE_ORIGIN = (process.env.VITE_SITE_ORIGIN || 'https://ogun.download').replace(/\/+$/, '');

interface SeoRouteMeta {
  path: string;
  name: string;
  description: string;
}

function escapeHtmlAttr(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function extractToolRoutesForSeo(): SeoRouteMeta[] {
  const src = readFileSync(new URL('./src/registry/tools.ts', import.meta.url), 'utf8');
  const marker = 'export const TOOL_REGISTRY';
  const startIdx = src.indexOf(marker);
  if (startIdx < 0) return [];
  const body = src.slice(startIdx);

  const routes: SeoRouteMeta[] = [];
  const blockRe =
    /\{\s*id:\s*'[^']+',\s*name:\s*'([^']+)',[\s\S]*?description:\s*'([^']+)',[\s\S]*?path:\s*'(\/[a-z0-9-]+)'/g;
  for (const m of body.matchAll(blockRe)) {
    routes.push({
      name: m[1],
      description: m[2],
      path: m[3],
    });
  }
  return routes;
}

function seoStaticAssetsPlugin(): Plugin {
  let outDir = 'dist';

  return {
    name: 'ogun-seo-static-assets',
    configResolved(config) {
      outDir = config.build.outDir || 'dist';
    },
    closeBundle() {
      const indexHtmlPath = join(outDir, 'index.html');
      if (!existsSync(indexHtmlPath)) return;

      const baseHtml = readFileSync(indexHtmlPath, 'utf8');
      const tools = extractToolRoutesForSeo();
      const today = new Date().toISOString().slice(0, 10);

      // 1. robots.txt
      const robotsTxt = [
        'User-agent: *',
        'Allow: /',
        'Disallow: /share-target',
        '',
        `Sitemap: ${SITE_ORIGIN}/sitemap.xml`,
        '',
      ].join('\n');
      writeFileSync(join(outDir, 'robots.txt'), robotsTxt, 'utf8');

      // 2. sitemap.xml
      const urlEntries: { loc: string; priority: string; changefreq: string }[] = [
        { loc: `${SITE_ORIGIN}/`, priority: '1.0', changefreq: 'weekly' },
        { loc: `${SITE_ORIGIN}/offline`, priority: '0.6', changefreq: 'monthly' },
        { loc: `${SITE_ORIGIN}/workflows`, priority: '0.8', changefreq: 'monthly' },
        { loc: `${SITE_ORIGIN}/privacy`, priority: '0.5', changefreq: 'yearly' },
        ...tools.map((t) => ({
          loc: `${SITE_ORIGIN}${t.path}`,
          priority: '0.8',
          changefreq: 'monthly',
        })),
      ];
      const sitemapXml = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
        ...urlEntries.map(
          (u) =>
            `  <url>\n    <loc>${u.loc}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>${u.changefreq}</changefreq>\n    <priority>${u.priority}</priority>\n  </url>`,
        ),
        '</urlset>',
        '',
      ].join('\n');
      writeFileSync(join(outDir, 'sitemap.xml'), sitemapXml, 'utf8');

      // 3. Per-route static HTML entrypoints (HTTP 200 with unique SEO tags on GitHub Pages / Nginx)
      const staticRoutes: SeoRouteMeta[] = [
        ...tools,
        {
          path: '/offline',
          name: 'Tool Plugins & Offline AI Models',
          description:
            'Manage cached per-domain Rust WebAssembly tool plugins, Tesseract OCR language packs, FFmpeg WASM, and local ONNX AI models for 100% offline use.',
        },
        {
          path: '/workflows',
          name: 'Workflows',
          description:
            'Build, save, export, and run local multi-tool workflows in Ogun Tools with automatic execution and interactive step pauses.',
        },
        {
          path: '/privacy',
          name: 'Privacy Policy',
          description:
            'Privacy Policy for the Ogun Tools Android (com.facundoq.ogun) and iOS apps. No trackers, no ads, saves user data only locally in the app sandbox, and contacts no servers.',
        },
      ];

      for (const tool of staticRoutes) {
        const canonical = `${SITE_ORIGIN}${tool.path}`;
        const title = `${tool.name} — Free Local Offline Tool | Ogun Tools`;
        const desc = `${tool.description} Runs 100% locally in your browser with zero uploads and full offline support.`;
        const ldJson = JSON.stringify({
          '@context': 'https://schema.org',
          '@type': 'WebApplication',
          name: `${tool.name} — Ogun Tools`,
          url: canonical,
          applicationCategory: 'UtilitiesApplication',
          operatingSystem: 'Web, Linux, Windows, macOS, Android, iOS',
          offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
          description: tool.description,
        });
        const noscriptBlock =
          tool.path === '/privacy'
            ? `<noscript><main style="max-width:720px;margin:2rem auto;padding:0 1rem;font-family:system-ui,sans-serif;line-height:1.6;"><h1>Privacy Policy — Ogun Tools (Android &amp; iOS)</h1><p>Last updated: December 20, 2026. Applies to the Ogun Tools Android app (com.facundoq.ogun), iOS app, web app at ogun.download, desktop app, and CLI.</p><h2>Summary — Zero Data Collection</h2><ul><li><strong>No trackers:</strong> No analytics, telemetry, crash-reporting SDKs, or device fingerprinting.</li><li><strong>No ads:</strong> No advertising networks, ad SDKs, IDFA, or Android Advertising ID.</li><li><strong>Local app sandbox only:</strong> User data, preferences, and saved workflows are saved only locally in the app sandbox on your device.</li><li><strong>Contacts no servers:</strong> The Android and iOS apps run completely offline and contact no servers, cloud APIs, or remote backends.</li></ul><h2>Data Collection, Use, and Sharing</h2><p>Ogun Tools is an open-source, 100% local, offline-first utility suite. We do not collect, transmit, store on remote servers, sell, or share any personal or sensitive user data with any third parties. All file conversions, PDF/image/video/audio processing, OCR, encryption, and calculations run locally on your device.</p><h2>Permissions &amp; Local App Sandbox Storage</h2><p>Files selected or shared into Ogun Tools are processed locally in memory and exported outside the app sandbox only when you explicitly choose to save or share them. Camera access is used only when you open the QR &amp; Barcode Scanner and is never recorded or transmitted. All preferences, workflows, and cached processing assets stay strictly inside the local app sandbox on your device and can be cleared anytime from device settings or by uninstalling the app.</p><h2>Contact</h2><p>Questions? Contact contact@ogun.download or https://github.com/facundoq/ogun/issues.</p><p><a href="/">Back to Ogun Tools</a></p></main></noscript>`
            : `<noscript><main style="max-width:720px;margin:2rem auto;padding:0 1rem;font-family:system-ui,sans-serif;"><h1>${escapeHtmlAttr(tool.name)}</h1><p>${escapeHtmlAttr(desc)}</p><p><a href="/">Browse all Ogun Tools offline tools</a></p></main></noscript>`;

        const routeHtml = baseHtml
          .replace(/<title>[^<]*<\/title>/, `<title>${escapeHtmlAttr(title)}</title>`)
          .replace(
            /<meta\s+name="description"\s+content="[^"]*"\s*\/>/,
            `<meta name="description" content="${escapeHtmlAttr(desc)}" />`,
          )
          .replace(
            /<link\s+rel="canonical"\s+href="[^"]*"\s*\/>/,
            `<link rel="canonical" href="${canonical}" />`,
          )
          .replace(
            /<meta\s+property="og:title"\s+content="[^"]*"\s*\/>/,
            `<meta property="og:title" content="${escapeHtmlAttr(title)}" />`,
          )
          .replace(
            /<meta\s+property="og:description"\s+content="[^"]*"\s*\/>/,
            `<meta property="og:description" content="${escapeHtmlAttr(desc)}" />`,
          )
          .replace(
            /<meta\s+property="og:url"\s+content="[^"]*"\s*\/>/,
            `<meta property="og:url" content="${canonical}" />`,
          )
          .replace(
            /<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/>/,
            `<meta name="twitter:title" content="${escapeHtmlAttr(title)}" />`,
          )
          .replace(
            /<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/>/,
            `<meta name="twitter:description" content="${escapeHtmlAttr(desc)}" />`,
          )
          .replace(
            /<script id="ogun-ld-json" type="application\/ld\+json">[\s\S]*?<\/script>/,
            `<script id="ogun-ld-json" type="application/ld+json">${ldJson}</script>`,
          )
          .replace(/<noscript>[\s\S]*?<\/noscript>/, noscriptBlock);

        const routeDir = join(outDir, tool.path.replace(/^\/+/, ''));
        mkdirSync(routeDir, { recursive: true });
        writeFileSync(join(routeDir, 'index.html'), routeHtml, 'utf8');
      }
    },
  };
}

export default defineConfig(({ mode }) => {
  const bundleOfflineAssets =
    mode === 'offline' || process.env.VITE_BUNDLE_OFFLINE_ASSETS === 'true';

  return {
    base,
    define: {
      __APP_VERSION__: JSON.stringify(pkg.version),
      __APP_BUILD_TIME__: JSON.stringify(buildTime),
      __APP_GIT_COMMIT__: JSON.stringify(gitCommit),
      __OGUN_BUNDLED_OFFLINE_ASSETS__: JSON.stringify(bundleOfflineAssets),
      __OGUN_WASM_CACHE_VERSION__: JSON.stringify(wasmCacheVersion),
    },
    plugins: [
      react(),
      tailwindcss(),
      selfHostOfflineAssetsPlugin(base, bundleOfflineAssets),
      seoStaticAssetsPlugin(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: [
          'favicon.ico',
          'favicon.svg',
          'theme-init.js',
          'share-target-sw.js',
          'icons/apple-touch-icon.png',
          'icons/icon-*.png',
          'fonts/*.woff2',
        ],
        manifest: {
          name: 'Ogun Tools',
          short_name: 'Ogun Tools',
          description:
            'Open-source, 100% local, offline-first utility suite for crypto, GIF studio, images, PDFs, documents, and developer workflows.',
          theme_color: '#09090B',
          background_color: '#09090B',
          display: 'standalone',
          start_url: base,
          scope: base,
          icons: [
            {
              src: `${base}icons/icon-192.png`,
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: `${base}icons/icon-512.png`,
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: `${base}icons/icon-192-maskable.png`,
              sizes: '192x192',
              type: 'image/png',
              purpose: 'maskable',
            },
            {
              src: `${base}icons/icon-512-maskable.png`,
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
            {
              src: `${base}favicon.svg`,
              sizes: 'any',
              type: 'image/svg+xml',
              purpose: 'any',
            },
          ],
          share_target: {
            action: `${base}share-target`,
            method: 'POST',
            enctype: 'multipart/form-data',
            params: {
              title: 'title',
              text: 'text',
              url: 'url',
              files: [
                {
                  name: 'files',
                  accept: [
                    'image/*',
                    'application/pdf',
                    'video/*',
                    'audio/*',
                    'text/*',
                    'application/zip',
                    'application/json',
                    '.heic',
                    '.heif',
                    '.jxl',
                    '.docx',
                    '.xlsx',
                    '.csv',
                    '.7z',
                    '.tar',
                    '.gz',
                  ],
                },
              ],
            },
          },
          file_handlers: [
            {
              action: `${base}pdf-viewer`,
              accept: {
                'application/pdf': ['.pdf'],
              },
            },
          ],
        },
        workbox: {
          importScripts: [`${base}share-target-sw.js`],
          globPatterns: [
            'index.html',
            'manifest.webmanifest',
            'favicon.ico',
            'favicon.svg',
            'theme-init.js',
            'share-target-sw.js',
            'icons/apple-touch-icon.png',
            'icons/icon-*.png',
            'fonts/*.woff2',
            'assets/index-*.{js,css}',
          ],
          globIgnores: ['tesseract/**', 'ffmpeg/**', 'wasm/**', 'ai-bg/**'],
          navigateFallback: `${base}index.html`,
          maximumFileSizeToCacheInBytes: 10 * 1024 * 1024,
          runtimeCaching: [
            {
              urlPattern: /\/assets\/.*\.(?:js|mjs|css|wasm)$/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'ogun-assets-runtime',
                expiration: {
                  maxEntries: 250,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /\/icons\/.*$/i,
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'ogun-icons',
                expiration: {
                  maxEntries: 16,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /\/tesseract\/lang\/.*\.traineddata\.gz$/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'ogun-ai-models',
                expiration: {
                  maxEntries: 8,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /\/ffmpeg\/.*\.(?:js|wasm)$/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'ogun-ai-models',
                expiration: {
                  maxEntries: 8,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /\/ai-bg\/resources\.json$/i,
              handler: 'NetworkFirst',
              options: {
                networkTimeoutSeconds: 5,
                cacheName: 'ogun-ai-models',
                expiration: {
                  maxEntries: 4,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /\/ai-bg\/.*\.bin$/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'ogun-ai-models',
                expiration: {
                  maxEntries: 32,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /\/tesseract\/.*\.js$/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'ogun-tesseract-runtime',
                expiration: {
                  maxEntries: 8,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /\/wasm\/.*\.wasm$/i,
              handler: 'CacheFirst',
              options: {
                cacheName: `ogun-wasm-packs-${wasmCacheVersion}`,
                expiration: {
                  maxEntries: 32,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /\/wasm\/.*\.js$/i,
              handler: 'CacheFirst',
              options: {
                cacheName: `ogun-wasm-glue-${wasmCacheVersion}`,
                expiration: {
                  maxEntries: 32,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
      }),
    ],
    optimizeDeps: {
      exclude: [
        '@ffmpeg/ffmpeg',
        '@ffmpeg/util',
        '@jsquash/avif',
        '@jsquash/jxl',
        '@jsquash/jpeg',
        '@jsquash/oxipng',
        '@imgly/background-removal',
        'heic-to',
      ],
    },
    worker: {
      format: 'es',
    },
    test: {
      environment: 'jsdom',
      globals: true,
      setupFiles: ['./src/test/setup.ts'],
      exclude: ['e2e/**', 'electron/**', 'android/**', 'ios/**', 'node_modules/**'],
    },
  };
});
