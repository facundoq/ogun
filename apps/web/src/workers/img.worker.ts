/// <reference lib="webworker" />
import type { BinaryResult } from '../engines/types';
import type { WorkerRequest, WorkerResponse } from './workerPool';

interface WasmImgModule {
  default: (moduleOrPath?: string | URL) => Promise<unknown>;
  process_image: (bytes: Uint8Array, options: unknown) => BinaryResult;
  convert_color_hex: (hex: string) => unknown;
  extract_image_palette: (bytes: Uint8Array, count: number) => unknown;
  inspect_image_metadata: (bytes: Uint8Array) => unknown;
  strip_metadata_lossless: (bytes: Uint8Array) => BinaryResult;
  generate_favicon_pack: (bytes: Uint8Array, appName: string) => BinaryResult;
  stego_capacity_bytes: (bytes: Uint8Array) => number;
  embed_stego_png: (bytes: Uint8Array, payload: Uint8Array, encrypted: boolean) => BinaryResult;
  extract_stego_png: (bytes: Uint8Array) => {
    payload: Uint8Array;
    encrypted: boolean;
    capacityBytes: number;
  };
}

let wasmPromise: Promise<WasmImgModule> | null = null;

function loadWasm(): Promise<WasmImgModule> {
  if (!wasmPromise) {
    wasmPromise = (async () => {
      const base = `${self.location.origin}${import.meta.env.BASE_URL}`;
      const mod = (await import(
        /* @vite-ignore */ `${base}wasm/img/ogun_wasm_img.js`
      )) as WasmImgModule;
      await mod.default(`${base}wasm/img/ogun_wasm_img_bg.wasm`);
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
      case 'processImage':
        result = collectBinary(wasm.process_image(p.bytes as Uint8Array, p.options));
        break;
      case 'convertColor':
        result = wasm.convert_color_hex(String(p.hex ?? '#EA580C'));
        break;
      case 'extractPalette':
        result = wasm.extract_image_palette(p.bytes as Uint8Array, Number(p.count ?? 6));
        break;
      case 'inspectMetadata':
        result = wasm.inspect_image_metadata(p.bytes as Uint8Array);
        break;
      case 'stripMetadata':
        result = collectBinary(wasm.strip_metadata_lossless(p.bytes as Uint8Array));
        break;
      case 'generateFaviconPack':
        result = collectBinary(
          wasm.generate_favicon_pack(p.bytes as Uint8Array, String(p.appName ?? 'ogun App')),
        );
        break;
      case 'stegoCapacity':
        result = wasm.stego_capacity_bytes(p.bytes as Uint8Array);
        break;
      case 'embedStego':
        result = collectBinary(
          wasm.embed_stego_png(
            p.bytes as Uint8Array,
            p.payload as Uint8Array,
            Boolean(p.encrypted),
          ),
        );
        break;
      case 'extractStego': {
        const extracted = wasm.extract_stego_png(p.bytes as Uint8Array);
        if (extracted.payload?.buffer) transfer.push(extracted.payload.buffer);
        result = extracted;
        break;
      }
      default:
        throw { code: 'InvalidInput', message: `Unknown img method: ${method}` };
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
