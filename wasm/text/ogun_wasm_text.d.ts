/* tslint:disable */
/* eslint-disable */

export function analyze_text(text: string): any;

export function convert_all_cases(text: string): any;

export function convert_case(text: string, style: string): string;

export function csv_to_markdown_table(text: string, delimiter?: string | null): string;

export function diff_texts(left: string, right: string, patience: boolean): any;

export function find_and_replace(text: string, options: any): any;

export function format_markdown_table(text: string): string;

export function format_text(text: string, options: any): string;

export function generate_fake_json(rows: number, seed?: bigint | null): string;

export function generate_lorem(count: number, unit: string): string;

export function init_wasm(): void;

export function inspect_cron(expr: string, count: number, from_iso?: string | null): any;

export function sanitize_filename(text: string): string;

export function sanitize_slug(text: string, separator?: string | null): string;

export function slugify(s: string): string;

export function strip_diacritics(text: string, form: string): string;

export function test_regex(pattern: string, flags: string, text: string, replacement?: string | null): any;

export function transform_lines(text: string, options: any): string;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly analyze_text: (a: number, b: number) => [number, number, number];
    readonly convert_all_cases: (a: number, b: number) => [number, number, number];
    readonly convert_case: (a: number, b: number, c: number, d: number) => [number, number, number, number];
    readonly csv_to_markdown_table: (a: number, b: number, c: number, d: number) => [number, number, number, number];
    readonly diff_texts: (a: number, b: number, c: number, d: number, e: number) => [number, number, number];
    readonly find_and_replace: (a: number, b: number, c: any) => [number, number, number];
    readonly format_markdown_table: (a: number, b: number) => [number, number, number, number];
    readonly format_text: (a: number, b: number, c: any) => [number, number, number, number];
    readonly generate_fake_json: (a: number, b: number, c: bigint) => [number, number];
    readonly generate_lorem: (a: number, b: number, c: number) => [number, number];
    readonly init_wasm: () => void;
    readonly inspect_cron: (a: number, b: number, c: number, d: number, e: number) => [number, number, number];
    readonly sanitize_filename: (a: number, b: number) => [number, number];
    readonly sanitize_slug: (a: number, b: number, c: number, d: number) => [number, number];
    readonly slugify: (a: number, b: number) => [number, number];
    readonly strip_diacritics: (a: number, b: number, c: number, d: number) => [number, number];
    readonly test_regex: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number) => [number, number, number];
    readonly transform_lines: (a: number, b: number, c: any) => [number, number, number, number];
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
