/* tslint:disable */
/* eslint-disable */

/**
 * Adds (or subtracts) `days` relative to an ISO date (`YYYY-MM-DD`).
 */
export function add_days_to_date(from_ymd: string, days: bigint): string;

/**
 * Computes network address, broadcast, netmask, and host counts for an IPv4/IPv6 CIDR block.
 */
export function calculate_subnet(cidr: string): any;

/**
 * Computes WCAG AA/AAA luminance contrast ratio between two hex colors.
 */
export function check_wcag_contrast(fg: string, bg: string): any;

/**
 * Computes simplified aspect ratio and optional DPI/PPI metrics.
 */
export function compute_aspect_ratio(width: number, height: number, diagonal_inches?: number | null): any;

/**
 * Computes percentage change from `from` to `to`.
 */
export function compute_percentage_change(from: number, to: number): number;

/**
 * Splits a bill with optional tax, tip, and rounding.
 */
export function compute_split_bill(input: any): any;

/**
 * Converts a scalar value between units within a measurement category.
 */
export function convert_unit(category: string, value: number, from: string, to: string): any;

/**
 * Computes elapsed time breakdown between two ISO dates (`YYYY-MM-DD`).
 */
export function date_diff(from_ymd: string, to_ymd: string): any;

/**
 * Decodes a QR code or barcode from an encoded image buffer.
 */
export function decode_barcode_image(bytes: Uint8Array | number[]): any;

/**
 * Evaluates a scientific math expression string.
 */
export function eval_expression(expr: string): number;

/**
 * Formats a `WIFI:` QR payload string with proper escaping.
 */
export function format_wifi_qr(ssid: string, password: string, security: string, hidden: boolean): string;

/**
 * Generates SVG and PNG barcode or QR code output.
 */
export function generate_barcode(content: string, options: any): any;

/**
 * Initializes WASM dev diagnostics when the `dev` feature is enabled.
 */
export function init_wasm(): void;

/**
 * Inspects a binary payload for magic-byte format, Shannon entropy, and printable strings.
 */
export function inspect_binary(bytes: Uint8Array | number[], min_string_len: number, max_strings: number): any;

/**
 * Parses and inspects a Unix or ISO-8601 timestamp.
 */
export function inspect_timestamp(input: string): any;

/**
 * Parses an octal Unix permission mode (e.g. `"0755"`).
 */
export function parse_chmod_octal(input: string): any;

/**
 * Parses a symbolic Unix permission string (e.g. `"rwxr-xr-x"`).
 */
export function parse_chmod_symbolic(input: string): any;

/**
 * Parses browser, OS, and device hints from a User-Agent string.
 */
export function parse_user_agent(ua: string): any;

/**
 * Performs a programmer bitwise operation across integer operands.
 */
export function programmer_bitwise(a: string, op: string, b?: string | null): any;

/**
 * Converts an integer string between binary, octal, decimal, and hexadecimal bases.
 */
export function programmer_convert(input: string): any;

/**
 * Formats a timestamp across the supplied IANA timezones.
 */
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
    readonly inspect_binary: (a: number, b: number, c: number, d: number) => [number, number, number];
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
