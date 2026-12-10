/* tslint:disable */
/* eslint-disable */

export function add_days_to_date(from_ymd: string, days: bigint): string;

export function calculate_subnet(cidr: string): any;

export function check_wcag_contrast(fg: string, bg: string): any;

export function compute_aspect_ratio(width: number, height: number, diagonal_inches?: number | null): any;

export function compute_percentage_change(from: number, to: number): number;

export function compute_split_bill(input: any): any;

export function convert_unit(category: string, value: number, from: string, to: string): any;

export function date_diff(from_ymd: string, to_ymd: string): any;

export function decode_barcode_image(bytes: Uint8Array | number[]): any;

export function eval_expression(expr: string): number;

export function format_wifi_qr(ssid: string, password: string, security: string, hidden: boolean): string;

export function generate_barcode(content: string, options: any): any;

export function init_wasm(): void;

export function inspect_timestamp(input: string): any;

export function parse_chmod_octal(input: string): any;

export function parse_chmod_symbolic(input: string): any;

export function parse_user_agent(ua: string): any;

export function programmer_bitwise(a: string, op: string, b?: string | null): any;

export function programmer_convert(input: string): any;

export function world_clock(unix_seconds: number | null | undefined, timezones: any): any;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly add_days_to_date: (a: number, b: number, c: bigint) => [number, number, number, number];
    readonly calculate_subnet: (a: number, b: number) => [number, number, number];
    readonly check_wcag_contrast: (a: number, b: number, c: number, d: number) => [number, number, number];
    readonly compute_aspect_ratio: (a: number, b: number, c: number, d: number) => [number, number, number];
    readonly compute_percentage_change: (a: number, b: number) => [number, number, number];
    readonly compute_split_bill: (a: any) => [number, number, number];
    readonly convert_unit: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => [number, number, number];
    readonly date_diff: (a: number, b: number, c: number, d: number) => [number, number, number];
    readonly decode_barcode_image: (a: number, b: number) => [number, number, number];
    readonly eval_expression: (a: number, b: number) => [number, number, number];
    readonly format_wifi_qr: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => [number, number];
    readonly generate_barcode: (a: number, b: number, c: any) => [number, number, number];
    readonly init_wasm: () => void;
    readonly inspect_timestamp: (a: number, b: number) => [number, number, number];
    readonly parse_chmod_octal: (a: number, b: number) => [number, number, number];
    readonly parse_chmod_symbolic: (a: number, b: number) => [number, number, number];
    readonly parse_user_agent: (a: number, b: number) => [number, number, number];
    readonly programmer_bitwise: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number, number];
    readonly programmer_convert: (a: number, b: number) => [number, number, number];
    readonly world_clock: (a: number, b: number, c: any) => [number, number, number];
    readonly __wbindgen_malloc: (a: number, b: number) => number;
    readonly __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number;
    readonly __wbindgen_free: (a: number, b: number, c: number) => void;
    readonly __wbindgen_exn_store: (a: number) => void;
    readonly __externref_table_alloc: () => number;
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __externref_table_dealloc: (a: number) => void;
    readonly __wbindgen_start: () => void;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;

/**
 * Instantiates the given `module`, which can either be bytes or
 * a precompiled `WebAssembly.Module`.
 *
 * @param {{ module: SyncInitInput }} module - Passing `SyncInitInput` directly is deprecated.
 *
 * @returns {InitOutput}
 */
export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput;

/**
 * If `module_or_path` is {RequestInfo} or {URL}, makes a request and
 * for everything else, calls `WebAssembly.instantiate` directly.
 *
 * @param {{ module_or_path: InitInput | Promise<InitInput> }} module_or_path - Passing `InitInput` directly is deprecated.
 *
 * @returns {Promise<InitOutput>}
 */
export default function __wbg_init (module_or_path?: { module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>): Promise<InitOutput>;
