//! WebAssembly bindings for `ogun-crypto`.

use js_sys::{Function, Object, Reflect, Uint8Array};
use ogun_common::{BinaryOutput, FnProgress, OgunError, Progress};
use ogun_crypto::{
    EncodingFormat, EncryptionAlgorithm, HashAlgorithm, IdOptions, KeypairOptions,
    PassphraseOptions, PasswordOptions, PinOptions, TotpOptions, decode_bytes as core_decode_bytes,
    decode_jwt as core_decode_jwt, decrypt_bytes as core_decrypt_bytes,
    encode_bytes as core_encode_bytes, encode_data_uri as core_encode_data_uri,
    encrypt_bytes as core_encrypt_bytes, generate_ids as core_generate_ids,
    generate_passphrases as core_generate_passphrases,
    generate_passwords as core_generate_passwords, generate_pins as core_generate_pins,
    generate_ssh_keypair as core_generate_ssh_keypair, generate_totp as core_generate_totp,
    hash_all_bytes as core_hash_all_bytes, hash_bytes as core_hash_bytes,
    inspect_certificates as core_inspect_certs, parse_otpauth_uri as core_parse_otpauth,
    verify_hash as core_verify_hash, verify_jwt_hmac as core_verify_jwt_hmac,
};
use std::str::FromStr;
use wasm_bindgen::prelude::*;

/// Initializes WASM dev diagnostics when the `dev` feature is enabled.
#[wasm_bindgen(start)]
pub fn init_wasm() {
    #[cfg(feature = "dev")]
    console_error_panic_hook::set_once();
}

fn to_js_err(err: &OgunError) -> JsValue {
    serde_wasm_bindgen::to_value(err).unwrap_or_else(|_| JsValue::from_str(&err.to_string()))
}

fn make_progress(callback: Option<Function>) -> FnProgress<impl FnMut(Progress) -> bool> {
    FnProgress(move |p: Progress| {
        let Some(cb) = &callback else {
            return true;
        };
        let total_js = match p.total {
            Some(t) => JsValue::from_f64(t as f64),
            None => JsValue::UNDEFINED,
        };
        match cb.call3(
            &JsValue::NULL,
            &JsValue::from_f64(p.current as f64),
            &total_js,
            &JsValue::from_str(&p.stage),
        ) {
            Ok(val) => !matches!(val.as_bool(), Some(false)),
            Err(_) => true,
        }
    })
}

fn binary_output_to_js(out: &BinaryOutput) -> Result<JsValue, JsValue> {
    let obj = Object::new();
    let bytes = Uint8Array::from(out.bytes.as_slice());
    let stats =
        serde_wasm_bindgen::to_value(&out.stats).map_err(|e| JsValue::from_str(&e.to_string()))?;

    Reflect::set(&obj, &JsValue::from_str("bytes"), &bytes)?;
    Reflect::set(
        &obj,
        &JsValue::from_str("mimeType"),
        &JsValue::from_str(&out.mime_type),
    )?;
    Reflect::set(
        &obj,
        &JsValue::from_str("suggestedExt"),
        &JsValue::from_str(&out.suggested_ext),
    )?;
    Reflect::set(&obj, &JsValue::from_str("stats"), &stats)?;
    Ok(obj.into())
}

/// Computes a single cryptographic digest over `bytes`.
#[wasm_bindgen]
pub fn hash_bytes(
    bytes: &[u8],
    algorithm: &str,
    on_progress: Option<Function>,
) -> Result<JsValue, JsValue> {
    let algo = HashAlgorithm::from_str(algorithm).map_err(|e| to_js_err(&e))?;
    let mut progress = make_progress(on_progress);
    let result = core_hash_bytes(bytes, algo, &mut progress).map_err(|e| to_js_err(&e))?;
    serde_wasm_bindgen::to_value(&result).map_err(|e| JsValue::from_str(&e.to_string()))
}

/// Computes all supported digests over `bytes`.
#[wasm_bindgen]
pub fn hash_all_bytes(bytes: &[u8], on_progress: Option<Function>) -> Result<JsValue, JsValue> {
    let mut progress = make_progress(on_progress);
    let results = core_hash_all_bytes(bytes, &mut progress).map_err(|e| to_js_err(&e))?;
    serde_wasm_bindgen::to_value(&results).map_err(|e| JsValue::from_str(&e.to_string()))
}

