/* tslint:disable */
/* eslint-disable */

export function compress_pdf(bytes: Uint8Array | number[]): any;

export function extract_pdf_images(bytes: Uint8Array | number[], prefix?: string | null): any;

export function images_to_pdf(images: Array<any>, fit_page: boolean): any;

export function init_wasm(): void;

export function inspect_pdf(bytes: Uint8Array | number[]): any;

export function merge_pdfs(files: Array<any>): any;

export function rotate_pdf(bytes: Uint8Array | number[], degrees: number): any;

export function split_pdf(bytes: Uint8Array | number[], range: string): any;

export function stamp_image_on_pdf(pdf_bytes: Uint8Array | number[], image_bytes: Uint8Array | number[], page: number, x_ratio: number, y_ratio: number, width_ratio: number): any;

export function stamp_pdf(bytes: Uint8Array | number[], watermark: string | null | undefined, page_numbers: boolean): any;

export function unlock_pdf(bytes: Uint8Array | number[], password: string): any;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly compress_pdf: (a: number, b: number) => [number, number, number];
    readonly extract_pdf_images: (a: number, b: number, c: number, d: number) => [number, number, number];
    readonly images_to_pdf: (a: any, b: number) => [number, number, number];
    readonly init_wasm: () => void;
    readonly inspect_pdf: (a: number, b: number) => [number, number, number];
    readonly merge_pdfs: (a: any) => [number, number, number];
    readonly rotate_pdf: (a: number, b: number, c: number) => [number, number, number];
    readonly split_pdf: (a: number, b: number, c: number, d: number) => [number, number, number];
    readonly stamp_image_on_pdf: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number) => [number, number, number];
    readonly stamp_pdf: (a: number, b: number, c: number, d: number, e: number) => [number, number, number];
    readonly unlock_pdf: (a: number, b: number, c: number, d: number) => [number, number, number];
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
