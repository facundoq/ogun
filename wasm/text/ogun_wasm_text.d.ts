/* tslint:disable */
/* eslint-disable */

/**
 * Computes character, word, line, sentence, and reading-time statistics for `text`.
 */
export function analyze_text(text: string): any;

/**
 * Converts `text` into every supported casing style at once.
 */
export function convert_all_cases(text: string): any;

/**
 * Converts `text` into the requested casing style.
 */
export function convert_case(text: string, style: string): string;

/**
 * Converts delimited CSV/TSV text into a formatted Markdown table.
 */
export function csv_to_markdown_table(text: string, delimiter?: string | null): string;

/**
 * Computes a unified diff and line-level hunks between two texts.
 */
export function diff_texts(left: string, right: string, patience: boolean): any;

/**
 * Runs literal or regex find-and-replace across `text`.
 */
export function find_and_replace(text: string, options: any): any;

/**
 * Aligns and formats an existing Markdown table.
 */
export function format_markdown_table(text: string): string;

/**
 * Formats or minifies JSON, YAML, XML, SQL, or CSS source text.
 */
export function format_text(text: string, options: any): string;

/**
 * Generates deterministic mock JSON rows using an optional seed.
 */
export function generate_fake_json(rows: number, seed?: bigint | null): string;

/**
 * Generates placeholder Lorem Ipsum text.
 */
export function generate_lorem(count: number, unit: string): string;

/**
 * Initializes WASM dev diagnostics when the `dev` feature is enabled.
 */
export function init_wasm(): void;

/**
 * Describes a cron expression and calculates upcoming scheduled runs.
 */
export function inspect_cron(expr: string, count: number, from_iso?: string | null): any;

/**
 * Strips unsafe characters and traversal patterns from a filename string.
 */
export function sanitize_filename(text: string): string;

/**
 * Converts text into a URL-friendly slug.
 */
export function sanitize_slug(text: string, separator?: string | null): string;

export function slugify(s: string): string;

/**
 * Strips diacritics or normalizes Unicode according to `form`.
 */
export function strip_diacritics(text: string, form: string): string;

/**
 * Evaluates a regular expression against `text` with optional replacement.
 */
export function test_regex(pattern: string, flags: string, text: string, replacement?: string | null): any;

/**
 * Applies line-oriented transforms (sorting, deduplication, trimming, numbering).
 */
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
