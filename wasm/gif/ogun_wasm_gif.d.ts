/* tslint:disable */
/* eslint-disable */

export function analyze_gif(bytes: Uint8Array | number[]): any;

export function boomerang_gif(bytes: Uint8Array | number[], on_progress?: Function | null): any;

export function change_gif_speed(bytes: Uint8Array | number[], options: any, on_progress?: Function | null): any;

export function decode_gif_frames(bytes: Uint8Array | number[], on_progress?: Function | null): any;

export function edit_gif_frames(bytes: Uint8Array | number[], options: any, on_progress?: Function | null): any;

export function extract_gif_frames_zip(bytes: Uint8Array | number[], on_progress?: Function | null): any;

export function generate_utility_gif(options: any, on_progress?: Function | null): any;

export function gif_to_spritesheet(bytes: Uint8Array | number[], columns: number, on_progress?: Function | null): any;

export function init_wasm(): void;

export function optimize_gif_palette(bytes: Uint8Array | number[], options: any, on_progress?: Function | null): any;

export function process_gif_studio(bytes: Uint8Array | number[], options: any, on_progress?: Function | null): any;

export function reverse_gif(bytes: Uint8Array | number[], on_progress?: Function | null): any;

export function spritesheet_to_gif(bytes: Uint8Array | number[], columns: number, rows: number, delay_cs: number, on_progress?: Function | null): any;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly analyze_gif: (a: number, b: number) => [number, number, number];
    readonly boomerang_gif: (a: number, b: number, c: number) => [number, number, number];
    readonly change_gif_speed: (a: number, b: number, c: any, d: number) => [number, number, number];
    readonly decode_gif_frames: (a: number, b: number, c: number) => [number, number, number];
    readonly edit_gif_frames: (a: number, b: number, c: any, d: number) => [number, number, number];
    readonly extract_gif_frames_zip: (a: number, b: number, c: number) => [number, number, number];
    readonly generate_utility_gif: (a: any, b: number) => [number, number, number];
    readonly gif_to_spritesheet: (a: number, b: number, c: number, d: number) => [number, number, number];
    readonly init_wasm: () => void;
    readonly optimize_gif_palette: (a: number, b: number, c: any, d: number) => [number, number, number];
    readonly process_gif_studio: (a: number, b: number, c: any, d: number) => [number, number, number];
    readonly reverse_gif: (a: number, b: number, c: number) => [number, number, number];
    readonly spritesheet_to_gif: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number, number];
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
