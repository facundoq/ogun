/* tslint:disable */
/* eslint-disable */
export const memory: WebAssembly.Memory;
export const decode_bytes: (a: number, b: number, c: number, d: number) => [number, number, number];
export const decode_jwt: (a: number, b: number) => [number, number, number];
export const decrypt_bytes: (a: number, b: number, c: number, d: number, e: number) => [number, number, number];
export const encode_bytes: (a: number, b: number, c: number, d: number) => [number, number, number, number];
export const encode_data_uri: (a: number, b: number, c: number, d: number) => [number, number];
export const encrypt_bytes: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => [number, number, number];
export const generate_ids: (a: any) => [number, number, number];
export const generate_passphrases: (a: any) => [number, number, number];
export const generate_passwords: (a: any) => [number, number, number];
export const generate_pins: (a: any) => [number, number, number];
export const generate_ssh_keypair: (a: any) => [number, number, number];
export const hash_all_bytes: (a: number, b: number, c: number) => [number, number, number];
export const hash_bytes: (a: number, b: number, c: number, d: number, e: number) => [number, number, number];
export const init_wasm: () => void;
export const verify_hash: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => [number, number, number];
export const verify_jwt_hmac: (a: number, b: number, c: number, d: number) => [number, number, number];
export const __wbindgen_malloc: (a: number, b: number) => number;
export const __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number;
export const __wbindgen_free: (a: number, b: number, c: number) => void;
export const __wbindgen_exn_store: (a: number) => void;
export const __externref_table_alloc: () => number;
export const __wbindgen_externrefs: WebAssembly.Table;
export const __externref_table_dealloc: (a: number) => void;
export const __wbindgen_start: () => void;
