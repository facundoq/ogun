import type { LoadedFile } from '../components/ui/FileDropzone';

export type RecentFileStorageMode = 'handle' | 'blob';
export type RecentPreviewKind = 'image' | 'pdf' | 'video' | 'audio' | 'doc' | 'archive' | 'file';

export interface RecentFileArtifactMeta {
  id: string;
  name: string;
  size: number;
  mimeType: string;
  storageMode: RecentFileStorageMode;
  storedBytes: number;
  previewDataUrl?: string;
  previewKind: RecentPreviewKind;
}

export interface RecentFileEntry {
  id: string;
  toolId: string;
  toolName: string;
  toolPath: string;
  kind: 'input' | 'pair';
  input: RecentFileArtifactMeta;
  output?: RecentFileArtifactMeta;
  createdAt: number;
  updatedAt: number;
}

export interface RecentFilesStats {
  entryCount: number;
  linkedCount: number;
  savedCount: number;
  storedBytes: number;
}

export const RECENT_FILES_UPDATED_EVENT = 'ogun:recent-files-updated';
export const RECENT_FILES_MAX_MB_STORAGE_KEY = 'ogun-recent-files-max-mb';
export const DEFAULT_RECENT_FILES_MAX_MB = 100;
export const MAX_RECENT_ENTRIES = 50;

const DB_NAME = 'ogun-recent-files-v1';
const DB_VERSION = 1;
const STORE_ENTRIES = 'entries';
const STORE_BLOBS = 'blobs';
const STORE_HANDLES = 'handles';
const PREVIEW_MAX_DIM = 160;
const OUTPUT_DEBOUNCE_MS = 800;

interface BlobRecord {
  id: string;
  blob: Blob;
  size: number;
}

interface HandleRecord {
  id: string;
  handle: FileSystemFileHandle;
}

interface PermissionAwareHandle extends FileSystemFileHandle {
  queryPermission?: (descriptor?: { mode?: 'read' | 'readwrite' }) => Promise<PermissionState>;
  requestPermission?: (descriptor?: { mode?: 'read' | 'readwrite' }) => Promise<PermissionState>;
}

// Keep ephemeral handle associations without polluting LoadedFile serialization
const fileHandleRegistry = new WeakMap<Uint8Array, FileSystemFileHandle>();
// Track the latest entry created by each tool so ActionBar can pair outputs automatically
const activeToolEntryMap = new Map<string, { entryId: string; inputName: string; at: number }>();
// Debounce rapid re-renders (e.g. slider drags) when recording tool outputs
const pendingOutputTimers = new Map<string, ReturnType<typeof setTimeout>>();

let dbPromise: Promise<IDBDatabase | null> | null = null;

function isIndexedDbAvailable(): boolean {
  return typeof indexedDB !== 'undefined' && typeof indexedDB.open === 'function';
}

function openDb(): Promise<IDBDatabase | null> {
  if (!isIndexedDbAvailable()) return Promise.resolve(null);
  if (dbPromise) return dbPromise;
  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_ENTRIES)) {
          db.createObjectStore(STORE_ENTRIES, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_BLOBS)) {
          db.createObjectStore(STORE_BLOBS, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_HANDLES)) {
          db.createObjectStore(STORE_HANDLES, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

/**
 * Allows unit tests to swap or reset the cached DB promise cleanly.
 */
export function resetRecentFilesRuntimeState(): void {
  dbPromise = null;
  activeToolEntryMap.clear();
  for (const t of pendingOutputTimers.values()) clearTimeout(t);
  pendingOutputTimers.clear();
}

function notifyUpdated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(RECENT_FILES_UPDATED_EVENT));
  }
}