/// Verifies `bytes` against an expected hexadecimal digest string.
#[wasm_bindgen]
pub fn verify_hash(
    bytes: &[u8],
    expected_hex: &str,
    algorithm: Option<String>,
    on_progress: Option<Function>,
) -> Result<JsValue, JsValue> {
    let algo = match algorithm {
        Some(a) if !a.trim().is_empty() => {
            Some(HashAlgorithm::from_str(&a).map_err(|e| to_js_err(&e))?)
        }
        _ => None,
    };
    let mut progress = make_progress(on_progress);
    let res =
        core_verify_hash(bytes, expected_hex, algo, &mut progress).map_err(|e| to_js_err(&e))?;
    serde_wasm_bindgen::to_value(&res).map_err(|e| JsValue::from_str(&e.to_string()))
}

/// Generates UUID v4/v7, ULID, or NanoID identifiers.
#[wasm_bindgen]
pub fn generate_ids(options: JsValue) -> Result<JsValue, JsValue> {
    let opts: IdOptions = serde_wasm_bindgen::from_value(options)
        .map_err(|e| to_js_err(&OgunError::InvalidInput(e.to_string())))?;
    let ids = core_generate_ids(&opts).map_err(|e| to_js_err(&e))?;
    serde_wasm_bindgen::to_value(&ids).map_err(|e| JsValue::from_str(&e.to_string()))
}

/// Generates random passwords and entropy statistics.
#[wasm_bindgen]
pub fn generate_passwords(options: JsValue) -> Result<JsValue, JsValue> {
    let opts: PasswordOptions = serde_wasm_bindgen::from_value(options)
        .map_err(|e| to_js_err(&OgunError::InvalidInput(e.to_string())))?;
    let result = core_generate_passwords(&opts).map_err(|e| to_js_err(&e))?;
    serde_wasm_bindgen::to_value(&result).map_err(|e| JsValue::from_str(&e.to_string()))
}

/// Generates Diceware-style passphrases and entropy statistics.
#[wasm_bindgen]
pub fn generate_passphrases(options: JsValue) -> Result<JsValue, JsValue> {
    let opts: PassphraseOptions = serde_wasm_bindgen::from_value(options)
        .map_err(|e| to_js_err(&OgunError::InvalidInput(e.to_string())))?;
    let result = core_generate_passphrases(&opts).map_err(|e| to_js_err(&e))?;
    serde_wasm_bindgen::to_value(&result).map_err(|e| JsValue::from_str(&e.to_string()))
}

/// Generates random numeric PIN codes.
#[wasm_bindgen]
pub fn generate_pins(options: JsValue) -> Result<JsValue, JsValue> {
    let opts: PinOptions = serde_wasm_bindgen::from_value(options)
        .map_err(|e| to_js_err(&OgunError::InvalidInput(e.to_string())))?;
    let result = core_generate_pins(&opts).map_err(|e| to_js_err(&e))?;
    serde_wasm_bindgen::to_value(&result).map_err(|e| JsValue::from_str(&e.to_string()))
}

/// Encodes raw bytes using Base64, Base64URL, Base58, Hex, or URL encoding.
#[wasm_bindgen]
pub fn encode_bytes(bytes: &[u8], format: &str) -> Result<String, JsValue> {
    let fmt = EncodingFormat::from_str(format).map_err(|e| to_js_err(&e))?;
    Ok(core_encode_bytes(bytes, fmt))
}

/// Decodes text encoded with Base64, Base64URL, Base58, Hex, or URL encoding.
#[wasm_bindgen]
pub fn decode_bytes(input: &str, format: &str) -> Result<Uint8Array, JsValue> {
    let fmt = EncodingFormat::from_str(format).map_err(|e| to_js_err(&e))?;
    let bytes = core_decode_bytes(input, fmt).map_err(|e| to_js_err(&e))?;
    Ok(Uint8Array::from(bytes.as_slice()))
}

/// Encodes raw bytes into a `data:` URI with the given MIME type.
#[wasm_bindgen]
pub fn encode_data_uri(bytes: &[u8], mime_type: &str) -> String {
    core_encode_data_uri(bytes, mime_type)
}

