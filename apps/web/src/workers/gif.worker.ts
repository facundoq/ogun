/// <reference lib="webworker" />
import type { BinaryResult, DecodedGif } from '../engines/types';
import type { WorkerRequest, WorkerResponse } from './workerPool';

interface WasmGifModule {
  default: (moduleOrPath?: string | URL) => Promise<unknown>;
  analyze_gif: (bytes: Uint8Array) => unknown;
  decode_gif_frames: (
    bytes: Uint8Array,
    onProgress?: (current: number, total: number | undefined, stage: string) => boolean,
  ) => DecodedGif;
  reverse_gif: (
    bytes: Uint8Array,
    onProgress?: (current: number, total: number | undefined, stage: string) => boolean,
  ) => BinaryResult;
  change_gif_speed: (
    bytes: Uint8Array,
    options: unknown,
    onProgress?: (current: number, total: number | undefined, stage: string) => boolean,
  ) => BinaryResult;
  boomerang_gif: (
    bytes: Uint8Array,
    onProgress?: (current: number, total: number | undefined, stage: string) => boolean,
  ) => BinaryResult;
  edit_gif_frames: (
    bytes: Uint8Array,
    options: unknown,
    onProgress?: (current: number, total: number | undefined, stage: string) => boolean,
  ) => BinaryResult;
  extract_gif_frames_zip: (
    bytes: Uint8Array,
    onProgress?: (current: number, total: number | undefined, stage: string) => boolean,
  ) => BinaryResult;
  gif_to_spritesheet: (
    bytes: Uint8Array,
    columns: number,
    onProgress?: (current: number, total: number | undefined, stage: string) => boolean,
  ) => BinaryResult;
  spritesheet_to_gif: (
    bytes: Uint8Array,
    columns: number,
    rows: number,
    delayCs: number,
    onProgress?: (current: number, total: number | undefined, stage: string) => boolean,
  ) => BinaryResult;
  optimize_gif_palette: (
    bytes: Uint8Array,
    options: unknown,
    onProgress?: (current: number, total: number | undefined, stage: string) => boolean,
  ) => BinaryResult;
  process_gif_studio: (
    bytes: Uint8Array,
    options: unknown,
    onProgress?: (current: number, total: number | undefined, stage: string) => boolean,
  ) => BinaryResult;
  generate_utility_gif: (
    options: unknown,
    onProgress?: (current: number, total: number | undefined, stage: string) => boolean,
  ) => BinaryResult;
}

let wasmPromise: Promise<WasmGifModule> | null = null;

function loadWasm(): Promise<WasmGifModule> {
  if (!wasmPromise) {
    wasmPromise = (async () => {
      const base = `${self.location.origin}${import.meta.env.BASE_URL}`;
      const mod = (await import(
        /* @vite-ignore */ `${base}wasm/gif/ogun_wasm_gif.js`
      )) as WasmGifModule;
      await mod.default(`${base}wasm/gif/ogun_wasm_gif_bg.wasm`);
      return mod;
    })();
  }
  return wasmPromise;
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const { id, method, payload } = event.data;

  const onProgress = (current: number, total: number | undefined, stage: string): boolean => {
    const msg: WorkerResponse = {
      type: 'progress',
      id,
      progress: { current, total, stage },
    };
    self.postMessage(msg);
    return true;
  };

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
      case 'analyze':
        result = wasm.analyze_gif(p.bytes as Uint8Array);
        break;
      case 'decodeFrames': {
        const decoded = wasm.decode_gif_frames(p.bytes as Uint8Array, onProgress);
        for (const frame of decoded.frames) {
          if (frame.rgba?.buffer) transfer.push(frame.rgba.buffer);
        }
        result = decoded;
        break;
      }
      case 'reverse':
        result = collectBinary(wasm.reverse_gif(p.bytes as Uint8Array, onProgress));
        break;
      case 'changeSpeed':
        result = collectBinary(wasm.change_gif_speed(p.bytes as Uint8Array, p.options, onProgress));
        break;
      case 'boomerang':
        result = collectBinary(wasm.boomerang_gif(p.bytes as Uint8Array, onProgress));
        break;
      case 'editFrames':
        result = collectBinary(wasm.edit_gif_frames(p.bytes as Uint8Array, p.options, onProgress));
        break;
      case 'extractFramesZip':
        result = collectBinary(wasm.extract_gif_frames_zip(p.bytes as Uint8Array, onProgress));
        break;
      case 'toSpritesheet':
        result = collectBinary(
          wasm.gif_to_spritesheet(p.bytes as Uint8Array, Number(p.columns ?? 4), onProgress),
        );
        break;
      case 'fromSpritesheet':
        result = collectBinary(
          wasm.spritesheet_to_gif(
            p.bytes as Uint8Array,
            Number(p.columns ?? 4),
            Number(p.rows ?? 1),
            Number(p.delayCs ?? 10),
            onProgress,
          ),
        );
        break;
      case 'optimizePalette':
        result = collectBinary(
          wasm.optimize_gif_palette(p.bytes as Uint8Array, p.options, onProgress),
        );
        break;
      case 'processStudio':
        result = collectBinary(wasm.process_gif_studio(p.bytes as Uint8Array, p.options, onProgress));
        break;
      case 'generateUtility':
        result = collectBinary(wasm.generate_utility_gif(p.options, onProgress));
        break;
      default:
        throw { code: 'InvalidInput', message: `Unknown gif method: ${method}` };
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
