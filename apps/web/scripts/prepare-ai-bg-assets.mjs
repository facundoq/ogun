import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const IMGLY_DATA_VERSION = '1.7.0';
export const UPSTREAM_BASE = `https://staticimgly.com/@imgly/background-removal-data/${IMGLY_DATA_VERSION}/dist/`;
export const INCLUDED_KEYS = [
  '/models/isnet_quint8',
  '/onnxruntime-web/ort-wasm-simd-threaded.mjs',
  '/onnxruntime-web/ort-wasm-simd-threaded.wasm',
];
export const STATIC_ALLOWED_FILES = new Set([
  'resources.json',
  'LICENSE.md',
  'ThirdPartyLicenses.json',
]);
const CONCURRENCY = 4;
const MAX_ATTEMPTS = 3;

const scriptDir = dirname(fileURLToPath(import.meta.url));
const webRoot = dirname(scriptDir);
export const defaultCacheDir = join(webRoot, '.cache', `ai-bg-${IMGLY_DATA_VERSION}`);

function sha256Hex(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

function expectedChunkSize(chunk) {
  return chunk.offsets[1] - chunk.offsets[0];
}

export function hasCapacitorSafeExtension(name) {
  const lastSeg = String(name).split('/').pop() ?? '';
  return lastSeg.includes('.') && !lastSeg.startsWith('.') && !lastSeg.endsWith('.');
}

export function toStagedChunkName(name) {
  return hasCapacitorSafeExtension(name) ? name : `${name}.bin`;
}

export function rewriteManifestForCapacitor(fullManifest, includedKeys = INCLUDED_KEYS) {
  const manifest = {};
  const chunks = [];
  let totalBytes = 0;

  for (const key of includedKeys) {
    const entry = fullManifest[key];
    if (!entry || !Array.isArray(entry.chunks) || entry.chunks.length === 0) {
      throw new Error(`Missing expected resource key in upstream manifest: ${key}`);
    }
    const rewrittenChunks = entry.chunks.map((chunk) => {
      const upstreamName = chunk.name;
      const stagedName = toStagedChunkName(upstreamName);
      chunks.push({ upstreamName, stagedName, chunk });
      return { ...chunk, name: stagedName };
    });
    manifest[key] = { ...entry, chunks: rewrittenChunks };
    totalBytes += entry.size;
  }

  return { manifest, chunks, totalBytes };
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

function collectExpectedNames(manifest) {
  const expected = new Set(STATIC_ALLOWED_FILES);
  for (const key of INCLUDED_KEYS) {
    const entry = manifest[key];
    if (!entry || !Array.isArray(entry.chunks)) continue;
    for (const chunk of entry.chunks) {
      expected.add(chunk.name);
    }
  }
  return expected;
}

export function pruneUnexpectedFiles(targetCacheDir, expectedNames) {
  if (!existsSync(targetCacheDir)) return;
  for (const dirent of readdirSync(targetCacheDir, { withFileTypes: true })) {
    if (dirent.isFile() && !expectedNames.has(dirent.name)) {
      unlinkSync(join(targetCacheDir, dirent.name));
    }
  }
}

function copyLicenseFiles(targetCacheDir) {
  const pkgDir = existsSync(
    join(webRoot, 'node_modules', '@imgly', 'background-removal', 'LICENSE.md'),
  )
    ? join(webRoot, 'node_modules', '@imgly', 'background-removal')
    : dirname(dirname(createRequire(import.meta.url).resolve('@imgly/background-removal')));
  for (const name of ['LICENSE.md', 'ThirdPartyLicenses.json']) {
    const src = join(pkgDir, name);
    const dest = join(targetCacheDir, name);
    if (existsSync(src) && !existsSync(dest)) {
      copyFileSync(src, dest);
    }
  }
}

export function isCacheComplete(targetCacheDir = defaultCacheDir) {
  const manifestPath = join(targetCacheDir, 'resources.json');
  if (!existsSync(manifestPath)) return false;
  try {
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    for (const key of INCLUDED_KEYS) {
      const entry = manifest[key];
      if (!entry || !Array.isArray(entry.chunks) || entry.chunks.length === 0) return false;
      for (const chunk of entry.chunks) {
        if (!hasCapacitorSafeExtension(chunk.name)) return false;
        if (!verifyFile(join(targetCacheDir, chunk.name), chunk)) return false;
      }
    }
    const expectedNames = collectExpectedNames(manifest);
    for (const dirent of readdirSync(targetCacheDir, { withFileTypes: true })) {
      if (!dirent.isFile()) continue;
      if (!expectedNames.has(dirent.name) || !hasCapacitorSafeExtension(dirent.name)) {
        return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

export function migrateLegacyCache(targetCacheDir = defaultCacheDir) {
  const manifestPath = join(targetCacheDir, 'resources.json');
  if (!existsSync(manifestPath)) return false;
  try {
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    const pendingRenames = [];
    for (const key of INCLUDED_KEYS) {
      const entry = manifest[key];
      if (!entry || !Array.isArray(entry.chunks) || entry.chunks.length === 0) return false;
      for (const chunk of entry.chunks) {
        const existingName = chunk.name;
        const stagedName = toStagedChunkName(existingName);
        const stagedPath = join(targetCacheDir, stagedName);
        if (verifyFile(stagedPath, chunk)) {
          continue;
        }
        const existingPath = join(targetCacheDir, existingName);
        if (stagedName !== existingName && verifyFile(existingPath, chunk)) {
          pendingRenames.push({ from: existingPath, to: stagedPath });
          continue;
        }
        return false;
      }
    }

    for (const { from, to } of pendingRenames) {
      renameSync(from, to);
    }

    const { manifest: rewritten } = rewriteManifestForCapacitor(manifest, INCLUDED_KEYS);
    writeAtomic(manifestPath, `${JSON.stringify(rewritten, null, 2)}\n`);
    pruneUnexpectedFiles(targetCacheDir, collectExpectedNames(rewritten));
    return true;
  } catch {
    return false;
  }
}

async function fetchWithRetry(fetchImpl, url, attempts = MAX_ATTEMPTS) {
  let lastErr;
  for (let i = 1; i <= attempts; i++) {
    try {
      const res = await fetchImpl(url);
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

async function downloadChunk(item, { targetCacheDir, upstreamBase, fetchImpl }) {
  const { upstreamName, stagedName, chunk } = item;
  const destPath = join(targetCacheDir, stagedName);
  if (verifyFile(destPath, chunk)) {
    return;
  }
  const legacyPath = join(targetCacheDir, upstreamName);
  if (stagedName !== upstreamName && verifyFile(legacyPath, chunk)) {
    renameSync(legacyPath, destPath);
    return;
  }
  const url = new URL(upstreamName, upstreamBase).toString();
  const expectedSize = expectedChunkSize(chunk);
  let lastErr;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const buf = await fetchWithRetry(fetchImpl, url, 1);
      if (buf.byteLength !== expectedSize) {
        throw new Error(
          `Size mismatch for ${upstreamName}: got ${buf.byteLength}, expected ${expectedSize}`,
        );
      }
      const actualHash = sha256Hex(buf);
      if (actualHash !== chunk.hash) {
        throw new Error(
          `SHA-256 mismatch for ${upstreamName}: got ${actualHash}, expected ${chunk.hash}`,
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

export async function prepareAiBgAssets({
  cacheDir: targetCacheDir = defaultCacheDir,
  upstreamBase = UPSTREAM_BASE,
  fetchImpl = fetch,
  copyLicenses = true,
  logger = console,
} = {}) {
  mkdirSync(targetCacheDir, { recursive: true });
  if (copyLicenses) {
    copyLicenseFiles(targetCacheDir);
  }

  if (isCacheComplete(targetCacheDir)) {
    logger.log(`[prepare-ai-bg] Using verified cached assets in ${targetCacheDir}`);
    return { status: 'cached', cacheDir: targetCacheDir };
  }

  if (migrateLegacyCache(targetCacheDir)) {
    if (copyLicenses) {
      copyLicenseFiles(targetCacheDir);
    }
    logger.log(
      `[prepare-ai-bg] Migrated existing cached assets to Capacitor-safe .bin filenames in ${targetCacheDir}`,
    );
    return { status: 'migrated', cacheDir: targetCacheDir };
  }

  logger.log(
    `[prepare-ai-bg] Fetching resources.json for @imgly/background-removal-data@${IMGLY_DATA_VERSION}...`,
  );
  const manifestBuf = await fetchWithRetry(fetchImpl, `${upstreamBase}resources.json`);
  const fullManifest = JSON.parse(manifestBuf.toString('utf8'));
  const { manifest: pruned, chunks, totalBytes } = rewriteManifestForCapacitor(
    fullManifest,
    INCLUDED_KEYS,
  );

  logger.log(
    `[prepare-ai-bg] Downloading & verifying ${chunks.length} chunks (${(totalBytes / 1e6).toFixed(1)} MB)...`,
  );
  await runPool(chunks, CONCURRENCY, (item) =>
    downloadChunk(item, { targetCacheDir, upstreamBase, fetchImpl }),
  );

  const manifestPath = join(targetCacheDir, 'resources.json');
  writeAtomic(manifestPath, `${JSON.stringify(pruned, null, 2)}\n`);
  pruneUnexpectedFiles(targetCacheDir, collectExpectedNames(pruned));
  if (copyLicenses) {
    copyLicenseFiles(targetCacheDir);
  }
  logger.log(`[prepare-ai-bg] Staged verified AI background removal assets in ${targetCacheDir}`);
  return { status: 'downloaded', cacheDir: targetCacheDir };
}

const isDirectRun =
  Boolean(process.argv[1]) && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  prepareAiBgAssets().catch((err) => {
    console.error('[prepare-ai-bg] Failed:', err);
    process.exit(1);
  });
}
