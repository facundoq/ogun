import { execSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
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

const rawBase = process.env.VITE_BASE_PATH || '/';
const base = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;

function resolveTesseractAssets(): Record<string, string> {
  const requireFromWeb = createRequire(import.meta.url);
  const tessPkg = requireFromWeb.resolve('tesseract.js/package.json');
  const requireFromTess = createRequire(tessPkg);
  const coreDir = dirname(requireFromTess.resolve('tesseract.js-core/package.json'));
  return {
    'worker.min.js': join(dirname(tessPkg), 'dist', 'worker.min.js'),
    'tesseract-core-lstm.wasm.js': join(coreDir, 'tesseract-core-lstm.wasm.js'),
    'tesseract-core-simd-lstm.wasm.js': join(coreDir, 'tesseract-core-simd-lstm.wasm.js'),
    'tesseract-core-relaxedsimd-lstm.wasm.js': join(
      coreDir,
      'tesseract-core-relaxedsimd-lstm.wasm.js',
    ),
  };
}

function selfHostTesseractPlugin(basePath: string): Plugin {
  const assets = resolveTesseractAssets();
  const routePrefix = `${basePath}tesseract/`;

  return {
    name: 'ogun-self-host-tesseract',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const urlPath = req.url?.split('?')[0];
        if (!urlPath || !urlPath.startsWith(routePrefix)) return next();
        const filename = urlPath.slice(routePrefix.length);
        const filePath = assets[filename];
        if (!filePath) return next();
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.end(readFileSync(filePath));
      });
    },
    writeBundle(options) {
      const outDir = join(options.dir ?? 'dist', 'tesseract');
      mkdirSync(outDir, { recursive: true });
      for (const [filename, srcPath] of Object.entries(assets)) {
        copyFileSync(srcPath, join(outDir, filename));
      }
    },
  };
}

export default defineConfig({
  base,
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __APP_BUILD_TIME__: JSON.stringify(buildTime),
    __APP_GIT_COMMIT__: JSON.stringify(gitCommit),
  },
  plugins: [
    react(),
    tailwindcss(),
    selfHostTesseractPlugin(base),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'theme-init.js', 'icons/*', 'fonts/*.woff2'],
      manifest: {
        name: 'Ogun — Local Offline Multitool',
        short_name: 'Ogun',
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
            purpose: 'any maskable',
          },
          {
            src: `${base}icons/icon-512.png`,
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable',
          },
          {
            src: `${base}favicon.svg`,
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,jpg,gif,woff2,json}'],
        globIgnores: ['tesseract/**'],
        navigateFallback: `${base}index.html`,
        maximumFileSizeToCacheInBytes: 10 * 1024 * 1024,
        runtimeCaching: [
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
              cacheName: 'ogun-wasm-packs',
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
              cacheName: 'ogun-wasm-glue',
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
    exclude: ['@ffmpeg/ffmpeg', '@ffmpeg/util'],
  },
  worker: {
    format: 'es',
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    exclude: ['e2e/**', 'node_modules/**'],
  },
});
