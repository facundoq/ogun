/// <reference lib="webworker" />
import type { WorkerRequest, WorkerResponse } from './workerPool';

interface WasmUtilModule {
  default: (moduleOrPath?: string | URL) => Promise<unknown>;
  eval_expression: (expr: string) => number;
  programmer_convert: (input: string) => unknown;
  programmer_bitwise: (a: string, op: string, b?: string) => unknown;
  convert_unit: (category: string, value: number, from: string, to: string) => unknown;
  date_diff: (fromYmd: string, toYmd: string) => unknown;
  add_days_to_date: (fromYmd: string, days: bigint) => string;
  inspect_timestamp: (input: string) => unknown;
  world_clock: (unixSeconds: number | undefined, timezones: string[]) => unknown;
  parse_chmod_octal: (input: string) => unknown;
  parse_chmod_symbolic: (input: string) => unknown;
  calculate_subnet: (cidr: string) => unknown;
  parse_user_agent: (ua: string) => unknown;
  check_wcag_contrast: (fg: string, bg: string) => unknown;
  compute_aspect_ratio: (width: number, height: number, diagonalInches?: number) => unknown;
  compute_split_bill: (input: unknown) => unknown;
  compute_percentage_change: (from: number, to: number) => number;
  format_wifi_qr: (ssid: string, password: string, security: string, hidden: boolean) => string;
  generate_barcode: (
    content: string,
    options: unknown,
  ) => { svg: string; pngBytes: Uint8Array; width: number; height: number };
  decode_barcode_image: (bytes: Uint8Array) => unknown;
  inspect_binary: (bytes: Uint8Array, minStringLen: number, maxStrings: number) => unknown;
}

let wasmPromise: Promise<WasmUtilModule> | null = null;

function loadWasm(): Promise<WasmUtilModule> {
  if (!wasmPromise) {
    wasmPromise = (async () => {
      const base = `${self.location.origin}${import.meta.env.BASE_URL}`;
      const mod = (await import(
        /* @vite-ignore */ `${base}wasm/util/ogun_wasm_util.js`
      )) as WasmUtilModule;
      await mod.default(`${base}wasm/util/ogun_wasm_util_bg.wasm`);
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
      case 'evalExpression':
        result = wasm.eval_expression(String(p.expr ?? ''));
        break;
      case 'programmerConvert':
        result = wasm.programmer_convert(String(p.input ?? '0'));
        break;
      case 'programmerBitwise':
        result = wasm.programmer_bitwise(
          String(p.a ?? '0'),
          String(p.op ?? 'and'),
          p.b !== undefined ? String(p.b) : undefined,
        );
        break;
      case 'convertUnit':
        result = wasm.convert_unit(
          String(p.category ?? 'length'),
          Number(p.value ?? 0),
          String(p.from ?? 'm'),
          String(p.to ?? 'km'),
        );
        break;
      case 'dateDiff':
        result = wasm.date_diff(String(p.from ?? ''), String(p.to ?? ''));
        break;
      case 'addDays':
        result = wasm.add_days_to_date(String(p.from ?? ''), BigInt(Number(p.days ?? 0)));
        break;
      case 'inspectTimestamp':
        result = wasm.inspect_timestamp(String(p.input ?? ''));
        break;
      case 'worldClock':
        result = wasm.world_clock(
          p.unixSeconds !== undefined ? Number(p.unixSeconds) : undefined,
          (p.timezones as string[]) ?? ['UTC'],
        );
        break;
      case 'chmodOctal':
        result = wasm.parse_chmod_octal(String(p.input ?? '755'));
        break;
      case 'chmodSymbolic':
        result = wasm.parse_chmod_symbolic(String(p.input ?? 'rwxr-xr-x'));
        break;
      case 'calculateSubnet':
        result = wasm.calculate_subnet(String(p.cidr ?? '192.168.1.0/24'));
        break;
      case 'parseUserAgent':
        result = wasm.parse_user_agent(String(p.ua ?? ''));
        break;
      case 'checkWcagContrast':
        result = wasm.check_wcag_contrast(String(p.fg ?? '#000000'), String(p.bg ?? '#FFFFFF'));
        break;
      case 'computeAspectRatio':
        result = wasm.compute_aspect_ratio(
          Number(p.width ?? 1920),
          Number(p.height ?? 1080),
          p.diagonalInches !== undefined ? Number(p.diagonalInches) : undefined,
        );
        break;
      case 'computeSplitBill':
        result = wasm.compute_split_bill(p);
        break;
      case 'computePercentageChange':
        result = wasm.compute_percentage_change(Number(p.from ?? 0), Number(p.to ?? 0));
        break;
      case 'formatWifiQr':
        result = wasm.format_wifi_qr(
          String(p.ssid ?? ''),
          String(p.password ?? ''),
          String(p.security ?? 'WPA'),
          Boolean(p.hidden),
        );
        break;
      case 'generateBarcode': {
        const gen = wasm.generate_barcode(String(p.content ?? ''), p.options);
        if (gen.pngBytes?.buffer) transfer.push(gen.pngBytes.buffer);
        result = gen;
        break;
      }
      case 'decodeBarcode': {
        const { bytes } = payload as { bytes: Uint8Array };
        result = wasm.decode_barcode_image(bytes);
        break;
      }
      case 'inspectBinary': {
        const { bytes, minStringLen, maxStrings } = payload as {
          bytes: Uint8Array;
          minStringLen: number;
          maxStrings: number;
        };
        result = wasm.inspect_binary(bytes, minStringLen, maxStrings);
        break;
      }
      default:
        throw { code: 'InvalidInput', message: `Unknown util method: ${method}` };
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
