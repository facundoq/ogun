import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GlobalAppBar, RecentFilesSection, ThemeProvider } from '../components/ui';
import { clearPendingHandoff, consumePendingHandoff } from '../platform';
import {
  classifyPreviewKind,
  clearRecentFiles,
  computeEvictionPlan,
  computeRecentFilesStats,
  DEFAULT_RECENT_FILES_MAX_MB,
  getRecentFilesMaxMb,
  listRecentFiles,
  loadRecentArtifact,
  recordRecentInput,
  registerFileHandle,
  resetRecentFilesRuntimeState,
  scheduleRecordRecentOutput,
  setRecentFilesMaxMb,
  type RecentFileEntry,
} from '../platform/recentFiles';

function createMemoryIndexedDb(): IDBFactory {
  const stores = new Map<string, Map<string, unknown>>();

  const makeReq = <T,>(run: () => T): IDBRequest<T> => {
    const req: {
      result: T;
      error: DOMException | null;
      onsuccess: ((ev: Event) => void) | null;
      onerror: ((ev: Event) => void) | null;
    } = { result: undefined as T, error: null, onsuccess: null, onerror: null };
    queueMicrotask(() => {
      try {
        req.result = run();
        req.onsuccess?.(new Event('success'));
      } catch (err) {
        req.error = err as DOMException;
        req.onerror?.(new Event('error'));
      }
    });
    return req as unknown as IDBRequest<T>;
  };

  const db = {
    objectStoreNames: {
      contains: (name: string) => stores.has(name),
    },
    createObjectStore: (name: string) => {
      const map = new Map<string, unknown>();
      stores.set(name, map);
      return {};
    },
    transaction: (_names: string | string[]) => {
      const tx: {
        oncomplete: ((ev: Event) => void) | null;
        onerror: ((ev: Event) => void) | null;
        onabort: ((ev: Event) => void) | null;
        objectStore: (name: string) => IDBObjectStore;
      } = {
        oncomplete: null,
        onerror: null,
        onabort: null,
        objectStore: (name: string) => {
          if (!stores.has(name)) stores.set(name, new Map());
          const map = stores.get(name)!;
          return {
            getAll: () => makeReq(() => Array.from(map.values())),
            get: (key: string) => makeReq(() => map.get(key)),
            put: (value: { id: string }) =>
              makeReq(() => {
                map.set(value.id, value);
                return value.id;
              }),
            delete: (key: string) =>
              makeReq(() => {
                map.delete(key);
                return undefined;
              }),
            clear: () =>
              makeReq(() => {
                map.clear();
                return undefined;
              }),
          } as unknown as IDBObjectStore;
        },
      };
      queueMicrotask(() => tx.oncomplete?.(new Event('complete')));
      return tx as unknown as IDBTransaction;
    },
  } as unknown as IDBDatabase;

  return {
    open: () => {
      const req: {
        result: IDBDatabase;
        onupgradeneeded: ((ev: IDBVersionChangeEvent) => void) | null;
        onsuccess: ((ev: Event) => void) | null;
        onerror: ((ev: Event) => void) | null;
        onblocked: ((ev: Event) => void) | null;
      } = {
        result: db,
        onupgradeneeded: null,
        onsuccess: null,
        onerror: null,
        onblocked: null,
      };
      queueMicrotask(() => {
        req.onupgradeneeded?.(new Event('upgradeneeded') as IDBVersionChangeEvent);
        req.onsuccess?.(new Event('success'));
      });
      return req as unknown as IDBOpenDBRequest;
    },
  } as unknown as IDBFactory;
}

function makeBlobWithArrayBuffer(bytes: Uint8Array, type: string): Blob {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], { type });
  Object.defineProperty(blob, 'arrayBuffer', {
    value: async () => copy.buffer.slice(0),
  });
  return blob;
}

function LocationProbe() {
  const loc = useLocation();
  return <div data-testid="loc-path">{loc.pathname}</div>;
}

