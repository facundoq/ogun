/* tslint:disable */
/* eslint-disable */

export function compress(entries: string[], datas: Uint8Array[]): Uint8Array;

/**
 * Creates a `.zip`, `.tar`, or `.tar.gz` archive from parallel JS arrays of names and byte buffers.
 */
export function create_archive(names: Array<any>, files: Array<any>, format: string): any;

export function decompress(src: Uint8Array, pwd: string, f: Function): void;

/**
 * Extracts a single entry from an archive buffer and returns a binary output object.
 */
export function extract_entry(bytes: Uint8Array | number[], target_path: string, filename_hint?: string | null): any;

/**
 * Initializes WASM dev diagnostics when the `dev` feature is enabled.
 */
export function init_wasm(): void;

/**
 * Inspects an archive buffer and returns its metadata and entry list as a JS value.
 */
export function inspect_archive(bytes: Uint8Array | number[], filename_hint?: string | null): any;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly compress: (a: number, b: number, c: number, d: number) => [number, number, number];
    readonly create_archive: (a: any, b: any, c: number, d: number) => [number, number, number];
    readonly decompress: (a: any, b: number, c: number, d: any) => [number, number];
    readonly extract_entry: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number, number];
    readonly init_wasm: () => void;
    readonly inspect_archive: (a: number, b: number, c: number, d: number) => [number, number, number];
    readonly __wbindgen_malloc: (a: number, b: number) => number;
    readonly __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number;
    readonly __wbindgen_free: (a: number, b: number, c: number) => void;
    readonly __wbindgen_exn_store: (a: number) => void;
    readonly __externref_table_alloc: () => number;
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __externref_drop_slice: (a: number, b: number) => void;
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
