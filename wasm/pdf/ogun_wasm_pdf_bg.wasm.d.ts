/* tslint:disable */
/* eslint-disable */
export const memory: WebAssembly.Memory;
export const compress_pdf: (a: number, b: number) => [number, number, number];
export const crop_pdf: (a: number, b: number, c: any) => [number, number, number];
export const embed_ocr_text_layer: (a: number, b: number, c: any) => [number, number, number];
export const extract_pdf_images: (a: number, b: number, c: number, d: number) => [number, number, number];
export const images_to_pdf: (a: any, b: number, c: number) => [number, number, number];
export const init_wasm: () => void;
export const inspect_pdf: (a: number, b: number) => [number, number, number];
export const inspect_pdf_metadata: (a: number, b: number) => [number, number, number];
export const merge_pdfs: (a: any) => [number, number, number];
export const nup_pdf: (a: number, b: number, c: number, d: number, e: number) => [number, number, number];
export const organize_pdf: (a: number, b: number, c: any) => [number, number, number];
export const rotate_pdf: (a: number, b: number, c: number) => [number, number, number];
export const split_pdf: (a: number, b: number, c: number, d: number) => [number, number, number];
export const stamp_image_on_pdf: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number) => [number, number, number];
export const stamp_pdf: (a: number, b: number, c: number, d: number, e: number) => [number, number, number];
export const strip_pdf_metadata: (a: number, b: number) => [number, number, number];
export const unlock_pdf: (a: number, b: number, c: number, d: number) => [number, number, number];
export const update_pdf_metadata: (a: number, b: number, c: any) => [number, number, number];
export const __wbindgen_malloc: (a: number, b: number) => number;
export const __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number;
export const __wbindgen_free: (a: number, b: number, c: number) => void;
export const __wbindgen_exn_store: (a: number) => void;
export const __externref_table_alloc: () => number;
export const __wbindgen_externrefs: WebAssembly.Table;
export const __externref_table_dealloc: (a: number) => void;
export const __wbindgen_start: () => void;
