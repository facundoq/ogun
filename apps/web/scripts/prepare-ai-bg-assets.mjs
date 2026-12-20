import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const IMGLY_DATA_VERSION = '1.7.0';
const UPSTREAM_BASE = `https://staticimgly.com/@imgly/background-removal-data/${IMGLY_DATA_VERSION}/dist/`;
const INCLUDED_KEYS = [
  '/models/isnet_quint8',
  '/onnxruntime-web/ort-wasm-simd-threaded.mjs',
  '/onnxruntime-web/ort-wasm-simd-threaded.wasm',
];
const CONCURRENCY = 4;
const MAX_ATTEMPTS = 3;

const scriptDir = dirname(fileURLToPath(import.meta.url));
const webRoot = dirname(scriptDir);
const cacheDir = join(webRoot, '.cache', `ai-bg-${IMGLY_DATA_VERSION}`);
const manifestPath = join(cacheDir, 'resources.json');

function sha256Hex(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

function expectedChunkSize(chunk) {
  return chunk.offsets[1] - chunk.offsets[0];
}

function verifyFile(filePath, chunk) {
  if (!existsSync(filePath)) return false;
  try {
    if (statSync(filePath).size !== expectedChunkSize(chunk)) return false;
    const buf = readFileSync(filePath);
    return sha256Hex(buf) === chunk.hash;
  } catch {
    return false;
  }
}

function writeAtomic(destPath, data) {
  const tmpPath = `${destPath}.${process.pid}.tmp`;
  writeFileSync(tmpPath, data);
  renameSync(tmpPath, destPath);
}

function copyLicenseFiles() {
  const pkgDir = existsSync(join(webRoot, 'node_modules', '@imgly', 'background-removal', 'LICENSE.md'))
    ? join(webRoot, 'node_modules', '@imgly', 'background-removal')
    : dirname(dirname(createRequire(import.meta.url).resolve('@imgly/background-removal')));
  for (const name of ['LICENSE.md', 'ThirdPartyLicenses.json']) {
    const src = join(pkgDir, name);
    const dest = join(cacheDir, name);
    if (existsSync(src) && !existsSync(dest)) {
      copyFileSync(src, dest);
    }
  }
}

function isCacheComplete() {
  if (!existsSync(manifestPath)) return false;
  try {
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    for (const key of INCLUDED_KEYS) {
      const entry = manifest[key];
      if (!entry || !Array.isArray(entry.chunks)) return false;
      for (const chunk of entry.chunks) {
        if (!verifyFile(join(cacheDir, chunk.name), chunk)) return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

async function fetchWithRetry(url, attempts = MAX_ATTEMPTS) {
  let lastErr;
  for (let i = 1; i <= attempts; i++) {
    try {
      const res = await fetch(url);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} fetching ${url}`);
      }
      return Buffer.from(await res.arrayBuffer());
    } catch (err) {
      lastErr = err;
      if (i < attempts) {
        await new Promise((r) => setTimeout(r, 500 * i));
      }
    }
  }
  throw lastErr;
}

async function downloadChunk(chunk) {
  const destPath = join(cacheDir, chunk.name);
  if (verifyFile(destPath, chunk)) {
    return;
  }
  const url = new URL(chunk.name, UPSTREAM_BASE).toString();
  const expectedSize = expectedChunkSize(chunk);
  let lastErr;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const buf = await fetchWithRetry(url, 1);
      if (buf.byteLength !== expectedSize) {
        throw new Error(
          `Size mismatch for ${chunk.name}: got ${buf.byteLength}, expected ${expectedSize}`,
        );
      }
      const actualHash = sha256Hex(buf);
      if (actualHash !== chunk.hash) {
        throw new Error(
          `SHA-256 mismatch for ${chunk.name}: got ${actualHash}, expected ${chunk.hash}`,
        );
      }
      writeAtomic(destPath, buf);
      return;
    } catch (err) {
      lastErr = err;
      if (attempt < MAX_ATTEMPTS) {
        await new Promise((r) => setTimeout(r, 600 * attempt));
      }
    }
  }
  throw lastErr;
}

async function runPool(items, concurrency, fn) {
  let idx = 0;
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (idx < items.length) {
      const current = items[idx++];
      await fn(current);
    }
  });
  await Promise.all(workers);
}

async function main() {
  mkdirSync(cacheDir, { recursive: true });
  copyLicenseFiles();

  if (isCacheComplete()) {
    console.log(`[prepare-ai-bg] Using verified cached assets in ${cacheDir}`);
    return;
  }

  console.log(`[prepare-ai-bg] Fetching resources.json for @imgly/background-removal-data@${IMGLY_DATA_VERSION}...`);
  const manifestBuf = await fetchWithRetry(`${UPSTREAM_BASE}resources.json`);
  const fullManifest = JSON.parse(manifestBuf.toString('utf8'));

  const pruned = {};
  const chunks = [];
  let totalBytes = 0;
  for (const key of INCLUDED_KEYS) {
    const entry = fullManifest[key];
    if (!entry) {
      throw new Error(`Missing expected resource key in upstream manifest: ${key}`);
    }
    pruned[key] = entry;
    totalBytes += entry.size;
    for (const chunk of entry.chunks) {
      chunks.push(chunk);
    }
  }

  console.log(
    `[prepare-ai-bg] Downloading & verifying ${chunks.length} chunks (${(totalBytes / 1e6).toFixed(1)} MB)...`,
  );
  await runPool(chunks, CONCURRENCY, downloadChunk);

  writeAtomic(manifestPath, `${JSON.stringify(pruned, null, 2)}\n`);
  copyLicenseFiles();
  console.log(`[prepare-ai-bg] Staged verified AI background removal assets in ${cacheDir}`);
}

main().catch((err) => {
  console.error('[prepare-ai-bg] Failed:', err);
  process.exit(1);
});