function makeId(prefix = 'rf'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function getRecentFilesMaxMb(): number {
  try {
    const raw = localStorage.getItem(RECENT_FILES_MAX_MB_STORAGE_KEY);
    if (raw === null) return DEFAULT_RECENT_FILES_MAX_MB;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed < 0) return DEFAULT_RECENT_FILES_MAX_MB;
    return Math.min(4096, Math.round(parsed));
  } catch {
    return DEFAULT_RECENT_FILES_MAX_MB;
  }
}

export function setRecentFilesMaxMb(mb: number): number {
  const clamped = Number.isFinite(mb) ? Math.max(0, Math.min(4096, Math.round(mb))) : DEFAULT_RECENT_FILES_MAX_MB;
  try {
    localStorage.setItem(RECENT_FILES_MAX_MB_STORAGE_KEY, String(clamped));
  } catch {
    // ignore storage errors
  }
  void pruneRecentFilesToBudget(clamped * 1024 * 1024);
  return clamped;
}

export function registerFileHandle(bytes: Uint8Array, handle: FileSystemFileHandle | null | undefined): void {
  if (handle) {
    fileHandleRegistry.set(bytes, handle);
  }
}

export function getRegisteredFileHandle(bytes: Uint8Array): FileSystemFileHandle | undefined {
  return fileHandleRegistry.get(bytes);
}

export function classifyPreviewKind(mimeType: string, filename: string): RecentPreviewKind {
  const mime = (mimeType || '').toLowerCase();
  const ext = (filename.split('.').pop() || '').toLowerCase();
  if (mime.startsWith('image/') || ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'ico', 'avif', 'jxl', 'heic', 'heif', 'svg'].includes(ext)) {
    return 'image';
  }
  if (mime === 'application/pdf' || ext === 'pdf') return 'pdf';
  if (mime.startsWith('video/') || ['mp4', 'webm', 'mov', 'mkv', 'avi', 'wmv'].includes(ext)) return 'video';
  if (mime.startsWith('audio/') || ['mp3', 'wav', 'ogg', 'flac', 'm4a'].includes(ext)) return 'audio';
  if (['zip', 'tar', 'gz', 'tgz', '7z'].includes(ext) || mime.includes('zip') || mime.includes('tar') || mime.includes('7z')) {
    return 'archive';
  }
  if (
    mime.startsWith('text/') ||
    ['docx', 'xlsx', 'xls', 'pptx', 'odt', 'ods', 'odp', 'rtf', 'epub', 'csv', 'tsv', 'json', 'yaml', 'yml', 'toml', 'xml', 'md', 'html'].includes(ext)
  ) {
    return 'doc';
  }
  return 'file';
}

const NON_NATIVE_PREVIEW_MIMES = new Set(['image/heic', 'image/heif', 'image/jxl']);

/**
 * Generates a compact thumbnail data URL (<= 160px) for image files so Recent Files
 * can display previews even for handle-linked files without reading full bytes again.
 */
export async function generateImagePreviewDataUrl(
  bytes: Uint8Array,
  mimeType: string,
): Promise<string | undefined> {
  if (typeof document === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return undefined;
  }
  const mime = (mimeType || '').toLowerCase();
  if (!mime.startsWith('image/') || NON_NATIVE_PREVIEW_MIMES.has(mime)) {
    return undefined;
  }
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const srcUrl = URL.createObjectURL(new Blob([copy.buffer], { type: mime }));
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Preview decode failed'));
      el.src = srcUrl;
    });
    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    if (srcW <= 0 || srcH <= 0) return undefined;
    const scale = Math.min(1, PREVIEW_MAX_DIM / Math.max(srcW, srcH));
    const w = Math.max(1, Math.round(srcW * scale));
    const h = Math.max(1, Math.round(srcH * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;
    ctx.drawImage(img, 0, 0, w, h);
    try {
      const webp = canvas.toDataURL('image/webp', 0.72);
      if (webp.startsWith('data:image/webp')) return webp;
    } catch {
      // fall back to jpeg
    }
    return canvas.toDataURL('image/jpeg', 0.72);
  } catch {
    return undefined;
  } finally {
    URL.revokeObjectURL(srcUrl);
  }
}