describe('Recent Files — pure helpers, links, budget eviction & UI', () => {
  const origIdb = globalThis.indexedDB;

  beforeEach(() => {
    localStorage.clear();
    resetRecentFilesRuntimeState();
    clearPendingHandoff();
    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      value: createMemoryIndexedDb(),
    });
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
    resetRecentFilesRuntimeState();
    clearPendingHandoff();
    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      value: origIdb,
    });
  });

  it('defaults max storage to 100 MB, persists updates, and classifies preview kinds', () => {
    expect(DEFAULT_RECENT_FILES_MAX_MB).toBe(100);
    expect(getRecentFilesMaxMb()).toBe(100);
    expect(setRecentFilesMaxMb(250)).toBe(250);
    expect(getRecentFilesMaxMb()).toBe(250);
    expect(setRecentFilesMaxMb(-10)).toBe(0);
    expect(getRecentFilesMaxMb()).toBe(0);

    expect(classifyPreviewKind('image/png', 'a.png')).toBe('image');
    expect(classifyPreviewKind('application/pdf', 'doc.pdf')).toBe('pdf');
    expect(classifyPreviewKind('video/mp4', 'clip.mp4')).toBe('video');
    expect(classifyPreviewKind('audio/mpeg', 'song.mp3')).toBe('audio');
    expect(classifyPreviewKind('application/zip', 'pack.zip')).toBe('archive');
    expect(classifyPreviewKind('text/csv', 'data.csv')).toBe('doc');
    expect(classifyPreviewKind('application/octet-stream', 'blob.bin')).toBe('file');
  });

  it('evicts oldest blob-backed entries to fit budget without evicting handle links', () => {
    const mk = (
      id: string,
      updatedAt: number,
      storageMode: 'handle' | 'blob',
      storedBytes: number,
    ): RecentFileEntry => ({
      id,
      toolId: 'img-convert',
      toolName: 'Image Convert & Compress',
      toolPath: '/image',
      kind: 'input',
      input: {
        id: `a-${id}`,
        name: `${id}.png`,
        size: 100,
        mimeType: 'image/png',
        storageMode,
        storedBytes,
        previewKind: 'image',
      },
      createdAt: updatedAt,
      updatedAt,
    });

    const entries = [
      mk('newest-blob', 300, 'blob', 60),
      mk('old-link', 100, 'handle', 0),
      mk('older-blob', 200, 'blob', 50),
    ];

    const plan = computeEvictionPlan(entries, 40, 100);
    expect(plan.evicted.map((e) => e.id)).toEqual(['older-blob']);
    expect(plan.kept.map((e) => e.id)).toEqual(['newest-blob', 'old-link']);
    expect(plan.finalStoredBytes).toBe(60);
  });

  it('stores handle links with 0 storedBytes, pairs outputs with inputs, and enforces budget cap', async () => {
    const srcBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]);
    const outBytes = new Uint8Array([0x52, 0x49, 0x46, 0x46, 5, 6]);
    const fakeFile = makeBlobWithArrayBuffer(srcBytes, 'image/png') as File;
    Object.defineProperty(fakeFile, 'name', { value: 'linked-photo.png' });

    let perm: PermissionState = 'granted';
    const fakeHandle = {
      kind: 'file',
      name: 'linked-photo.png',
      queryPermission: vi.fn(async () => perm),
      requestPermission: vi.fn(async () => perm),
      getFile: vi.fn(async () => fakeFile),
    } as unknown as FileSystemFileHandle;

    registerFileHandle(srcBytes, fakeHandle);
    const created = await recordRecentInput({
      toolId: 'img-convert',
      toolName: 'Image Convert & Compress',
      toolPath: '/image',
      file: { name: 'linked-photo.png', size: srcBytes.byteLength, type: 'image/png', bytes: srcBytes },
    });
    expect(created?.input.storageMode).toBe('handle');
    expect(created?.input.storedBytes).toBe(0);

    // Reopening resolves from the FileSystemFileHandle
    const reopened = await loadRecentArtifact(created!.input);
    expect('file' in reopened).toBe(true);
    if ('file' in reopened) {
      expect(reopened.file.name).toBe('linked-photo.png');
      expect(reopened.file.bytes).toEqual(srcBytes);
    }

    // Denied permission returns a friendly error instead of throwing
    perm = 'denied';
    const denied = await loadRecentArtifact(created!.input);
    expect('error' in denied).toBe(true);

    // Pair an output blob with the linked input entry
    vi.useFakeTimers();
    scheduleRecordRecentOutput({
      toolId: 'img-convert',
      toolName: 'Image Convert & Compress',
      toolPath: '/image',
      output: { bytes: outBytes, filename: 'linked-photo.webp', mimeType: 'image/webp' },
    });
    await vi.advanceTimersByTimeAsync(900);
    vi.useRealTimers();

    const list = await listRecentFiles();
    expect(list).toHaveLength(1);
    expect(list[0].kind).toBe('pair');
    expect(list[0].input.storageMode).toBe('handle');
    expect(list[0].output?.storageMode).toBe('blob');
    expect(list[0].output?.name).toBe('linked-photo.webp');

    const stats = computeRecentFilesStats(list);
    expect(stats.linkedCount).toBe(1);
    expect(stats.savedCount).toBe(1);
    expect(stats.storedBytes).toBe(outBytes.byteLength);

    // Setting max storage to 0 MB skips storing new blob-only inputs
    setRecentFilesMaxMb(0);
    const skipped = await recordRecentInput({
      toolId: 'pdf-viewer',
      toolName: 'PDF Viewer',
      toolPath: '/pdf-viewer',
      file: { name: 'big.pdf', size: 1024, type: 'application/pdf', bytes: new Uint8Array(1024) },
    });
    expect(skipped).toBeNull();
  });

  it('renders RecentFilesSection with pair reopen actions, clear, and GlobalAppBar max storage selector', async () => {
    const inBytes = new Uint8Array([1, 2, 3, 4]);
    const outBytes = new Uint8Array([5, 6]);
    const origBlob = globalThis.Blob;
    class TestBlob extends origBlob {
      override async arrayBuffer(): Promise<ArrayBuffer> {
        return new Promise<ArrayBuffer>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result as ArrayBuffer);
          reader.readAsArrayBuffer(this);
        });
      }
    }
    globalThis.Blob = TestBlob;

    try {
      await recordRecentInput({
        toolId: 'img-convert',
        toolName: 'Image Convert & Compress',
        toolPath: '/image',
        file: { name: 'sample.png', size: inBytes.byteLength, type: 'image/png', bytes: inBytes },
      });
      vi.useFakeTimers();
      scheduleRecordRecentOutput({
        toolId: 'img-convert',
        toolName: 'Image Convert & Compress',
        toolPath: '/image',
        output: { bytes: outBytes, filename: 'sample.webp', mimeType: 'image/webp' },
      });
      await vi.advanceTimersByTimeAsync(900);
      vi.useRealTimers();

      render(
        <ThemeProvider>
          <MemoryRouter initialEntries={['/']}>
            <GlobalAppBar />
            <Routes>
              <Route path="/" element={<RecentFilesSection />} />
              <Route path="/image" element={<LocationProbe />} />
            </Routes>
          </MemoryRouter>
        </ThemeProvider>,
      );

      const section = await screen.findByRole('region', { name: 'Recent files' });
      expect(within(section).getByText('sample.png')).toBeInTheDocument();
      expect(within(section).getByText('sample.webp')).toBeInTheDocument();
      expect(within(section).getByText('Saved')).toBeInTheDocument();

      // Config exposes max storage selector defaulting to 100 MB
      fireEvent.click(screen.getByRole('button', { name: 'Configuration' }));
      const select = screen.getByLabelText('Recent files max storage') as HTMLSelectElement;
      expect(select.value).toBe('100');
      fireEvent.change(select, { target: { value: '250' } });
      expect(getRecentFilesMaxMb()).toBe(250);
      fireEvent.click(screen.getByRole('button', { name: 'Close configuration' }));

      // Reopen Output hands off output file and navigates to /image
      fireEvent.click(within(section).getByRole('button', { name: 'Open Output' }));
      await waitFor(() => {
        expect(screen.getByTestId('loc-path')).toHaveTextContent('/image');
      });
      expect(consumePendingHandoff('img-convert')?.files?.[0].name).toBe('sample.webp');

      await clearRecentFiles();
      expect(await listRecentFiles()).toEqual([]);
    } finally {
      globalThis.Blob = origBlob;
    }
  });
});
