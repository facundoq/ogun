/// <reference lib="webworker" />
import type { WorkerRequest, WorkerResponse } from './workerPool';

interface WasmTextModule {
  default: (moduleOrPath?: string | URL) => Promise<unknown>;
  analyze_text: (text: string) => unknown;
  convert_case: (text: string, style: string) => string;
  convert_all_cases: (text: string) => Record<string, string>;
  diff_texts: (left: string, right: string, patience: boolean) => unknown;
  test_regex: (pattern: string, flags: string, text: string, replacement?: string) => unknown;
  inspect_cron: (expr: string, count: number, fromIso?: string) => unknown;
  transform_lines: (text: string, options: unknown) => string;
  find_and_replace: (text: string, options: unknown) => unknown;
  generate_lorem: (count: number, unit: string) => string;
  generate_fake_json: (rows: number, seed?: bigint) => string;
  sanitize_slug: (text: string, separator?: string) => string;
  sanitize_filename: (text: string) => string;
  strip_diacritics: (text: string, form: string) => string;
  csv_to_markdown_table: (text: string, delimiter?: string) => string;
  format_markdown_table: (text: string) => string;
  format_text: (text: string, options: unknown) => string;
}

let wasmPromise: Promise<WasmTextModule> | null = null;

function loadWasm(): Promise<WasmTextModule> {
  if (!wasmPromise) {
    wasmPromise = (async () => {
      const base = `${self.location.origin}${import.meta.env.BASE_URL}`;
      const mod = (await import(
        /* @vite-ignore */ `${base}wasm/text/ogun_wasm_text.js`
      )) as WasmTextModule;
      await mod.default(`${base}wasm/text/ogun_wasm_text_bg.wasm`);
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
    const p = (payload ?? {}) as Record<string, unknown>;

    switch (method) {
      case 'analyzeText':
        result = wasm.analyze_text(String(p.text ?? ''));
        break;
      case 'convertCase':
        result = wasm.convert_case(String(p.text ?? ''), String(p.style ?? 'camel'));
        break;
      case 'convertAllCases': {
        const raw = wasm.convert_all_cases(String(p.text ?? '')) as unknown;
        result = raw instanceof Map ? Object.fromEntries(raw.entries()) : raw;
        break;
      }
      case 'diffTexts':
        result = wasm.diff_texts(String(p.left ?? ''), String(p.right ?? ''), Boolean(p.patience));
        break;
      case 'testRegex':
        result = wasm.test_regex(
          String(p.pattern ?? ''),
          String(p.flags ?? 'g'),
          String(p.text ?? ''),
          p.replacement !== undefined ? String(p.replacement) : undefined,
        );
        break;
      case 'inspectCron':
        result = wasm.inspect_cron(
          String(p.expr ?? ''),
          Number(p.count ?? 5),
          p.fromIso ? String(p.fromIso) : undefined,
        );
        break;
      case 'transformLines':
        result = wasm.transform_lines(String(p.text ?? ''), p.options);
        break;
      case 'findAndReplace':
        result = wasm.find_and_replace(String(p.text ?? ''), p.options);
        break;
      case 'generateLorem':
        result = wasm.generate_lorem(Number(p.count ?? 3), String(p.unit ?? 'paragraphs'));
        break;
      case 'generateFakeJson':
        result = wasm.generate_fake_json(
          Number(p.rows ?? 5),
          p.seed !== undefined ? BigInt(Number(p.seed)) : undefined,
        );
        break;
      case 'sanitizeSlug':
        result = wasm.sanitize_slug(
          String(p.text ?? ''),
          p.separator ? String(p.separator) : undefined,
        );
        break;
      case 'sanitizeFilename':
        result = wasm.sanitize_filename(String(p.text ?? ''));
        break;
      case 'stripDiacritics':
        result = wasm.strip_diacritics(String(p.text ?? ''), String(p.form ?? 'ascii'));
        break;
      case 'csvToMarkdownTable':
        result = wasm.csv_to_markdown_table(
          String(p.text ?? ''),
          p.delimiter ? String(p.delimiter) : undefined,
        );
        break;
      case 'formatMarkdownTable':
        result = wasm.format_markdown_table(String(p.text ?? ''));
        break;
      case 'formatText':
        result = wasm.format_text(String(p.text ?? ''), p.options);
        break;
      default:
        throw { code: 'InvalidInput', message: `Unknown text method: ${method}` };
    }

    const res: WorkerResponse = { type: 'result', id, data: result };
    self.postMessage(res);
  } catch (err) {
    const error =
      err && typeof err === 'object' && 'code' in err
        ? (err as { code: string; message?: string })
        : { code: 'Processing', message: err instanceof Error ? err.message : String(err) };
    const res: WorkerResponse = { type: 'error', id, error };
    self.postMessage(res);
  }
};
