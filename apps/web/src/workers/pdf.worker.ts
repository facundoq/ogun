/// <reference lib="webworker" />
import type { BinaryResult } from '../engines/types';
import type { WorkerRequest, WorkerResponse } from './workerPool';

interface WasmPdfModule {
  default: (moduleOrPath?: string | URL) => Promise<unknown>;
  inspect_pdf: (bytes: Uint8Array) => unknown;
  merge_pdfs: (files: Uint8Array[]) => BinaryResult;
  split_pdf: (bytes: Uint8Array, range: string) => BinaryResult;
  rotate_pdf: (bytes: Uint8Array, degrees: number) => BinaryResult;
  compress_pdf: (bytes: Uint8Array) => BinaryResult;
  stamp_pdf: (bytes: Uint8Array, watermark: string | undefined, pageNumbers: boolean) => BinaryResult;
  extract_pdf_images: (bytes: Uint8Array, prefix?: string) => BinaryResult;
  images_to_pdf: (
    images: Uint8Array[],
    fitPage: boolean,
    pageSizes?: Array<[number, number]>,
  ) => BinaryResult;
  unlock_pdf: (bytes: Uint8Array, password: string) => BinaryResult;
  stamp_image_on_pdf: (
    pdfBytes: Uint8Array,
    imageBytes: Uint8Array,
    page: number,
    xRatio: number,
    yRatio: number,
    widthRatio: number,
  ) => BinaryResult;
  organize_pdf: (bytes: Uint8Array, ops: unknown) => BinaryResult;
  inspect_pdf_metadata: (bytes: Uint8Array) => unknown;
  update_pdf_metadata: (bytes: Uint8Array, update: unknown) => BinaryResult;
  strip_pdf_metadata: (bytes: Uint8Array) => BinaryResult;
  crop_pdf: (bytes: Uint8Array, margins: unknown) => BinaryResult;
  nup_pdf: (bytes: Uint8Array, cols: number, rows: number, landscape: boolean) => BinaryResult;
  embed_ocr_text_layer: (bytes: Uint8Array, pageTexts: string[]) => BinaryResult;
}

let wasmPromise: Promise<WasmPdfModule> | null = null;

function loadWasm(): Promise<WasmPdfModule> {
  if (!wasmPromise) {
    wasmPromise = (async () => {
      const base = `${self.location.origin}${import.meta.env.BASE_URL}`;
      const mod = (await import(
        /* @vite-ignore */ `${base}wasm/pdf/ogun_wasm_pdf.js`
      )) as WasmPdfModule;
      await mod.default(`${base}wasm/pdf/ogun_wasm_pdf_bg.wasm`);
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
        result = wasm.inspect_pdf(p.bytes as Uint8Array);
        break;
      case 'merge':
        result = collectBinary(wasm.merge_pdfs(p.files as Uint8Array[]));
        break;
      case 'split':
        result = collectBinary(wasm.split_pdf(p.bytes as Uint8Array, String(p.range ?? '1')));
        break;
      case 'rotate':
        result = collectBinary(wasm.rotate_pdf(p.bytes as Uint8Array, Number(p.degrees ?? 90)));
        break;
      case 'compress':
        result = collectBinary(wasm.compress_pdf(p.bytes as Uint8Array));
        break;
      case 'stamp':
        result = collectBinary(
          wasm.stamp_pdf(
            p.bytes as Uint8Array,
            p.watermark ? String(p.watermark) : undefined,
            Boolean(p.pageNumbers),
          ),
        );
        break;
      case 'extractImages':
        result = collectBinary(
          wasm.extract_pdf_images(
            p.bytes as Uint8Array,
            typeof p.prefix === 'string' && p.prefix.length > 0 ? p.prefix : undefined,
          ),
        );
        break;
      case 'imagesToPdf':
        result = collectBinary(
          wasm.images_to_pdf(
            p.images as Uint8Array[],
            Boolean(p.fitPage),
            Array.isArray(p.pageSizesPt)
              ? (p.pageSizesPt as Array<[number, number]>)
              : undefined,
          ),
        );
        break;
      case 'unlock':
        result = collectBinary(wasm.unlock_pdf(p.bytes as Uint8Array, String(p.password ?? '')));
        break;
      case 'stampImage':
        result = collectBinary(
          wasm.stamp_image_on_pdf(
            p.pdfBytes as Uint8Array,
            p.imageBytes as Uint8Array,
            Number(p.page ?? 1),
            Number(p.xRatio ?? 0.65),
            Number(p.yRatio ?? 0.8),
            Number(p.widthRatio ?? 0.25),
          ),
        );
        break;
      case 'organize':
        result = collectBinary(wasm.organize_pdf(p.bytes as Uint8Array, p.ops));
        break;
      case 'inspectMetadata':
        result = wasm.inspect_pdf_metadata(p.bytes as Uint8Array);
        break;
      case 'updateMetadata':
        result = collectBinary(wasm.update_pdf_metadata(p.bytes as Uint8Array, p.update));
        break;
      case 'stripMetadata':
        result = collectBinary(wasm.strip_pdf_metadata(p.bytes as Uint8Array));
        break;
      case 'crop':
        result = collectBinary(wasm.crop_pdf(p.bytes as Uint8Array, p.margins));
        break;
      case 'nup':
        result = collectBinary(
          wasm.nup_pdf(
            p.bytes as Uint8Array,
            Number(p.cols ?? 2),
            Number(p.rows ?? 1),
            Boolean(p.landscape ?? true),
          ),
        );
        break;
      case 'embedOcr':
        result = collectBinary(
          wasm.embed_ocr_text_layer(p.bytes as Uint8Array, (p.pageTexts as string[]) ?? []),
        );
        break;
      default:
        throw { code: 'InvalidInput', message: `Unknown pdf method: ${method}` };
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
