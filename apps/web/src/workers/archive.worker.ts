/// <reference lib="webworker" />
import type { BinaryResult } from '../engines/types';
import type { WorkerRequest, WorkerResponse } from './workerPool';

interface WasmArchiveModule {
  default: (moduleOrPath?: string | URL) => Promise<unknown>;
  inspect_archive: (bytes: Uint8Array, filenameHint?: string) => unknown;
  extract_entry: (bytes: Uint8Array, targetPath: string, filenameHint?: string) => BinaryResult;
  create_archive: (names: string[], files: Uint8Array[], format: string) => BinaryResult;
}

let wasmPromise: Promise<WasmArchiveModule> | null = null;

function loadWasm(): Promise<WasmArchiveModule> {
  if (!wasmPromise) {
    wasmPromise = (async () => {
      const base = `${self.location.origin}${import.meta.env.BASE_URL}`;
      const mod = (await import(
        /* @vite-ignore */ `${base}wasm/archive/ogun_wasm_archive.js`
      )) as WasmArchiveModule;
      await mod.default(`${base}wasm/archive/ogun_wasm_archive_bg.wasm`);
      return mod;
    })();
  }
  return wasmPromise;
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const { id, method, payload } = event.data;
  try {
    const wasm = await loadWasm();
    let result: unknown;
    const transfer: Transferable[] = [];
    const p = (payload ?? {}) as Record<string, unknown>;

    const collectBinary = (out: BinaryResult) => {
      if (out.bytes?.buffer) transfer.push(out.bytes.buffer);
      if (out.stats instanceof Map) {
        out.stats = Object.fromEntries(out.stats.entries());
      }
      return out;
    };

    switch (method) {
      case 'inspect':
        result = wasm.inspect_archive(
          p.bytes as Uint8Array,
          p.filename ? String(p.filename) : undefined,
        );
        break;
      case 'extract':
        result = collectBinary(
          wasm.extract_entry(
            p.bytes as Uint8Array,
            String(p.entry ?? ''),
            p.filename ? String(p.filename) : undefined,
          ),
        );
        break;
      case 'create':
        result = collectBinary(
          wasm.create_archive(
            p.names as string[],
            p.files as Uint8Array[],
            String(p.format ?? 'zip'),
          ),
        );
        break;
      default:
        throw { code: 'InvalidInput', message: `Unknown archive method: ${method}` };
    }

    const res: WorkerResponse = { type: 'result', id, data: result };
    self.postMessage(res, transfer);
  } catch (err) {
    const error =
      err && typeof err === 'object' && 'code' in err
        ? (err as { code: string; message?: string })
        : { code: 'Processing', message: err instanceof Error ? err.message : String(err) };
    const res: WorkerResponse = { type: 'error', id, error };
    self.postMessage(res);
  }
};
