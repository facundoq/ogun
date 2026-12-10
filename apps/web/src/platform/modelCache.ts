import { formatBytes } from './index';

export interface OnDemandModelSpec {
  id: string;
  name: string;
  category: 'ocr' | 'ai-bg' | 'media';
  description: string;
  approxBytes: number;
  url: string;
}

export const HAS_BUNDLED_OFFLINE_ASSETS =
  typeof __OGUN_BUNDLED_OFFLINE_ASSETS__ !== 'undefined' && __OGUN_BUNDLED_OFFLINE_ASSETS__;

export const AI_MODEL_CATALOG: OnDemandModelSpec[] = [
  {
    id: 'tess-eng',
    name: 'Tesseract OCR — English (fast)',
    category: 'ocr',
    description: 'Compact LSTM English recognition model for local screenshot & scan OCR.',
    approxBytes: 2_950_000,
    url: 'https://cdn.jsdelivr.net/npm/@tesseract.js-data/eng@1.0.0/4.0.0_best_int/eng.traineddata.gz',
  },
  {
    id: 'tess-spa',
    name: 'Tesseract OCR — Spanish',
    category: 'ocr',
    description: 'Local Spanish OCR language pack.',
    approxBytes: 2_300_000,
    url: 'https://cdn.jsdelivr.net/npm/@tesseract.js-data/spa@1.0.0/4.0.0_best_int/spa.traineddata.gz',
  },
  {
    id: 'tess-fra',
    name: 'Tesseract OCR — French',
    category: 'ocr',
    description: 'Local French OCR language pack.',
    approxBytes: 1_500_000,
    url: 'https://cdn.jsdelivr.net/npm/@tesseract.js-data/fra@1.0.0/4.0.0_best_int/fra.traineddata.gz',
  },
  {
    id: 'tess-deu',
    name: 'Tesseract OCR — German',
    category: 'ocr',
    description: 'Local German OCR language pack.',
    approxBytes: 1_900_000,
    url: 'https://cdn.jsdelivr.net/npm/@tesseract.js-data/deu@1.0.0/4.0.0_best_int/deu.traineddata.gz',
  },
  {
    id: 'tess-por',
    name: 'Tesseract OCR — Portuguese',
    category: 'ocr',
    description: 'Local Portuguese OCR language pack.',
    approxBytes: 1_800_000,
    url: 'https://cdn.jsdelivr.net/npm/@tesseract.js-data/por@1.0.0/4.0.0_best_int/por.traineddata.gz',
  },
  {
    id: 'ffmpeg-core',
    name: 'FFmpeg WASM Core (Single-Threaded)',
    category: 'media',
    description: 'Client-side video/audio transcoding WASM core (zero COOP/COEP headers needed).',
    approxBytes: 32_100_000,
    url: 'https://unpkg.com/@ffmpeg/core@0.12.6/dist/esm/ffmpeg-core.wasm',
  },
  {
    id: 'ai-bg-isnet-q8',
    name: 'AI Background Removal — ISNet Quantized',
    category: 'ai-bg',
    description: 'On-device ONNX neural segmentation model for removing any photo background locally.',
    approxBytes: 42_000_000,
    url: 'https://staticimgly.com/@imgly/background-removal-data/1.7.0/dist/resources.json',
  },
];

const MODEL_CACHE_NAME = 'ogun-ai-models';

export function isModelBundled(spec: OnDemandModelSpec): boolean {
  return HAS_BUNDLED_OFFLINE_ASSETS && (spec.category === 'ocr' || spec.category === 'media');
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

export async function downloadModel(
  spec: OnDemandModelSpec,
  onProgress?: (loaded: number, total: number) => void,
): Promise<void> {
  const res = await fetch(spec.url);
  if (!res.ok) {
    throw new Error(`Failed to fetch ${spec.name} (HTTP ${res.status})`);
  }
  const total = Number(res.headers.get('content-length') || spec.approxBytes);
  const reader = res.body?.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;

  if (reader) {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        loaded += value.byteLength;
        onProgress?.(loaded, total);
      }
    }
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
}

export async function deleteCachedModel(spec: OnDemandModelSpec): Promise<void> {
  if (typeof caches === 'undefined') return;
  const cache = await caches.open(MODEL_CACHE_NAME);
  await cache.delete(spec.url);
}

export async function clearAllCachedModels(): Promise<void> {
  if (typeof caches === 'undefined') return;
  await caches.delete(MODEL_CACHE_NAME);
}

export function formatModelSize(spec: OnDemandModelSpec): string {
  return `~${formatBytes(spec.approxBytes)}`;
}
