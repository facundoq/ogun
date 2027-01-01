/* tslint:disable */
/* eslint-disable */

/**
 * Decodes text encoded with Base64, Base64URL, Base58, Hex, or URL encoding.
 */
export function decode_bytes(input: string, format: string): Uint8Array;

/**
 * Decodes a JWT header and payload without verifying the signature.
 */
export function decode_jwt(token: string): any;

/**
 * Auto-detects the encryption format and decrypts `ciphertext` with `passphrase`.
 */
export function decrypt_bytes(ciphertext: Uint8Array | number[], passphrase: string, on_progress?: Function | null): any;

/**
 * Encodes raw bytes using Base64, Base64URL, Base58, Hex, or URL encoding.
 */
export function encode_bytes(bytes: Uint8Array | number[], format: string): string;

/**
 * Encodes raw bytes into a `data:` URI with the given MIME type.
 */
export function encode_data_uri(bytes: Uint8Array | number[], mime_type: string): string;

/**
 * Encrypts `plaintext` with the requested algorithm and passphrase.
 */
export function encrypt_bytes(plaintext: Uint8Array | number[], passphrase: string, algorithm: string, on_progress?: Function | null): any;

/**
 * Generates UUID v4/v7, ULID, or NanoID identifiers.
 */
export function generate_ids(options: any): any;

/**
 * Generates Diceware-style passphrases and entropy statistics.
 */
export function generate_passphrases(options: any): any;

/**
 * Generates random passwords and entropy statistics.
 */
export function generate_passwords(options: any): any;

/**
 * Generates random numeric PIN codes.
 */
export function generate_pins(options: any): any;

/**
 * Generates an OpenSSH Ed25519 keypair and SHA-256 fingerprint.
 */
export function generate_ssh_keypair(options: any): any;

/**
 * Computes an RFC 6238 TOTP code and countdown metadata at `unix_seconds`.
 */
export function generate_totp(options: any, unix_seconds: number): any;

/**
 * Computes all supported digests over `bytes`.
 */
export function hash_all_bytes(bytes: Uint8Array | number[], on_progress?: Function | null): any;

/**
 * Computes a single cryptographic digest over `bytes`.
 */
export function hash_bytes(bytes: Uint8Array | number[], algorithm: string, on_progress?: Function | null): any;

/**
 * Initializes WASM dev diagnostics when the `dev` feature is enabled.
 */
export function init_wasm(): void;

/**
 * Inspects a PEM certificate chain or DER-encoded X.509 certificate.
 */
export function inspect_certificates(input: Uint8Array | number[], now_unix?: number | null): any;

/**
 * Parses an `otpauth://totp/...` or `otpauth://hotp/...` URI into structured fields.
 */
export function parse_otpauth_uri(uri: string): any;

/**
 * Verifies `bytes` against an expected hexadecimal digest string.
 */
export function verify_hash(bytes: Uint8Array | number[], expected_hex: string, algorithm?: string | null, on_progress?: Function | null): any;

/**
 * Verifies an HS256/HS384/HS512 JWT signature using `secret`.
 */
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
    readonly generate_totp: (a: any, b: number) => [number, number, number];
    readonly hash_all_bytes: (a: number, b: number, c: number) => [number, number, number];
    readonly hash_bytes: (a: number, b: number, c: number, d: number, e: number) => [number, number, number];
    readonly init_wasm: () => void;
    readonly inspect_certificates: (a: number, b: number, c: number, d: number) => [number, number, number];
    readonly parse_otpauth_uri: (a: number, b: number) => [number, number, number];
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