export interface EvictionPlan {
  kept: RecentFileEntry[];
  evicted: RecentFileEntry[];
  finalStoredBytes: number;
}

/**
 * Pure helper computing which oldest blob-backed entries must be evicted to satisfy
 * both `maxStoredBytes` (only counting `storageMode === 'blob'`) and `MAX_RECENT_ENTRIES`.
 * Handle-linked entries (`storedBytes === 0`) are never evicted solely for byte budget.
 */
export function computeEvictionPlan(
  entries: RecentFileEntry[],
  incomingBytes: number,
  maxStoredBytes: number,
  maxEntries = MAX_RECENT_ENTRIES,
): EvictionPlan {
  const sorted = [...entries].sort((a, b) => b.updatedAt - a.updatedAt);
  const evicted: RecentFileEntry[] = [];
  const kept = [...sorted];

  // Enforce entry count cap first (oldest entries evicted)
  while (kept.length >= maxEntries && kept.length > 0) {
    const removed = kept.pop()!;
    evicted.push(removed);
  }

  const entryStoredBytes = (e: RecentFileEntry) =>
    (e.input.storageMode === 'blob' ? e.input.storedBytes : 0) +
    (e.output && e.output.storageMode === 'blob' ? e.output.storedBytes : 0);

  let usedBytes = kept.reduce((sum, e) => sum + entryStoredBytes(e), 0);
  const safeMax = Math.max(0, maxStoredBytes);

  // Evict oldest blob-backed entries until incomingBytes fits within budget
  for (let i = kept.length - 1; i >= 0 && usedBytes + incomingBytes > safeMax; i--) {
    const candidateBytes = entryStoredBytes(kept[i]);
    if (candidateBytes <= 0) continue;
    const [removed] = kept.splice(i, 1);
    evicted.push(removed);
    usedBytes -= candidateBytes;
  }

  return { kept, evicted, finalStoredBytes: usedBytes };
}

function entryArtifactIds(entry: RecentFileEntry): { blobIds: string[]; handleIds: string[] } {
  const blobIds: string[] = [];
  const handleIds: string[] = [];
  for (const art of [entry.input, entry.output]) {
    if (!art) continue;
    if (art.storageMode === 'blob' && art.storedBytes > 0) blobIds.push(art.id);
    if (art.storageMode === 'handle') handleIds.push(art.id);
  }
  return { blobIds, handleIds };
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });
}

function reqResult<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'));
  });
}

