/// <reference lib="webworker" />
import type { BinaryResult } from '../engines/types';
import type { WorkerRequest, WorkerResponse } from './workerPool';

interface WasmCryptoModule {
  default: (moduleOrPath?: string | URL) => Promise<unknown>;
  hash_bytes: (
    bytes: Uint8Array,
    algorithm: string,
    onProgress?: (current: number, total: number | undefined, stage: string) => boolean,
  ) => unknown;
  hash_all_bytes: (
    bytes: Uint8Array,
    onProgress?: (current: number, total: number | undefined, stage: string) => boolean,
  ) => unknown;
  verify_hash: (
    bytes: Uint8Array,
    expectedHex: string,
    algorithm?: string,
    onProgress?: (current: number, total: number | undefined, stage: string) => boolean,
  ) => unknown;
  generate_ids: (options: unknown) => unknown;
  generate_passwords: (options: unknown) => unknown;
  generate_passphrases: (options: unknown) => unknown;
  generate_pins: (options: unknown) => unknown;
  encode_bytes: (bytes: Uint8Array, format: string) => string;
  decode_bytes: (input: string, format: string) => Uint8Array;
  encode_data_uri: (bytes: Uint8Array, mimeType: string) => string;
  decode_jwt: (token: string) => unknown;
  verify_jwt_hmac: (token: string, secret: Uint8Array) => unknown;
  encrypt_bytes: (
    plaintext: Uint8Array,
    passphrase: string,
    algorithm: string,
    onProgress?: (current: number, total: number | undefined, stage: string) => boolean,
  ) => BinaryResult;
  decrypt_bytes: (
    ciphertext: Uint8Array,
    passphrase: string,
    onProgress?: (current: number, total: number | undefined, stage: string) => boolean,
  ) => BinaryResult;
  generate_ssh_keypair: (options: unknown) => unknown;
  generate_totp: (options: unknown, unixSeconds: number) => unknown;
  parse_otpauth_uri: (uri: string) => unknown;
  inspect_certificates: (input: Uint8Array, nowUnix?: number) => unknown;
}

let wasmPromise: Promise<WasmCryptoModule> | null = null;

function loadWasm(): Promise<WasmCryptoModule> {
  if (!wasmPromise) {
    wasmPromise = (async () => {
      const base = `${self.location.origin}${import.meta.env.BASE_URL}`;
      const mod = (await import(
        /* @vite-ignore */ `${base}wasm/crypto/ogun_wasm_crypto.js`
      )) as WasmCryptoModule;
      await mod.default(`${base}wasm/crypto/ogun_wasm_crypto_bg.wasm`);
      return mod;
    })();
  }
  return wasmPromise;
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const { id, method, payload } = event.data;

  const onProgress = (current: number, total: number | undefined, stage: string): boolean => {
    const msg: WorkerResponse = {
      type: 'progress',
      id,
      progress: { current, total, stage },
    };
    self.postMessage(msg);
    return true;
  };

  try {
    const wasm = await loadWasm();
    let result: unknown;
    const transfer: Transferable[] = [];

    switch (method) {
      case 'hashBytes': {
        const { bytes, algorithm } = payload as { bytes: Uint8Array; algorithm: string };
        result = wasm.hash_bytes(bytes, algorithm, onProgress);
        break;
      }
      case 'hashAllBytes': {
        const { bytes } = payload as { bytes: Uint8Array };
        result = wasm.hash_all_bytes(bytes, onProgress);
        break;
      }
      case 'verifyHash': {
        const { bytes, expectedHex, algorithm } = payload as {
          bytes: Uint8Array;
          expectedHex: string;
          algorithm?: string;
        };
        result = wasm.verify_hash(bytes, expectedHex, algorithm, onProgress);
        break;
      }
      case 'generateIds':
        result = wasm.generate_ids(payload);
        break;
      case 'generatePasswords':
        result = wasm.generate_passwords(payload);
        break;
      case 'generatePassphrases':
        result = wasm.generate_passphrases(payload);
        break;
      case 'generatePins':
        result = wasm.generate_pins(payload);
        break;
      case 'encodeBytes': {
        const { bytes, format } = payload as { bytes: Uint8Array; format: string };
        result = wasm.encode_bytes(bytes, format);
        break;
      }
      case 'decodeBytes': {
        const { input, format } = payload as { input: string; format: string };
        const decoded = wasm.decode_bytes(input, format);
        if (decoded?.buffer) transfer.push(decoded.buffer);
        result = decoded;
        break;
      }
      case 'encodeDataUri': {
        const { bytes, mimeType } = payload as { bytes: Uint8Array; mimeType: string };
        result = wasm.encode_data_uri(bytes, mimeType);
        break;
      }
      case 'decodeJwt': {
        const { token } = payload as { token: string };
        result = wasm.decode_jwt(token);
        break;
      }
      case 'verifyJwtHmac': {
        const { token, secret } = payload as { token: string; secret: Uint8Array };
        result = wasm.verify_jwt_hmac(token, secret);
        break;
      }
      case 'encryptBytes': {
        const { bytes, passphrase, algorithm } = payload as {
          bytes: Uint8Array;
          passphrase: string;
          algorithm: string;
        };
        const out = wasm.encrypt_bytes(bytes, passphrase, algorithm, onProgress);
        if (out.stats instanceof Map) out.stats = Object.fromEntries(out.stats.entries());
        if (out.bytes?.buffer) transfer.push(out.bytes.buffer);
        result = out;
        break;
      }
      case 'decryptBytes': {
        const { bytes, passphrase } = payload as { bytes: Uint8Array; passphrase: string };
        const out = wasm.decrypt_bytes(bytes, passphrase, onProgress);
        if (out.stats instanceof Map) out.stats = Object.fromEntries(out.stats.entries());
        if (out.bytes?.buffer) transfer.push(out.bytes.buffer);
        result = out;
        break;
      }
      case 'generateSshKeypair':
        result = wasm.generate_ssh_keypair(payload);
        break;
      case 'generateTotp': {
        const { options, unixSeconds } = payload as { options: unknown; unixSeconds: number };
        result = wasm.generate_totp(options, unixSeconds);
        break;
      }
      case 'parseOtpauthUri': {
        const { uri } = payload as { uri: string };
        result = wasm.parse_otpauth_uri(uri);
        break;
      }
      case 'inspectCertificates': {
        const { bytes, nowUnix } = payload as { bytes: Uint8Array; nowUnix?: number };
        result = wasm.inspect_certificates(bytes, nowUnix);
        break;
      }
      default:
        throw { code: 'InvalidInput', message: `Unknown crypto method: ${method}` };
    }

    const res: WorkerResponse = { type: 'result', id, data: result };
    self.postMessage(res, transfer);
  } catch (err) {
    const error =
      err && typeof err === 'object' && 'code' in err
        ? (err as { code: string; message?: string })
        : { code: 'Processing', message: err instanceof Error ? err.message : String(err) };
    const res: WorkerResponse = { type: 'error', id, error };
    self.postMessage(res);
  }
};
