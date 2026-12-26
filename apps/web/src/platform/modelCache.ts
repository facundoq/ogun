import { formatBytes } from './index';

export interface ToolPluginSpec {
  domain: string;
  label: string;
  description: string;
  wasmUrl: string;
  jsUrl: string;
}

export interface OnDemandModelSpec {
  id: string;
  name: string;
  category: 'ocr' | 'ai-bg' | 'media';
  description: string;
  approxBytes: number;
  url: string;
}

const BASE = import.meta.env.BASE_URL;

export const WASM_CACHE_VERSION =
  typeof __OGUN_WASM_CACHE_VERSION__ !== 'undefined' ? __OGUN_WASM_CACHE_VERSION__ : 'dev';
export const TOOL_PLUGIN_CACHE_PREFIX = 'ogun-wasm-packs';
export const TOOL_PLUGIN_GLUE_CACHE_PREFIX = 'ogun-wasm-glue';
export const TOOL_PLUGIN_CACHE = `${TOOL_PLUGIN_CACHE_PREFIX}-${WASM_CACHE_VERSION}`;
export const TOOL_PLUGIN_GLUE_CACHE = `${TOOL_PLUGIN_GLUE_CACHE_PREFIX}-${WASM_CACHE_VERSION}`;
export const MODEL_CACHE_NAME = 'ogun-ai-models';
export const PRELOAD_UPDATED_EVENT = 'ogun:preload-updated';

export const HAS_BUNDLED_OFFLINE_ASSETS =
  typeof __OGUN_BUNDLED_OFFLINE_ASSETS__ !== 'undefined' && __OGUN_BUNDLED_OFFLINE_ASSETS__;

export const TOOL_PLUGINS: ToolPluginSpec[] = [
  {
    domain: 'crypto',
    label: 'Crypto & Security',
    description: 'Hashes, UUID/ULID/NanoID, Passwords, JWT, Base64/58, AES-GCM/Age, SSH Keygen',
    wasmUrl: `${BASE}wasm/crypto/ogun_wasm_crypto_bg.wasm`,
    jsUrl: `${BASE}wasm/crypto/ogun_wasm_crypto.js`,
  },
  {
    domain: 'gif',
    label: 'GIF & Animation Studio',
    description: 'Frame inspector, reverse, speed/FPS, sprite sheets, optimizer, filters, and framing',
    wasmUrl: `${BASE}wasm/gif/ogun_wasm_gif_bg.wasm`,
    jsUrl: `${BASE}wasm/gif/ogun_wasm_gif.js`,
  },
  {
    domain: 'img',
    label: 'Image & Graphics Studio',
    description: 'Convert, compress, resize, filters, chroma key, EXIF strip, colors, and favicon packs',
    wasmUrl: `${BASE}wasm/img/ogun_wasm_img_bg.wasm`,
    jsUrl: `${BASE}wasm/img/ogun_wasm_img.js`,
  },
  {
    domain: 'pdf',
    label: 'PDF Powerhouse',
    description: 'Merge, split, rotate, compress, watermark/page numbers, image extract, and img→PDF',
    wasmUrl: `${BASE}wasm/pdf/ogun_wasm_pdf_bg.wasm`,
    jsUrl: `${BASE}wasm/pdf/ogun_wasm_pdf.js`,
  },
  {
    domain: 'archive',
    label: 'Archive Studio (.zip / .tar.gz / .7z)',
    description: 'Inspect file trees, selectively extract files, and build .zip/.tar/.tar.gz archives',
    wasmUrl: `${BASE}wasm/archive/ogun_wasm_archive_bg.wasm`,
    jsUrl: `${BASE}wasm/archive/ogun_wasm_archive.js`,
  },
  {
    domain: 'text',
    label: 'Text, Regex, Diff & Cron',
    description: 'Unicode stats, case converter, diff, regex AST, cron, lines, formatters',
    wasmUrl: `${BASE}wasm/text/ogun_wasm_text_bg.wasm`,
    jsUrl: `${BASE}wasm/text/ogun_wasm_text.js`,
  },
  {
    domain: 'util',
    label: 'Calculators, Network & Barcodes',
    description: 'Scientific/programmer calc, units, dates/TZ, chmod, CIDR, WCAG, QR/Barcodes',
    wasmUrl: `${BASE}wasm/util/ogun_wasm_util_bg.wasm`,
    jsUrl: `${BASE}wasm/util/ogun_wasm_util.js`,
  },
  {
    domain: 'doc',
    label: 'Documents, Spreadsheets & Citations',
    description: 'CSV/JSON/YAML/TOML/XML/XLSX, BibTeX/RIS/CSL-JSON, Markdown/HTML/DOCX/PDF',
    wasmUrl: `${BASE}wasm/doc/ogun_wasm_doc_bg.wasm`,
    jsUrl: `${BASE}wasm/doc/ogun_wasm_doc.js`,
  },
];

