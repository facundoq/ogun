/* tslint:disable */
/* eslint-disable */

/**
 * Converts a hex color string across RGB, HSL, HSV, CMYK, and OKLCH spaces.
 */
export function convert_color_hex(hex: string): any;

/**
 * Embeds a payload into the RGB LSBs of a lossless PNG image.
 */
export function embed_stego_png(bytes: Uint8Array | number[], payload: Uint8Array | number[], encrypted: boolean): any;

/**
 * Extracts up to `count` dominant colors from an image buffer.
 */
export function extract_image_palette(bytes: Uint8Array | number[], count: number): any;

/**
 * Extracts a hidden Ogun RGB-LSB payload from a lossless PNG image.
 */
export function extract_stego_png(bytes: Uint8Array | number[]): any;

/**
 * Generates a ZIP favicon and web app icon pack from a source image.
 */
export function generate_favicon_pack(bytes: Uint8Array | number[], app_name: string): any;

/**
 * Initializes WASM dev diagnostics when the `dev` feature is enabled.
 */
export function init_wasm(): void;

/**
 * Inspects EXIF, PNG text, and header metadata embedded in an image buffer.
 */
export function inspect_image_metadata(bytes: Uint8Array | number[]): any;

/**
 * Processes, converts, resizes, or filters an image buffer according to `options`.
 */
export function process_image(bytes: Uint8Array | number[], options: any): any;

/**
 * Returns the RGB-LSB steganography payload capacity in bytes for an image.
 */
export function stego_capacity_bytes(bytes: Uint8Array | number[]): number;

/**
 * Losslessly strips metadata segments from PNG, JPEG, or WebP images.
 */
export function strip_metadata_lossless(bytes: Uint8Array | number[]): any;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly convert_color_hex: (a: number, b: number) => [number, number, number];
    readonly embed_stego_png: (a: number, b: number, c: number, d: number, e: number) => [number, number, number];
    readonly extract_image_palette: (a: number, b: number, c: number) => [number, number, number];
    readonly extract_stego_png: (a: number, b: number) => [number, number, number];
    readonly generate_favicon_pack: (a: number, b: number, c: number, d: number) => [number, number, number];
    readonly init_wasm: () => void;
    readonly inspect_image_metadata: (a: number, b: number) => [number, number, number];
    readonly process_image: (a: number, b: number, c: any) => [number, number, number];
    readonly stego_capacity_bytes: (a: number, b: number) => [number, number, number];
    readonly strip_metadata_lossless: (a: number, b: number) => [number, number, number];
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
