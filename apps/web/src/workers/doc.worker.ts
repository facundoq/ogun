/// <reference lib="webworker" />
import type { BinaryResult } from '../engines/types';
import type { WorkerRequest, WorkerResponse } from './workerPool';

interface WasmDocModule {
  default: (moduleOrPath?: string | URL) => Promise<unknown>;
  convert_structured_data: (bytes: Uint8Array, from: string, to: string) => BinaryResult;
  clean_bibtex: (input: string, sort: boolean, deduplicate: boolean) => unknown;
  convert_citations: (input: string, from: string, to: string) => string;
  convert_document: (bytes: Uint8Array, from: string, to: string) => BinaryResult;
  json_to_types: (jsonInput: string, target: string, rootName: string) => string;
  query_jsonpath: (jsonInput: string, query: string) => unknown;
  flatten_json_to_csv: (jsonInput: string) => string;
  inspect_workbook: (bytes: Uint8Array, filename: string) => unknown;
}

let wasmPromise: Promise<WasmDocModule> | null = null;

function loadWasm(): Promise<WasmDocModule> {
  if (!wasmPromise) {
    wasmPromise = (async () => {
      const base = `${self.location.origin}${import.meta.env.BASE_URL}`;
      const mod = (await import(
        /* @vite-ignore */ `${base}wasm/doc/ogun_wasm_doc.js`
      )) as WasmDocModule;
      await mod.default(`${base}wasm/doc/ogun_wasm_doc_bg.wasm`);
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

    switch (method) {
      case 'convertStructuredData': {
        const out = wasm.convert_structured_data(
          p.bytes as Uint8Array,
          String(p.from ?? 'csv'),
          String(p.to ?? 'json'),
        );
        if (out.stats instanceof Map) out.stats = Object.fromEntries(out.stats.entries());
        if (out.bytes?.buffer) transfer.push(out.bytes.buffer);
        result = out;
        break;
      }
      case 'cleanBibtex':
        result = wasm.clean_bibtex(
          String(p.input ?? ''),
          Boolean(p.sort ?? true),
          Boolean(p.deduplicate ?? true),
        );
        break;
      case 'convertCitations':
        result = wasm.convert_citations(
          String(p.input ?? ''),
          String(p.from ?? 'bibtex'),
          String(p.to ?? 'ris'),
        );
        break;
      case 'convertDocument': {
        const out = wasm.convert_document(
          p.bytes as Uint8Array,
          String(p.from ?? 'markdown'),
          String(p.to ?? 'html'),
        );
        if (out.stats instanceof Map) out.stats = Object.fromEntries(out.stats.entries());
        if (out.bytes?.buffer) transfer.push(out.bytes.buffer);
        result = out;
        break;
      }
      case 'jsonToTypes':
        result = wasm.json_to_types(
          String(p.jsonInput ?? '{}'),
          String(p.target ?? 'typescript'),
          String(p.rootName ?? 'Root'),
        );
        break;
      case 'queryJsonpath':
        result = wasm.query_jsonpath(String(p.jsonInput ?? '{}'), String(p.query ?? '$'));
        break;
      case 'flattenJsonToCsv':
        result = wasm.flatten_json_to_csv(String(p.jsonInput ?? '[]'));
        break;
      case 'inspectWorkbook':
        result = wasm.inspect_workbook(p.bytes as Uint8Array, String(p.filename ?? 'sheet.xlsx'));
        break;
      default:
        throw { code: 'InvalidInput', message: `Unknown doc method: ${method}` };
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