export const AI_MODEL_CATALOG: OnDemandModelSpec[] = [
  {
    id: 'tess-eng',
    name: 'Tesseract OCR — English (fast)',
    category: 'ocr',
    description: 'Compact LSTM English recognition model for local screenshot & scan OCR.',
    approxBytes: 2_950_000,
    url: `${BASE}tesseract/lang/eng.traineddata.gz`,
  },
  {
    id: 'tess-spa',
    name: 'Tesseract OCR — Spanish',
    category: 'ocr',
    description: 'Local Spanish OCR language pack.',
    approxBytes: 2_300_000,
    url: `${BASE}tesseract/lang/spa.traineddata.gz`,
  },
  {
    id: 'tess-fra',
    name: 'Tesseract OCR — French',
    category: 'ocr',
    description: 'Local French OCR language pack.',
    approxBytes: 1_500_000,
    url: `${BASE}tesseract/lang/fra.traineddata.gz`,
  },
  {
    id: 'tess-deu',
    name: 'Tesseract OCR — German',
    category: 'ocr',
    description: 'Local German OCR language pack.',
    approxBytes: 1_900_000,
    url: `${BASE}tesseract/lang/deu.traineddata.gz`,
  },
  {
    id: 'tess-por',
    name: 'Tesseract OCR — Portuguese',
    category: 'ocr',
    description: 'Local Portuguese OCR language pack.',
    approxBytes: 1_800_000,
    url: `${BASE}tesseract/lang/por.traineddata.gz`,
  },
  {
    id: 'ffmpeg-core',
    name: 'FFmpeg WASM Core (Single-Threaded)',
    category: 'media',
    description: 'Client-side video/audio transcoding WASM core (zero COOP/COEP headers needed).',
    approxBytes: 32_100_000,
    url: `${BASE}ffmpeg/ffmpeg-core.wasm`,
  },
  {
    id: 'ai-bg-isnet-q8',
    name: 'AI Background Removal — ISNet Quantized',
    category: 'ai-bg',
    description: 'On-device ONNX neural segmentation model for removing any photo background locally.',
    approxBytes: 56_200_000,
    url: `${BASE}ai-bg/resources.json`,
  },
];

function notifyPreloadUpdated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(PRELOAD_UPDATED_EVENT));
  }
}

export function buildTesseractWorkerOptions(
  baseUrl: string = BASE,
  baseUri: string = typeof document !== 'undefined' ? document.baseURI : 'http://localhost/',
) {
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  const tesseractBase = new URL(`${normalizedBase}tesseract/`, baseUri).href;
  return {
    workerPath: `${tesseractBase}worker.min.js`,
    corePath: tesseractBase,
    langPath: `${tesseractBase}lang`,
    workerBlobURL: false as const,
  };
}

export function buildAiBgRemovalOptions(
  baseUrl: string = BASE,
  baseUri: string = typeof document !== 'undefined' ? document.baseURI : 'http://localhost/',
) {
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  const publicPath = new URL(`${normalizedBase}ai-bg/`, baseUri).href;
  return {
    publicPath,
    model: 'isnet_quint8' as const,
    device: 'cpu' as const,
  };
}

export function isModelBundled(_spec: OnDemandModelSpec): boolean {
  return HAS_BUNDLED_OFFLINE_ASSETS;
}

export async function isToolPluginCached(plugin: ToolPluginSpec): Promise<boolean> {
  if (typeof caches === 'undefined') return false;
  const cache = await caches.open(TOOL_PLUGIN_CACHE);
  const match = await cache.match(plugin.wasmUrl);
  return Boolean(match);
}

/**
 * Removes cached WASM plugin/glue buckets from older releases so browsers never keep serving
 * stale unhashed binaries after an app update.
 */
export async function pruneStaleWasmCaches(): Promise<number> {
  if (
    typeof caches === 'undefined' ||
    typeof caches.keys !== 'function' ||
    typeof caches.delete !== 'function'
  ) {
    return 0;
  }
  const keys = await caches.keys();
  const stale = keys.filter(
    (name) =>
      (name.startsWith(TOOL_PLUGIN_CACHE_PREFIX) && name !== TOOL_PLUGIN_CACHE) ||
      (name.startsWith(TOOL_PLUGIN_GLUE_CACHE_PREFIX) && name !== TOOL_PLUGIN_GLUE_CACHE),
  );
  await Promise.all(stale.map((name) => caches.delete(name)));
  return stale.length;
}