/// Decodes a JWT header and payload without verifying the signature.
#[wasm_bindgen]
pub fn decode_jwt(token: &str) -> Result<JsValue, JsValue> {
    let res = core_decode_jwt(token, None).map_err(|e| to_js_err(&e))?;
    serde::Serialize::serialize(&res, &serde_wasm_bindgen::Serializer::json_compatible())
        .map_err(|e| JsValue::from_str(&e.to_string()))
}

/// Verifies an HS256/HS384/HS512 JWT signature using `secret`.
#[wasm_bindgen]
pub fn verify_jwt_hmac(token: &str, secret: &[u8]) -> Result<JsValue, JsValue> {
    let res = core_verify_jwt_hmac(token, secret).map_err(|e| to_js_err(&e))?;
    serde_wasm_bindgen::to_value(&res).map_err(|e| JsValue::from_str(&e.to_string()))
}

/// Encrypts `plaintext` with the requested algorithm and passphrase.
#[wasm_bindgen]
pub fn encrypt_bytes(
    plaintext: &[u8],
    passphrase: &str,
    algorithm: &str,
    on_progress: Option<Function>,
) -> Result<JsValue, JsValue> {
    let algo = EncryptionAlgorithm::from_str(algorithm).map_err(|e| to_js_err(&e))?;
    let mut progress = make_progress(on_progress);
    let out = core_encrypt_bytes(plaintext, passphrase, algo, &mut progress)
        .map_err(|e| to_js_err(&e))?;
    binary_output_to_js(&out)
}

/// Auto-detects the encryption format and decrypts `ciphertext` with `passphrase`.
#[wasm_bindgen]
pub fn decrypt_bytes(
    ciphertext: &[u8],
    passphrase: &str,
    on_progress: Option<Function>,
) -> Result<JsValue, JsValue> {
    let mut progress = make_progress(on_progress);
    let out =
        core_decrypt_bytes(ciphertext, passphrase, &mut progress).map_err(|e| to_js_err(&e))?;
    binary_output_to_js(&out)
}

/// Generates an OpenSSH Ed25519 keypair and SHA-256 fingerprint.
#[wasm_bindgen]
pub fn generate_ssh_keypair(options: JsValue) -> Result<JsValue, JsValue> {
    let opts: KeypairOptions = serde_wasm_bindgen::from_value(options)
        .map_err(|e| to_js_err(&OgunError::InvalidInput(e.to_string())))?;
    let res = core_generate_ssh_keypair(&opts).map_err(|e| to_js_err(&e))?;
    serde_wasm_bindgen::to_value(&res).map_err(|e| JsValue::from_str(&e.to_string()))
}

/// Computes an RFC 6238 TOTP code and countdown metadata at `unix_seconds`.
#[wasm_bindgen]
pub fn generate_totp(options: JsValue, unix_seconds: f64) -> Result<JsValue, JsValue> {
    let opts: TotpOptions = serde_wasm_bindgen::from_value(options)
        .map_err(|e| to_js_err(&OgunError::InvalidInput(e.to_string())))?;
    let res = core_generate_totp(&opts, unix_seconds.max(0.0) as u64).map_err(|e| to_js_err(&e))?;
    serde_wasm_bindgen::to_value(&res).map_err(|e| JsValue::from_str(&e.to_string()))
}

/// Parses an `otpauth://totp/...` or `otpauth://hotp/...` URI into structured fields.
#[wasm_bindgen]
pub fn parse_otpauth_uri(uri: &str) -> Result<JsValue, JsValue> {
    let res = core_parse_otpauth(uri).map_err(|e| to_js_err(&e))?;
    serde_wasm_bindgen::to_value(&res).map_err(|e| JsValue::from_str(&e.to_string()))
}

/// Inspects a PEM certificate chain or DER-encoded X.509 certificate.
#[wasm_bindgen]
pub fn inspect_certificates(input: &[u8], now_unix: Option<f64>) -> Result<JsValue, JsValue> {
    let res = core_inspect_certs(input, now_unix.map(|v| v.max(0.0) as u64))
        .map_err(|e| to_js_err(&e))?;
    serde_wasm_bindgen::to_value(&res).map_err(|e| JsValue::from_str(&e.to_string()))
}
