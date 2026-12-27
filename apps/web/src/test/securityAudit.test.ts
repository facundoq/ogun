import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  isTrustedElectronUrl,
  validateNativeFfmpegArgs,
  validateOutputFilename,
} from '../../electron/ffmpegArgs';
import { isFormattedCitationStyle } from '../engines/citationStyles';
import { resolveTargetDimensions } from '../engines/imageCodecs';
import {
  buildVideoConvertArgs,
  type VideoCodec,
  type VideoOutputFormat,
} from '../engines/media';
import { sanitizePlatformFilename } from '../platform';
import { inferMimeFromFilename } from '../platform/handoff';
import { AI_MODEL_CATALOG, downloadModel } from '../platform/modelCache';
import { detectTextPayload, detectZipBatchFromEntries } from '../platform/smartDetect';
import { deserializeProject } from '../tools/pixel-editor/layers';
import { parseWorkflowFile } from '../workflows/storage';

const THIS_DIR = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(THIS_DIR, '../../../..');

describe('Security Audit Regressions', () => {
  describe('Electron native FFmpeg IPC argument & origin validation', () => {
    it('accepts every legitimate buildVideoConvertArgs and extractAudio command shape', () => {
      const formats: VideoOutputFormat[] = ['mp4', 'webm', 'mov', 'mkv', 'avi', 'wmv', 'gif'];
      const codecs: VideoCodec[] = [
        'auto',
        'libx264',
        'libx265',
        'libvpx',
        'libvpx-vp9',
        'libsvtav1',
        'mpeg4',
        'copy',
      ];

      for (const outputFormat of formats) {
        for (const videoCodec of codecs) {
          const args = buildVideoConvertArgs('__INPUT__', '__OUTPUT__', {
            outputFormat,
            videoCodec,
          });
          expect(() => validateNativeFfmpegArgs(args)).not.toThrow();
        }
      }

      const presets = ['original', '16:9', '1:1', '9:16'] as const;
      for (const aspectPreset of presets) {
        expect(() =>
          validateNativeFfmpegArgs(
            buildVideoConvertArgs('__INPUT__', '__OUTPUT__', {
              outputFormat: 'mp4',
              aspectPreset,
              scaleWidth: 720,
              startSeconds: 1.5,
              durationSeconds: 10,
              targetSizeMb: 5,
              removeAudio: true,
            }),
          ),
        ).not.toThrow();

        expect(() =>
          validateNativeFfmpegArgs(
            buildVideoConvertArgs('__INPUT__', '__OUTPUT__', {
              outputFormat: 'webm',
              aspectPreset,
              customWidth: 640,
              customHeight: 480,
            }),
          ),
        ).not.toThrow();

        expect(() =>
          validateNativeFfmpegArgs(
            buildVideoConvertArgs('__INPUT__', '__OUTPUT__', {
              outputFormat: 'mkv',
              aspectPreset,
              maxHeight: 720,
            }),
          ),
        ).not.toThrow();
      }

      // extractAudio shape
      expect(() =>
        validateNativeFfmpegArgs(['-i', '__INPUT__', '-vn', '__OUTPUT__']),
      ).not.toThrow();

      // Output filename extension validation
      expect(validateOutputFilename('output.mp4')).toBe('output.mp4');
      expect(validateOutputFilename('../../clip.webm')).toBe('clip.webm');
      expect(() => validateOutputFilename('payload.sh')).toThrow(/Disallowed/);
      expect(() => validateOutputFilename('payload.exe')).toThrow(/Disallowed/);
    });

    it('rejects arbitrary file I/O, SSRF URLs, dangerous protocols, and bad filters', () => {
      const badArgSets: string[][] = [
        ['-i', '/etc/passwd', '__OUTPUT__'],
        ['-i', '__INPUT__', '/tmp/pwned.mp4'],
        ['-i', '__INPUT__', '__OUTPUT__', '/tmp/extra.mp4'],
        ['-i', 'https://example.com/evil.mp4', '__OUTPUT__'],
        ['-i', 'concat:/etc/passwd|/etc/group', '__OUTPUT__'],
        ['-i', 'pipe:0', '__OUTPUT__'],
        ['-i', '__INPUT__', '-vf', 'movie=/etc/passwd', '__OUTPUT__'],
        ['-i', '__INPUT__', '-filter_complex_script', '/tmp/f', '__OUTPUT__'],
        ['-i', '__INPUT__', '-i', '__INPUT__', '__OUTPUT__'],
        ['-i', '__INPUT__'],
        ['-i', '__INPUT__', '-c:v', 'libx264', '-y', '__OUTPUT__'],
        ['-i', '__INPUT__', '-vf', "crop='min(iw,ih)':'min(iw,ih)';scale=100:100", '__OUTPUT__'],
        ['-i', '__INPUT__', '-b:v', '99999999k', '__OUTPUT__'],
      ];

      for (const bad of badArgSets) {
        expect(() => validateNativeFfmpegArgs(bad), `expected reject for ${JSON.stringify(bad)}`).toThrow();
      }
    });

    it('restricts Electron IPC sender URLs strictly to app origin (and localhost only in dev)', () => {
      expect(isTrustedElectronUrl('capacitor-electron://localhost/', true)).toBe(true);
      expect(isTrustedElectronUrl('capacitor-electron://app/video', true)).toBe(true);
      expect(isTrustedElectronUrl('http://localhost:5173/', false)).toBe(true);
      expect(isTrustedElectronUrl('http://127.0.0.1:4173/', false)).toBe(true);
      expect(isTrustedElectronUrl('http://localhost:5173/', true)).toBe(false);
      expect(isTrustedElectronUrl('https://evil.example/', false)).toBe(false);
      expect(isTrustedElectronUrl('file:///etc/passwd', false)).toBe(false);
      expect(isTrustedElectronUrl('data:text/html,<script>alert(1)</script>', false)).toBe(false);
      expect(isTrustedElectronUrl('', false)).toBe(false);
    });
  });

  describe('Web XSS, Workflow Import, and Platform Filename Sanitization', () => {
    it('eliminates dangerouslySetInnerHTML from BarcodeGenerateTool and uses img preview', () => {
      const barcodeSrc = readFileSync(
        resolve(REPO_ROOT, 'apps/web/src/tools/barcode-studio/index.tsx'),
        'utf8',
      );
      expect(barcodeSrc).not.toContain('dangerouslySetInnerHTML');
      expect(barcodeSrc).toContain('<img');
      expect(barcodeSrc).toContain('URL.createObjectURL');
    });

    it('rejects prototype keys, invalid param types, and oversized step counts in parseWorkflowFile', () => {
      for (const protoKey of ['toString', 'constructor', '__proto__']) {
        expect(() =>
          parseWorkflowFile(
            JSON.stringify({
              format: 'ogun-workflow',
              version: 1,
              workflow: {
                name: 'Proto Test',
                steps: [{ id: 's1', toolId: protoKey, params: {} }],
              },
            }),
          ),
        ).toThrow(/Unknown tool ID/i);
      }

      // Strips unknown / prototype keys and coerces invalid param types back to safe defaults
      const parsed = parseWorkflowFile(
        '{"format":"ogun-workflow","version":1,"workflow":{"name":"Safe","steps":[{"id":"s1","toolId":"img-compress","params":{"__proto__":{"polluted":true},"evil":"x","format":"not-a-format","quality":"high","maxWidth":9999999}}]}}',
      );
      const stepParams = parsed.steps[0].params;
      expect(Object.prototype.hasOwnProperty.call(stepParams, 'evil')).toBe(false);
      expect(({} as Record<string, unknown>).polluted).toBeUndefined();
      expect(stepParams.format).not.toBe('not-a-format');
      expect(typeof stepParams.quality).toBe('number');

      // Rejects > 50 steps
      const tooManySteps = Array.from({ length: 51 }, (_, i) => ({
        id: `s${i}`,
        toolId: 'text-case',
        params: {},
      }));
      expect(() =>
        parseWorkflowFile(
          JSON.stringify({
            format: 'ogun-workflow',
            version: 1,
            workflow: { name: 'Huge', steps: tooManySteps },
          }),
        ),
      ).toThrow(/too many steps/i);
    });

    it('sanitizes platform filenames against traversal and control chars', () => {
      expect(sanitizePlatformFilename('../../etc/passwd')).toBe('passwd');
      expect(sanitizePlatformFilename('..\\windows\\win.ini')).toBe('win.ini');
      expect(sanitizePlatformFilename('..')).toBe('ogun-output');
      expect(sanitizePlatformFilename('.')).toBe('ogun-output');
      expect(sanitizePlatformFilename('bad\x00name\n.pdf')).toBe('bad_name_.pdf');
      expect(sanitizePlatformFilename('...hidden.png')).toBe('hidden.png');
    });
  });

  describe('Android, Service Worker, Docker, Nginx, and CI Config Security', () => {
    it('hardens Android manifest, OgunFileSaverPlugin, and MainActivity', () => {
      const manifest = readFileSync(
        resolve(REPO_ROOT, 'apps/web/android/app/src/main/AndroidManifest.xml'),
        'utf8',
      );
      expect(manifest).toContain('android:allowBackup="false"');
      expect(manifest).toMatch(
        /<uses-permission\s+android:name="android\.permission\.INTERNET"\s+tools:node="remove"\s*\/>/,
      );

      const saver = readFileSync(
        resolve(REPO_ROOT, 'apps/web/android/app/src/main/java/com/facundoq/ogun/OgunFileSaverPlugin.java'),
        'utf8',
      );
      expect(saver).toContain('resolveAuthorizedTempFile');
      expect(saver).toContain('__ogun_save_tmp');
      expect(saver).toContain('getCanonicalFile()');
      expect(saver).not.toContain('resolver.openInputStream(uri)');

      const activity = readFileSync(
        resolve(REPO_ROOT, 'apps/web/android/app/src/main/java/com/facundoq/ogun/MainActivity.java'),
        'utf8',
      );
      expect(activity).toContain('isSafeExternalUri');
      expect(activity).toContain('JSONObject.quote(json)');
      expect(activity).toContain('JSON.parse(');
      expect(activity).not.toContain('var payload = "\n');
    });

    it('hardens share-target-sw.js, nginx.conf, Dockerfile, and GitHub workflows', () => {
      const sw = readFileSync(resolve(REPO_ROOT, 'apps/web/public/share-target-sw.js'), 'utf8');
      expect(sw).toContain('url.origin !== self.location.origin');
      expect(sw).toContain("'Content-Type': 'application/octet-stream'");
      expect(sw).toContain("'X-Content-Type-Options': 'nosniff'");

      const nginx = readFileSync(resolve(REPO_ROOT, 'packaging/docker/nginx.conf'), 'utf8');
      expect(nginx).toContain('server_tokens off;');
      expect(nginx).toContain("frame-ancestors 'none'");
      expect(nginx).toContain('X-Frame-Options "DENY"');
      expect(nginx).toContain('Permissions-Policy');
      const cacheBlockMatches = nginx.match(/add_header Cache-Control/g) ?? [];
      const frameOptionMatches = nginx.match(/add_header X-Frame-Options "DENY"/g) ?? [];
      expect(frameOptionMatches.length).toBeGreaterThanOrEqual(cacheBlockMatches.length + 1);

      const dockerfile = readFileSync(resolve(REPO_ROOT, 'Dockerfile'), 'utf8');
      expect(dockerfile).toContain('nginxinc/nginx-unprivileged');

      const ciYml = readFileSync(resolve(REPO_ROOT, '.github/workflows/ci.yml'), 'utf8');
      expect(ciYml).toMatch(/permissions:\s*\n\s*contents:\s*read/);

      const releaseYml = readFileSync(resolve(REPO_ROOT, '.github/workflows/release.yml'), 'utf8');
      const topPerms = releaseYml.slice(0, releaseYml.indexOf('jobs:'));
      expect(topPerms).toContain('contents: read');
      expect(topPerms).not.toContain('contents: write');
      const publishIdx = releaseYml.indexOf('  publish:');
      const publishPlayIdx = releaseYml.indexOf('  publish-play-store:');
      expect(releaseYml.slice(publishIdx, publishPlayIdx)).toContain('contents: write');

      const playStoreYml = readFileSync(resolve(REPO_ROOT, '.github/workflows/play-store.yml'), 'utf8');
      expect(playStoreYml).toContain('^v[0-9]+\\.[0-9]+\\.[0-9]+');
    });
  });

  describe('Round 2 Deep Security Audit Regressions', () => {
    it('hardens Pixel Editor project deserialization against unsafe URLs, huge dims, and bad modes', async () => {
      await expect(
        deserializeProject(
          JSON.stringify({
            format: 'ogun-paint-v1',
            width: 16,
            height: 16,
            layers: [{ id: 'l1', name: 'Evil', pngDataUrl: 'https://evil.example/beacon.png' }],
          }),
        ),
      ).rejects.toThrow(/unsafe layer image URL/i);

      await expect(
        deserializeProject(
          JSON.stringify({
            format: 'ogun-paint-v1',
            width: 16,
            height: 16,
            layers: [
              { id: 'l1', name: 'Svg', pngDataUrl: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=' },
            ],
          }),
        ),
      ).rejects.toThrow(/unsafe layer image URL/i);

      await expect(
        deserializeProject(
          JSON.stringify({
            format: 'ogun-paint-v1',
            width: 50000,
            height: 16,
            layers: [{ id: 'l1', name: 'Huge', pngDataUrl: 'data:image/png;base64,AA==' }],
          }),
        ),
      ).rejects.toThrow(/Invalid ogun paint project/i);

      const tooManyLayers = Array.from({ length: 65 }, (_, i) => ({
        id: `l${i}`,
        name: `L${i}`,
        pngDataUrl: 'data:image/png;base64,AA==',
      }));
      await expect(
        deserializeProject(
          JSON.stringify({
            format: 'ogun-paint-v1',
            width: 16,
            height: 16,
            layers: tooManyLayers,
          }),
        ),
      ).rejects.toThrow(/Invalid ogun paint project/i);

      // Valid project sanitizes invalid blendMode and out-of-range opacity
      const origImage = globalThis.Image;
      class MockImage {
        onload: (() => void) | null = null;
        onerror: (() => void) | null = null;
        set src(_val: string) {
          queueMicrotask(() => this.onload?.());
        }
      }
      globalThis.Image = MockImage as unknown as typeof Image;
      try {
        const res = await deserializeProject(
          JSON.stringify({
            format: 'ogun-paint-v1',
            width: 16,
            height: 16,
            layers: [
              {
                id: 'l1',
                name: 'Layer',
                opacity: 999,
                blendMode: 'invalid-mode',
                pngDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
              },
            ],
          }),
        );
        expect(res.layers[0].opacity).toBe(100);
        expect(res.layers[0].blendMode).toBe('source-over');
      } finally {
        globalThis.Image = origImage;
      }
    });

    it('avoids ReDoS in detectTextPayload and filters traversal entries in detectZipBatchFromEntries', () => {
      const start = performance.now();
      detectTextPayload(`${':'.repeat(50000)}!`);
      detectTextPayload(`${'<a'.repeat(20000)}>`);
      expect(performance.now() - start).toBeLessThan(100);

      const batch = detectZipBatchFromEntries(
        [
          { name: '../evil.png', isDir: false },
          { name: '/etc/passwd.png', isDir: false },
          { name: 'C:\\Windows\\win.png', isDir: false },
          { name: 'ok.png', isDir: false },
        ],
        'mixed.zip',
        1024,
      );
      expect(batch?.entryPaths).toEqual(['ok.png']);

      const tooMany = Array.from({ length: 501 }, (_, i) => ({ name: `f${i}.png`, isDir: false }));
      expect(detectZipBatchFromEntries(tooMany, 'huge.zip', 1024)).toBeNull();
    });

    it('guards prototype keys in handoff MIME and citation style lookups', () => {
      for (const protoKey of ['toString', 'constructor', '__proto__']) {
        expect(inferMimeFromFilename(`file.${protoKey}`)).toBe('application/octet-stream');
        expect(isFormattedCitationStyle(protoKey)).toBe(false);
      }
    });

    it('rejects cross-origin and traversal chunk URLs in tampered AI model manifests', async () => {
      const origFetch = globalThis.fetch;
      const origCaches = (globalThis as { caches?: CacheStorage }).caches;
      const spec = {
        ...AI_MODEL_CATALOG.find((m) => m.id === 'ai-bg-isnet-q8')!,
        url: 'https://ogun.local/ai-bg/resources.json',
      };
      delete (globalThis as { caches?: CacheStorage }).caches;
      try {
        for (const badName of ['https://evil.example/chunk.bin', '../../secret.bin', '//evil.example/x']) {
          globalThis.fetch = (async () =>
            new Response(
              JSON.stringify({
                '/models/isnet_quint8': {
                  chunks: [{ name: badName, offsets: [0, 4] }],
                  size: 4,
                },
              }),
              { status: 200 },
            )) as unknown as typeof fetch;
          await expect(downloadModel(spec)).rejects.toThrow(/unsafe model chunk name/i);
        }
      } finally {
        globalThis.fetch = origFetch;
        if (origCaches === undefined) {
          delete (globalThis as { caches?: CacheStorage }).caches;
        } else {
          (globalThis as { caches?: CacheStorage }).caches = origCaches;
        }
      }
    });

    it('clamps extreme image resize target dimensions to <= 16384', () => {
      expect(resolveTargetDimensions(100, 100, { width: 999999, height: 999999 })).toEqual({
        width: 16384,
        height: 16384,
      });
      expect(resolveTargetDimensions(1000, 500, { scaleFactor: 1000 })).toEqual({
        width: 16384,
        height: 16384,
      });
    });

    it('enforces sandbox checks in native FFI plugins, PDF.js hardening, and docker-compose cap_drop', () => {
      const kt = readFileSync(
        resolve(
          REPO_ROOT,
          'packages/capacitor-ogun-native/android/src/main/java/dev/ogun/nativeplugin/OgunNativePlugin.kt',
        ),
        'utf8',
      );
      expect(kt).toContain('resolveSandboxPath');
      expect(kt).toContain('Unauthorized file path outside app sandbox');

      const swift = readFileSync(
        resolve(REPO_ROOT, 'packages/capacitor-ogun-native/ios/Plugin/OgunNativePlugin.swift'),
        'utf8',
      );
      expect(swift).toContain('resolveSandboxPath');
      expect(swift).toContain('Unauthorized file path outside app sandbox');

      const viewer = readFileSync(
        resolve(REPO_ROOT, 'apps/web/src/tools/pdf-viewer/pdfViewerEngine.ts'),
        'utf8',
      );
      expect(viewer).toContain('enableXfa: false');
      expect(viewer).toContain('MAX_OUTLINE_DEPTH');

      const sign = readFileSync(resolve(REPO_ROOT, 'apps/web/src/tools/pdf-sign/index.tsx'), 'utf8');
      expect(sign).toContain('enableXfa: false');

      const diff = readFileSync(
        resolve(REPO_ROOT, 'apps/web/src/tools/pdf-diff/pdfDiffEngine.ts'),
        'utf8',
      );
      expect(diff).toContain('enableXfa: false');

      const compose = readFileSync(resolve(REPO_ROOT, 'docker-compose.yml'), 'utf8');
      expect(compose).toContain('cap_drop:');
      expect(compose).toContain('- ALL');
    });

    it('configures Linux Flatpak with zero network access, portal-only files, <=512px icon, and CI metadata guard', () => {
      const req = createRequire(import.meta.url);
      const builderConfig = req(
        resolve(REPO_ROOT, 'apps/web/electron/electron-builder.config.js'),
      ) as {
        appId: string;
        linux: { target: string[]; icon: string };
        flatpak: {
          runtime: string;
          runtimeVersion: string;
          base: string;
          baseVersion: string;
          finishArgs: string[];
        };
      };

      expect(builderConfig.appId).toBe('com.facundoq.ogun');
      expect(builderConfig.linux.target).toContain('flatpak');
      expect(builderConfig.linux.icon).toBe('assets/icon-512.png');

      const iconBytes = readFileSync(resolve(REPO_ROOT, 'apps/web/electron/assets/icon-512.png'));
      expect(Array.from(iconBytes.subarray(0, 8))).toEqual([
        0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
      ]);
      const iconWidth = iconBytes.readUInt32BE(16);
      const iconHeight = iconBytes.readUInt32BE(20);
      expect(iconWidth).toBeGreaterThan(0);
      expect(iconHeight).toBeGreaterThan(0);
      expect(iconWidth).toBeLessThanOrEqual(512);
      expect(iconHeight).toBeLessThanOrEqual(512);

      expect(builderConfig.flatpak.runtime).toBe('org.freedesktop.Platform');
      expect(builderConfig.flatpak.runtimeVersion).toBe('24.08');
      expect(builderConfig.flatpak.base).toBe('org.electronjs.Electron2.BaseApp');
      expect(builderConfig.flatpak.baseVersion).toBe('24.08');

      const { finishArgs } = builderConfig.flatpak;
      expect(Array.isArray(finishArgs)).toBe(true);
      expect(finishArgs.length).toBeGreaterThan(0);
      for (const arg of finishArgs) {
        expect(arg).not.toMatch(/^--share=network\b/);
        expect(arg).not.toMatch(/^--filesystem=host\b/);
        expect(arg).not.toMatch(/^--filesystem=home\b/);
      }

      const releaseWorkflow = readFileSync(
        resolve(REPO_ROOT, '.github/workflows/release.yml'),
        'utf8',
      );
      expect(releaseWorkflow).toContain('flatpak-builder');
      expect(releaseWorkflow).toContain('org.freedesktop.Platform//24.08');
      expect(releaseWorkflow).toContain('org.electronjs.Electron2.BaseApp//24.08');
      expect(releaseWorkflow).toContain('^shared=.*network');
      expect(releaseWorkflow).toContain('*.flatpak');
    });
  });
});