export async function downloadToolPlugin(
  plugin: ToolPluginSpec,
  signal?: AbortSignal,
): Promise<boolean> {
  const [wasmRes, jsRes] = await Promise.all([
    fetch(plugin.wasmUrl, { signal }),
    fetch(plugin.jsUrl, { signal }),
  ]);
  if (!wasmRes.ok || !jsRes.ok) {
    return false;
  }
  if (typeof caches !== 'undefined') {
    const [wasmCache, glueCache] = await Promise.all([
      caches.open(TOOL_PLUGIN_CACHE),
      caches.open(TOOL_PLUGIN_GLUE_CACHE),
    ]);
    await Promise.all([
      wasmCache.put(plugin.wasmUrl, wasmRes.clone()),
      glueCache.put(plugin.jsUrl, jsRes.clone()),
    ]);
  }
  notifyPreloadUpdated();
  return true;
}

export async function isModelCached(spec: OnDemandModelSpec): Promise<boolean> {
  if (isModelBundled(spec)) return true;
  if (typeof caches === 'undefined') return false;
  const cache = await caches.open(MODEL_CACHE_NAME);
  const match = await cache.match(spec.url);
  return Boolean(match);
}

export async function listCachedModelIds(): Promise<Record<string, boolean>> {
  const result: Record<string, boolean> = {};
  for (const m of AI_MODEL_CATALOG) {
    result[m.id] = await isModelCached(m);
  }
  return result;
}

interface AiBgManifestEntry {
  chunks: Array<{ name: string; offsets: [number, number] }>;
  size: number;
  mime?: string;
}

function resolveSameOriginChunkUrl(chunkName: string, baseHref: string): string {
  if (
    typeof chunkName !== 'string' ||
    chunkName.trim().length === 0 ||
    chunkName.includes('\\') ||
    chunkName.startsWith('//') ||
    /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(chunkName) ||
    chunkName.split('/').some((seg) => seg === '..')
  ) {
    throw new Error(`Invalid or unsafe model chunk name: "${String(chunkName)}"`);
  }
  const baseUrl = new URL(baseHref);
  const baseDir = baseUrl.pathname.slice(0, baseUrl.pathname.lastIndexOf('/') + 1);
  const resolved = new URL(chunkName, baseUrl);
  if (resolved.origin !== baseUrl.origin || !resolved.pathname.startsWith(baseDir)) {
    throw new Error(`Model chunk escapes allowed directory: "${chunkName}"`);
  }
  return resolved.href;
}

export async function downloadModel(
  spec: OnDemandModelSpec,
  onProgress?: (loaded: number, total: number) => void,
  signal?: AbortSignal,
): Promise<void> {
  if (spec.id === 'ai-bg-isnet-q8') {
    const manifestRes = await fetch(spec.url, { signal });
    if (!manifestRes.ok) {
      throw new Error(`Failed to fetch ${spec.name} manifest (HTTP ${manifestRes.status})`);
    }
    const manifestText = await manifestRes.text();
    const manifest = JSON.parse(manifestText) as Record<string, AiBgManifestEntry>;
    const chunks = Object.values(manifest).flatMap((entry) => entry.chunks ?? []);
    const total =
      Object.values(manifest).reduce((sum, entry) => sum + (entry.size ?? 0), 0) ||
      spec.approxBytes;
    const baseHref = new URL(
      spec.url,
      typeof document !== 'undefined' ? document.baseURI : 'http://localhost/',
    ).href;
    const cache = typeof caches !== 'undefined' ? await caches.open(MODEL_CACHE_NAME) : null;

    let loaded = 0;
    for (const chunk of chunks) {
      if (signal?.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }
      const chunkUrl = resolveSameOriginChunkUrl(chunk.name, baseHref);
      const chunkRes = await fetch(chunkUrl, { signal });
      if (!chunkRes.ok) {
        throw new Error(`Failed to fetch ${spec.name} chunk (HTTP ${chunkRes.status})`);
      }
      const buf = await chunkRes.arrayBuffer();
      const expectedBytes =
        Array.isArray(chunk.offsets) && chunk.offsets.length === 2
          ? chunk.offsets[1] - chunk.offsets[0]
          : null;
      if (expectedBytes !== null && buf.byteLength !== expectedBytes) {
        throw new Error(
          `Failed to fetch ${spec.name} chunk ${chunk.name} with size ${expectedBytes} but got ${buf.byteLength}`,
        );
      }
      loaded += buf.byteLength;
      if (cache) {
        await cache.put(
          chunkUrl,
          new Response(buf, {
            headers: {
              'content-type': chunkRes.headers.get('content-type') || 'application/octet-stream',
              'content-length': String(buf.byteLength),
            },
          }),
        );
      }
      onProgress?.(loaded, total);
    }

    if (cache) {
      await cache.put(
        spec.url,
        new Response(manifestText, {
          headers: {
            'content-type': 'application/json; charset=utf-8',
            'content-length': String(manifestText.length),
          },
        }),
      );
    }
    notifyPreloadUpdated();
    return;
  }

  const res = await fetch(spec.url, { signal });
  if (!res.ok) {
    throw new Error(`Failed to fetch ${spec.name} (HTTP ${res.status})`);
  }
  const total = Number(res.headers.get('content-length') || spec.approxBytes);
  const reader = res.body?.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;

  if (reader) {
    while (true) {
      if (signal?.aborted) {
        await reader.cancel().catch(() => {});
        throw new DOMException('Aborted', 'AbortError');
      }
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        loaded += value.byteLength;
        onProgress?.(loaded, total);
      }
    }
  } else {
    const buf = new Uint8Array(await res.arrayBuffer());
    chunks.push(buf);
    loaded = buf.byteLength;
    onProgress?.(loaded, total || loaded);
  }

  const combined = new Uint8Array(loaded);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }

  if (typeof caches !== 'undefined') {
    const cache = await caches.open(MODEL_CACHE_NAME);
    const cachedRes = new Response(combined.buffer, {
      headers: {
        'content-type': res.headers.get('content-type') || 'application/octet-stream',
        'content-length': String(combined.byteLength),
      },
    });
    await cache.put(spec.url, cachedRes);
  }
  notifyPreloadUpdated();
}

