/* tslint:disable */
/* eslint-disable */

export function decode_bytes(input: string, format: string): Uint8Array;

export function decode_jwt(token: string): any;

export function decrypt_bytes(ciphertext: Uint8Array | number[], passphrase: string, on_progress?: Function | null): any;

export function encode_bytes(bytes: Uint8Array | number[], format: string): string;

export function encode_data_uri(bytes: Uint8Array | number[], mime_type: string): string;

export function encrypt_bytes(plaintext: Uint8Array | number[], passphrase: string, algorithm: string, on_progress?: Function | null): any;

export function generate_ids(options: any): any;

export function generate_passphrases(options: any): any;

export function generate_passwords(options: any): any;

export function generate_pins(options: any): any;

export function generate_ssh_keypair(options: any): any;

export function hash_all_bytes(bytes: Uint8Array | number[], on_progress?: Function | null): any;

export function hash_bytes(bytes: Uint8Array | number[], algorithm: string, on_progress?: Function | null): any;

export function init_wasm(): void;

export function verify_hash(bytes: Uint8Array | number[], expected_hex: string, algorithm?: string | null, on_progress?: Function | null): any;

export function verify_jwt_hmac(token: string, secret: Uint8Array | number[]): any;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly decode_bytes: (a: number, b: number, c: number, d: number) => [number, number, number];
    readonly decode_jwt: (a: number, b: number) => [number, number, number];
    readonly decrypt_bytes: (a: number, b: number, c: number, d: number, e: number) => [number, number, number];
    readonly encode_bytes: (a: number, b: number, c: number, d: number) => [number, number, number, number];
    readonly encode_data_uri: (a: number, b: number, c: number, d: number) => [number, number];
    readonly encrypt_bytes: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => [number, number, number];
    readonly generate_ids: (a: any) => [number, number, number];
    readonly generate_passphrases: (a: any) => [number, number, number];
    readonly generate_passwords: (a: any) => [number, number, number];
    readonly generate_pins: (a: any) => [number, number, number];
    readonly generate_ssh_keypair: (a: any) => [number, number, number];
    readonly hash_all_bytes: (a: number, b: number, c: number) => [number, number, number];
    readonly hash_bytes: (a: number, b: number, c: number, d: number, e: number) => [number, number, number];
    readonly init_wasm: () => void;
    readonly verify_hash: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => [number, number, number];
    readonly verify_jwt_hmac: (a: number, b: number, c: number, d: number) => [number, number, number];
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
