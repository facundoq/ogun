/* tslint:disable */
/* eslint-disable */
export const memory: WebAssembly.Memory;
export const convert_color_hex: (a: number, b: number) => [number, number, number];
export const embed_stego_png: (a: number, b: number, c: number, d: number, e: number) => [number, number, number];
export const extract_image_palette: (a: number, b: number, c: number) => [number, number, number];
export const extract_stego_png: (a: number, b: number) => [number, number, number];
export const generate_favicon_pack: (a: number, b: number, c: number, d: number) => [number, number, number];
export const init_wasm: () => void;
export const inspect_image_metadata: (a: number, b: number) => [number, number, number];
export const process_image: (a: number, b: number, c: any) => [number, number, number];
export const stego_capacity_bytes: (a: number, b: number) => [number, number, number];
export const strip_metadata_lossless: (a: number, b: number) => [number, number, number];
export const __wbindgen_malloc: (a: number, b: number) => number;
export const __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number;
export const __wbindgen_free: (a: number, b: number, c: number) => void;
export const __wbindgen_exn_store: (a: number) => void;
export const __externref_table_alloc: () => number;
export const __wbindgen_externrefs: WebAssembly.Table;
export const __externref_table_dealloc: (a: number) => void;
export const __wbindgen_start: () => void;