export async function deleteCachedModel(spec: OnDemandModelSpec): Promise<void> {
  if (typeof caches === 'undefined') return;
  const cache = await caches.open(MODEL_CACHE_NAME);
  if (spec.id === 'ai-bg-isnet-q8') {
    try {
      const manifestRes = await cache.match(spec.url);
      if (manifestRes && manifestRes.ok) {
        const manifest = (await manifestRes.json()) as Record<string, AiBgManifestEntry>;
        const baseHref = new URL(
          spec.url,
          typeof document !== 'undefined' ? document.baseURI : 'http://localhost/',
        ).href;
        const deletions = Object.values(manifest)
          .flatMap((entry) => entry.chunks ?? [])
          .map((chunk) => cache.delete(resolveSameOriginChunkUrl(chunk.name, baseHref)));
        await Promise.all(deletions);
      }
    } catch {
      // Proceed to delete manifest key
    }
  }
  await cache.delete(spec.url);
  notifyPreloadUpdated();
}

export async function clearAllCachedModels(): Promise<void> {
  if (typeof caches === 'undefined') return;
  await caches.delete(MODEL_CACHE_NAME);
  notifyPreloadUpdated();
}

export function formatModelSize(spec: OnDemandModelSpec): string {
  return `~${formatBytes(spec.approxBytes)}`;
}

let activePreloadPromise: Promise<void> | null = null;

/**
 * Quietly preloads uncached Tool Plugins and On-Demand AI/Media models sequentially
 * in the background so web users get near-instant offline readiness without blocking UI.
 */
export async function preloadAllInBackground(options?: {
  signal?: AbortSignal;
  includeModels?: boolean;
  onItemComplete?: (id: string) => void;
}): Promise<void> {
  if (typeof caches === 'undefined' || typeof fetch === 'undefined') return;
  if (options?.signal?.aborted) return;

  const run = async () => {
    const includeModels = options?.includeModels ?? true;

    // 1. Preload lightweight Tool Plugins first
    for (const plugin of TOOL_PLUGINS) {
      if (options?.signal?.aborted) return;
      try {
        const cached = await isToolPluginCached(plugin);
        if (!cached) {
          const ok = await downloadToolPlugin(plugin, options?.signal);
          if (ok) options?.onItemComplete?.(`plugin:${plugin.domain}`);
        }
      } catch {
        // Ignore transient offline/network/abort errors in background preloader
      }
    }

    if (!includeModels) return;

    // 2. Preload unbundled On-Demand AI & Media Models
    for (const model of AI_MODEL_CATALOG) {
      if (options?.signal?.aborted) return;
      if (isModelBundled(model)) continue;
      try {
        const cached = await isModelCached(model);
        if (!cached) {
          await downloadModel(model, undefined, options?.signal);
          options?.onItemComplete?.(`model:${model.id}`);
        }
      } catch {
        // Ignore transient offline/network/abort errors in background preloader
      }
    }
  };

  if (!activePreloadPromise) {
    activePreloadPromise = run().finally(() => {
      activePreloadPromise = null;
    });
  }
  return activePreloadPromise;
}