export async function listRecentFiles(): Promise<RecentFileEntry[]> {
  const db = await openDb();
  if (!db) return [];
  try {
    const tx = db.transaction(STORE_ENTRIES, 'readonly');
    const items = (await reqResult(tx.objectStore(STORE_ENTRIES).getAll())) as RecentFileEntry[];
    return items.sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

export function computeRecentFilesStats(entries: RecentFileEntry[]): RecentFilesStats {
  let linkedCount = 0;
  let savedCount = 0;
  let storedBytes = 0;
  for (const entry of entries) {
    for (const art of [entry.input, entry.output]) {
      if (!art) continue;
      if (art.storageMode === 'handle') {
        linkedCount++;
      } else if (art.storedBytes > 0) {
        savedCount++;
        storedBytes += art.storedBytes;
      }
    }
  }
  return { entryCount: entries.length, linkedCount, savedCount, storedBytes };
}

export async function pruneRecentFilesToBudget(maxStoredBytes: number): Promise<void> {
  const db = await openDb();
  if (!db) return;
  try {
    const entries = await listRecentFiles();
    const { evicted } = computeEvictionPlan(entries, 0, maxStoredBytes, MAX_RECENT_ENTRIES + 1);
    if (evicted.length === 0) return;
    const tx = db.transaction([STORE_ENTRIES, STORE_BLOBS, STORE_HANDLES], 'readwrite');
    for (const e of evicted) {
      tx.objectStore(STORE_ENTRIES).delete(e.id);
      const { blobIds, handleIds } = entryArtifactIds(e);
      for (const bid of blobIds) tx.objectStore(STORE_BLOBS).delete(bid);
      for (const hid of handleIds) tx.objectStore(STORE_HANDLES).delete(hid);
    }
    await txDone(tx);
    notifyUpdated();
  } catch {
    // ignore storage errors
  }
}

export async function deleteRecentFile(entryId: string): Promise<void> {
  const db = await openDb();
  if (!db) return;
  try {
    const readTx = db.transaction(STORE_ENTRIES, 'readonly');
    const existing = (await reqResult(readTx.objectStore(STORE_ENTRIES).get(entryId))) as
      | RecentFileEntry
      | undefined;
    if (!existing) return;

    const tx = db.transaction([STORE_ENTRIES, STORE_BLOBS, STORE_HANDLES], 'readwrite');
    tx.objectStore(STORE_ENTRIES).delete(entryId);
    const { blobIds, handleIds } = entryArtifactIds(existing);
    for (const bid of blobIds) tx.objectStore(STORE_BLOBS).delete(bid);
    for (const hid of handleIds) tx.objectStore(STORE_HANDLES).delete(hid);
    await txDone(tx);
    notifyUpdated();
  } catch {
    // ignore
  }
}

export async function clearRecentFiles(): Promise<void> {
  const db = await openDb();
  activeToolEntryMap.clear();
  if (!db) return;
  try {
    const tx = db.transaction([STORE_ENTRIES, STORE_BLOBS, STORE_HANDLES], 'readwrite');
    tx.objectStore(STORE_ENTRIES).clear();
    tx.objectStore(STORE_BLOBS).clear();
    tx.objectStore(STORE_HANDLES).clear();
    await txDone(tx);
    notifyUpdated();
  } catch {
    // ignore
  }
}

/**
 * Records a user-supplied input file for a tool. Stores only a FileSystemFileHandle
 * link + preview thumbnail when available; otherwise stores the file Blob if within
 * the configurable maximum storage budget (`recentFilesMaxMb`).
 */
export async function recordRecentInput(opts: {
  toolId: string;
  toolName: string;
  toolPath: string;
  file: LoadedFile;
  handle?: FileSystemFileHandle | null;
}): Promise<RecentFileEntry | null> {
  const db = await openDb();
  if (!db) return null;

  const { toolId, toolName, toolPath, file } = opts;
  const handle = opts.handle ?? getRegisteredFileHandle(file.bytes) ?? null;
  const maxStoredBytes = getRecentFilesMaxMb() * 1024 * 1024;
  const canStoreBlob = !handle && maxStoredBytes > 0 && file.bytes.byteLength <= maxStoredBytes;

  // If neither a handle link nor blob storage fits budget, don't record an unusable ghost entry
  if (!handle && !canStoreBlob) {
    return null;
  }

  const previewKind = classifyPreviewKind(file.type, file.name);
  const previewDataUrl =
    previewKind === 'image' ? await generateImagePreviewDataUrl(file.bytes, file.type) : undefined;

  const now = Date.now();
  const entryId = makeId('rf');
  const artifactId = makeId(handle ? 'hdl' : 'blb');

  const entry: RecentFileEntry = {
    id: entryId,
    toolId,
    toolName,
    toolPath,
    kind: 'input',
    input: {
      id: artifactId,
      name: file.name,
      size: file.size || file.bytes.byteLength,
      mimeType: file.type || 'application/octet-stream',
      storageMode: handle ? 'handle' : 'blob',
      storedBytes: handle ? 0 : file.bytes.byteLength,
      previewDataUrl,
      previewKind,
    },
    createdAt: now,
    updatedAt: now,
  };

  try {
    const existing = await listRecentFiles();
    const { evicted } = computeEvictionPlan(existing, entry.input.storedBytes, maxStoredBytes);

    const tx = db.transaction([STORE_ENTRIES, STORE_BLOBS, STORE_HANDLES], 'readwrite');
    for (const old of evicted) {
      tx.objectStore(STORE_ENTRIES).delete(old.id);
      const { blobIds, handleIds } = entryArtifactIds(old);
      for (const bid of blobIds) tx.objectStore(STORE_BLOBS).delete(bid);
      for (const hid of handleIds) tx.objectStore(STORE_HANDLES).delete(hid);
    }

    if (handle) {
      const rec: HandleRecord = { id: artifactId, handle };
      tx.objectStore(STORE_HANDLES).put(rec);
    } else {
      const copy = new Uint8Array(file.bytes.byteLength);
      copy.set(file.bytes);
      const rec: BlobRecord = {
        id: artifactId,
        blob: new Blob([copy.buffer], { type: file.type || 'application/octet-stream' }),
        size: copy.byteLength,
      };
      tx.objectStore(STORE_BLOBS).put(rec);
    }
    tx.objectStore(STORE_ENTRIES).put(entry);
    await txDone(tx);

    activeToolEntryMap.set(toolId, { entryId, inputName: file.name, at: now });
    notifyUpdated();
    return entry;
  } catch {
    return null;
  }
}

/**
 * Debounced output recorder: pairs the produced output file with the most recent
 * input entry for `toolId` (or creates a standalone entry if none exists).
 */
export function scheduleRecordRecentOutput(opts: {
  toolId: string;
  toolName: string;
  toolPath: string;
  output: { bytes: Uint8Array; filename: string; mimeType: string };
}): void {
  const existingTimer = pendingOutputTimers.get(opts.toolId);
  if (existingTimer) clearTimeout(existingTimer);
  const timer = setTimeout(() => {
    pendingOutputTimers.delete(opts.toolId);
    void recordRecentOutputNow(opts);
  }, OUTPUT_DEBOUNCE_MS);
  pendingOutputTimers.set(opts.toolId, timer);
}

async function recordRecentOutputNow(opts: {
  toolId: string;
  toolName: string;
  toolPath: string;
  output: { bytes: Uint8Array; filename: string; mimeType: string };
}): Promise<RecentFileEntry | null> {
  const db = await openDb();
  if (!db) return null;

  const { toolId, toolName, toolPath, output } = opts;
  const maxStoredBytes = getRecentFilesMaxMb() * 1024 * 1024;
  if (maxStoredBytes <= 0 || output.bytes.byteLength > maxStoredBytes) {
    return null;
  }

  const previewKind = classifyPreviewKind(output.mimeType, output.filename);
  const previewDataUrl =
    previewKind === 'image'
      ? await generateImagePreviewDataUrl(output.bytes, output.mimeType)
      : undefined;

  const now = Date.now();
  const outBlobId = makeId('blb');
  const outMeta: RecentFileArtifactMeta = {
    id: outBlobId,
    name: output.filename,
    size: output.bytes.byteLength,
    mimeType: output.mimeType || 'application/octet-stream',
    storageMode: 'blob',
    storedBytes: output.bytes.byteLength,
    previewDataUrl,
    previewKind,
  };

  try {
    const existing = await listRecentFiles();
    const activeRef = activeToolEntryMap.get(toolId);
    const parent =
      activeRef && now - activeRef.at < 30 * 60_000
        ? existing.find((e) => e.id === activeRef.entryId)
        : undefined;

    const oldOutBlobId =
      parent?.output?.storageMode === 'blob' && parent.output.storedBytes > 0
        ? parent.output.id
        : null;

    // Exclude the entry's old output bytes when computing budget for the replacement output
    const entriesForBudget = existing.map((e) =>
      parent && e.id === parent.id ? { ...e, output: undefined } : e,
    );
    const { evicted } = computeEvictionPlan(entriesForBudget, outMeta.storedBytes, maxStoredBytes);

    const tx = db.transaction([STORE_ENTRIES, STORE_BLOBS, STORE_HANDLES], 'readwrite');
    for (const old of evicted) {
      if (parent && old.id === parent.id) continue;
      tx.objectStore(STORE_ENTRIES).delete(old.id);
      const { blobIds, handleIds } = entryArtifactIds(old);
      for (const bid of blobIds) tx.objectStore(STORE_BLOBS).delete(bid);
      for (const hid of handleIds) tx.objectStore(STORE_HANDLES).delete(hid);
    }
    if (oldOutBlobId) {
      tx.objectStore(STORE_BLOBS).delete(oldOutBlobId);
    }

    const copy = new Uint8Array(output.bytes.byteLength);
    copy.set(output.bytes);
    tx.objectStore(STORE_BLOBS).put({
      id: outBlobId,
      blob: new Blob([copy.buffer], { type: output.mimeType || 'application/octet-stream' }),
      size: copy.byteLength,
    } satisfies BlobRecord);

    let savedEntry: RecentFileEntry;
    if (parent && !evicted.some((e) => e.id === parent.id)) {
      savedEntry = {
        ...parent,
        kind: 'pair',
        output: outMeta,
        updatedAt: now,
      };
    } else {
      savedEntry = {
        id: makeId('rf'),
        toolId,
        toolName,
        toolPath,
        kind: 'input',
        input: outMeta,
        createdAt: now,
        updatedAt: now,
      };
    }

    tx.objectStore(STORE_ENTRIES).put(savedEntry);
    await txDone(tx);
    notifyUpdated();
    return savedEntry;
  } catch {
    return null;
  }
}

/**
 * Loads a recent file artifact back into a `LoadedFile` — resolving FileSystemFileHandle
 * links on demand or reading from the local IndexedDB blob store.
 */
export async function loadRecentArtifact(
  meta: RecentFileArtifactMeta,
): Promise<{ file: LoadedFile } | { error: string }> {
  const db = await openDb();
  if (!db) {
    return { error: 'Local storage is unavailable in this browser context.' };
  }

  try {
    if (meta.storageMode === 'handle') {
      const tx = db.transaction(STORE_HANDLES, 'readonly');
      const record = (await reqResult(tx.objectStore(STORE_HANDLES).get(meta.id))) as
        | HandleRecord
        | undefined;
      if (!record?.handle) {
        return { error: 'File link is no longer available.' };
      }
      const handle = record.handle as PermissionAwareHandle;
      if (typeof handle.queryPermission === 'function') {
        let perm = await handle.queryPermission({ mode: 'read' });
        if (perm !== 'granted' && typeof handle.requestPermission === 'function') {
          perm = await handle.requestPermission({ mode: 'read' });
        }
        if (perm !== 'granted') {
          return { error: 'Permission to read the linked file was denied.' };
        }
      }
      const diskFile = await handle.getFile();
      const buf = await diskFile.arrayBuffer();
      const bytes = new Uint8Array(buf);
      registerFileHandle(bytes, handle);
      return {
        file: {
          name: diskFile.name || meta.name,
          size: diskFile.size,
          type: diskFile.type || meta.mimeType,
          bytes,
        },
      };
    }

    const tx = db.transaction(STORE_BLOBS, 'readonly');
    const record = (await reqResult(tx.objectStore(STORE_BLOBS).get(meta.id))) as
      | BlobRecord
      | undefined;
    if (!record?.blob) {
      return { error: 'Stored file copy is no longer available (it may have been evicted).' };
    }
    const buf = await record.blob.arrayBuffer();
    return {
      file: {
        name: meta.name,
        size: record.blob.size || meta.size,
        type: record.blob.type || meta.mimeType,
        bytes: new Uint8Array(buf),
      },
    };
  } catch {
    return { error: 'Could not reopen this file (it may have been moved or deleted).' };
  }
}
