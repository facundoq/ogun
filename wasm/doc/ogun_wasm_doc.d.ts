/* tslint:disable */
/* eslint-disable */

/**
 * Normalizes, optionally sorts, and optionally deduplicates BibTeX entries.
 */
export function clean_bibtex(input: string, sort: boolean, deduplicate: boolean): any;

/**
 * Converts bibliographic citations between BibTeX, RIS, CSL-JSON, and formatted styles.
 */
export function convert_citations(input: string, from: string, to: string): string;

/**
 * Converts documents between plain text, Markdown, HTML, DOCX, and PDF.
 */
export function convert_document(bytes: Uint8Array | number[], from: string, to: string): any;

/**
 * Converts structured data between JSON, YAML, TOML, CSV, TSV, XML, and XLSX.
 */
export function convert_structured_data(bytes: Uint8Array | number[], from: string, to: string): any;

/**
 * Flattens nested JSON objects/arrays into dot-notation RFC 4180 CSV.
 */
export function flatten_json_to_csv(json_input: string): string;

/**
 * Initializes WASM dev diagnostics when the `dev` feature is enabled.
 */
export function init_wasm(): void;

/**
 * Inspects a spreadsheet or structured table file into a multi-sheet grid model.
 */
export function inspect_workbook(bytes: Uint8Array | number[], filename: string): any;

/**
 * Infers typed code definitions or JSON Schema from a JSON string.
 */
export function json_to_types(json_input: string, target: string, root_name: string): string;

/**
 * Evaluates an RFC 9535 JSONPath query against a JSON string.
 */
export function query_jsonpath(json_input: string, query: string): any;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly clean_bibtex: (a: number, b: number, c: number, d: number) => [number, number, number];
    readonly convert_citations: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number, number, number];
    readonly convert_document: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number, number];
    readonly convert_structured_data: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number, number];
    readonly flatten_json_to_csv: (a: number, b: number) => [number, number, number, number];
    readonly init_wasm: () => void;
    readonly inspect_workbook: (a: number, b: number, c: number, d: number) => [number, number, number];
    readonly json_to_types: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number, number, number];
    readonly query_jsonpath: (a: number, b: number, c: number, d: number) => [number, number, number];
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
