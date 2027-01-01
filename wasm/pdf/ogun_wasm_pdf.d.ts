/* tslint:disable */
/* eslint-disable */

/**
 * Compresses PDF streams and removes unused objects.
 */
export function compress_pdf(bytes: Uint8Array | number[]): any;

/**
 * Crops every page of a PDF by percentage margins from each edge.
 */
export function crop_pdf(bytes: Uint8Array | number[], margins: any): any;

/**
 * Appends invisible selectable/searchable OCR text layers onto PDF pages.
 */
export function embed_ocr_text_layer(bytes: Uint8Array | number[], page_texts: any): any;

/**
 * Extracts embedded raster images from a PDF into a ZIP archive.
 */
export function extract_pdf_images(bytes: Uint8Array | number[], prefix?: string | null): any;

/**
 * Combines one or more image buffers into a PDF, optionally using explicit per-page dimensions.
 */
export function images_to_pdf(images: Array<any>, fit_page: boolean, page_sizes?: Array<any> | null): any;

/**
 * Initializes WASM dev diagnostics when the `dev` feature is enabled.
 */
export function init_wasm(): void;

/**
 * Inspects a PDF buffer and returns version, page count, encryption status, and page sizes.
 */
export function inspect_pdf(bytes: Uint8Array | number[]): any;

/**
 * Inspects `/Info`, XMP `/Metadata`, JavaScript, attachment, and annotation counts in a PDF.
 */
export function inspect_pdf_metadata(bytes: Uint8Array | number[]): any;

/**
 * Merges multiple PDF byte buffers into a single PDF document.
 */
export function merge_pdfs(files: Array<any>): any;

/**
 * Places `cols * rows` PDF pages onto each output sheet using Form XObjects.
 */
export function nup_pdf(bytes: Uint8Array | number[], cols: number, rows: number, landscape: boolean): any;

/**
 * Reorders, deletes, duplicates, rotates individual pages, or inserts blank A4 pages.
 */
export function organize_pdf(bytes: Uint8Array | number[], ops: any): any;

/**
 * Rotates all pages of a PDF by a multiple of 90 degrees.
 */
export function rotate_pdf(bytes: Uint8Array | number[], degrees: number): any;

/**
 * Extracts pages matching a range expression (e.g. `"1-3,5"`) into a new PDF.
 */
export function split_pdf(bytes: Uint8Array | number[], range: string): any;

/**
 * Places a PNG, JPEG, or WebP image stamp onto a single PDF page at normalized ratios.
 */
export function stamp_image_on_pdf(pdf_bytes: Uint8Array | number[], image_bytes: Uint8Array | number[], page: number, x_ratio: number, y_ratio: number, width_ratio: number): any;

/**
 * Stamps an optional diagonal watermark and/or page numbers onto every page.
 */
export function stamp_pdf(bytes: Uint8Array | number[], watermark: string | null | undefined, page_numbers: boolean): any;

/**
 * Strips `/Info` and catalog XMP `/Metadata` privacy metadata from a PDF.
 */
export function strip_pdf_metadata(bytes: Uint8Array | number[]): any;

/**
 * Removes password protection from an encrypted PDF using the provided password.
 */
export function unlock_pdf(bytes: Uint8Array | number[], password: string): any;

/**
 * Updates selected `/Info` metadata fields and optionally strips catalog XMP `/Metadata`.
 */
export function update_pdf_metadata(bytes: Uint8Array | number[], update: any): any;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly compress_pdf: (a: number, b: number) => [number, number, number];
    readonly crop_pdf: (a: number, b: number, c: any) => [number, number, number];
    readonly embed_ocr_text_layer: (a: number, b: number, c: any) => [number, number, number];
    readonly extract_pdf_images: (a: number, b: number, c: number, d: number) => [number, number, number];
    readonly images_to_pdf: (a: any, b: number, c: number) => [number, number, number];
    readonly init_wasm: () => void;
    readonly inspect_pdf: (a: number, b: number) => [number, number, number];
    readonly inspect_pdf_metadata: (a: number, b: number) => [number, number, number];
    readonly merge_pdfs: (a: any) => [number, number, number];
    readonly nup_pdf: (a: number, b: number, c: number, d: number, e: number) => [number, number, number];
    readonly organize_pdf: (a: number, b: number, c: any) => [number, number, number];
    readonly rotate_pdf: (a: number, b: number, c: number) => [number, number, number];
    readonly split_pdf: (a: number, b: number, c: number, d: number) => [number, number, number];
    readonly stamp_image_on_pdf: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number) => [number, number, number];
    readonly stamp_pdf: (a: number, b: number, c: number, d: number, e: number) => [number, number, number];
    readonly strip_pdf_metadata: (a: number, b: number) => [number, number, number];
    readonly unlock_pdf: (a: number, b: number, c: number, d: number) => [number, number, number];
    readonly update_pdf_metadata: (a: number, b: number, c: any) => [number, number, number];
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
