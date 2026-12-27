//! Standalone command-line interface for Ogun Tools.

#![expect(
    clippy::print_stdout,
    clippy::print_stderr,
    reason = "CLI binary writes user output and diagnostics to stdio"
)]

use clap::{Args, Parser, Subcommand, ValueEnum};
use indicatif::{ProgressBar, ProgressDrawTarget, ProgressStyle};
use ogun_archive::{ArchiveFormat, create_archive, extract_entry, inspect_archive};
use ogun_barcode::{
    BarcodeKind, BarcodeOptions, decode_barcode_image, format_wifi_qr_payload, generate_barcode,
};
use ogun_calc::{
    SplitBillInput, calculate_subnet, check_wcag_contrast, compute_aspect_ratio,
    compute_split_bill, convert_unit, date_diff, eval_expression, inspect_binary,
    inspect_timestamp, parse_chmod_octal, parse_chmod_symbolic, programmer_convert, world_clock,
};
use ogun_common::{OgunError, Progress, ProgressSink, Result};
use ogun_crypto::{
    EncodingFormat, EncryptionAlgorithm, HashAlgorithm, IdFormat, IdOptions, KeypairOptions,
    PassphraseOptions, PasswordOptions, PinOptions, TotpAlgorithm, TotpOptions, decode_bytes,
    decode_jwt, decrypt_bytes, encode_bytes, encrypt_bytes, generate_ids, generate_passphrases,
    generate_passwords, generate_pins, generate_ssh_keypair, generate_totp, hash_all_bytes,
    hash_reader, inspect_certificates, verify_hash, verify_jwt_hmac,
};
use ogun_doc::{
    CitationFormat, CodegenTarget, DataFormat, DocumentFormat, clean_bibtex, convert_citations,
    convert_document, convert_structured_data, flatten_json_to_csv, json_to_types, query_jsonpath,
};
use ogun_gif::{
    SpeedOptions, analyze, change_speed, reverse,
    studio::{boomerang, extract_frames_zip, gif_to_spritesheet},
};
use ogun_img::{
    ImageProcessOptions, OutputImageFormat, convert_color_hex, embed_stego_png, extract_stego_png,
    generate_favicon_pack, inspect_image_metadata, process_image, strip_metadata_lossless,
};
use ogun_pdf::{
    PdfCropMargins, PdfImageStampOptions, PdfPageOp, compress_pdf, crop_pdf,
    extract_pdf_images_with_prefix, images_to_pdf, inspect_pdf, inspect_pdf_metadata, merge_pdfs,
    nup_pdf, organize_pdf, rotate_pdf, split_pdf, stamp_image_on_pdf, stamp_pdf,
    strip_pdf_metadata,
};
use ogun_text::{
    CaseStyle, DiffAlgorithm, FindReplaceOptions, FormatLanguage, FormatOptions, LineOptions,
    LineSortMode, LoremUnit, NormalizationForm, analyze_text, convert_text_case,
    csv_to_markdown_table, diff_texts, find_and_replace, format_text, generate_fake_json,
    generate_lorem, inspect_cron, sanitize_slug, strip_diacritics, test_regex, transform_lines,
};
use std::fs::{self, File};
use std::io::{self, BufReader, Read, Write};
use std::path::PathBuf;
use std::process::{Command, ExitCode};
use std::str::FromStr;

#[derive(Parser, Debug)]
#[command(
    name = "ogun",
    version,
    about = "ogun — open-source, 100% local, offline-first developer & media multitool"
)]
struct Cli {
    #[command(subcommand)]
    command: Commands,
}

#[derive(Subcommand, Debug)]
enum Commands {
    /// Cryptographic hashes, IDs, passwords, JWT, encodings, encryption, and SSH keys
    Crypto {
        #[command(subcommand)]
        command: CryptoCommands,
    },
    /// Animated GIF inspection, frame editing, speed, and optimization
    Gif {
        #[command(subcommand)]
        command: GifCommands,
    },
    /// Text stats, case conversion, diff, regex, cron, lines, and formatters
    Text {
        #[command(subcommand)]
        command: TextCommands,
    },
    /// Calculators, units, dates, chmod, CIDR subnets, WCAG contrast, and aspect ratios
    Calc {
        #[command(subcommand)]
        command: CalcCommands,
    },
    /// QR code and 1D/2D barcode generator and scanner
    Barcode {
        #[command(subcommand)]
        command: BarcodeCommands,
    },
    /// Documents, spreadsheets, and academic citations
    Doc {
        #[command(subcommand)]
        command: DocCommands,
    },
    /// Image conversion, compression, resize, EXIF strip, color & favicon packs
    Img {
        #[command(subcommand)]
        command: ImgCommands,
    },
    /// PDF merge, split, rotate, compress, stamp, extract images, and image-to-PDF
    Pdf {
        #[command(subcommand)]
        command: PdfCommands,
    },
    /// Archive inspect, extract, and create (.zip, .tar, .tar.gz, .gz, .7z)
    Archive {
        #[command(subcommand)]
        command: ArchiveCommands,
    },
    /// Video convert, resize/crop, and trim/compress (via native ffmpeg)
    Video {
        #[command(subcommand)]
        command: VideoCommands,
    },
    /// Audio extraction and format conversion (via native ffmpeg)
    Audio {
        #[command(subcommand)]
        command: AudioCommands,
    },
    /// Local optical character recognition (via native tesseract)
    Ocr {
        input: String,
        #[arg(long, default_value = "eng")]
        lang: String,
    },
}

// ── Crypto Subcommands ──

#[derive(Subcommand, Debug)]
enum CryptoCommands {
    /// Compute or verify cryptographic hash/checksum of a file or stdin ('-')
    Hash(CryptoHashArgs),
    /// Generate UUID v4 or UUID v7 identifiers
    Uuid(CryptoUuidArgs),
    /// Generate sortable ULID identifiers
    Ulid(CryptoUlidArgs),
    /// Generate NanoID identifiers
    Nanoid(CryptoNanoidArgs),
    /// Generate cryptographically secure random passwords
    Password(CryptoPasswordArgs),
    /// Generate memorable Diceware-style passphrases
    Passphrase(CryptoPassphraseArgs),
    /// Generate numeric PINs
    Pin {
        #[arg(long, default_value_t = 6)]
        length: usize,
        #[arg(long, default_value_t = 1)]
        count: usize,
    },
    /// Encode input to base64, base64url, base58, hex, or url
    Encode {
        #[arg(default_value = "-")]
        input: String,
        #[arg(long, default_value = "base64")]
        format: String,
    },
    /// Decode input from base64, base64url, base58, hex, or url
    Decode {
        #[arg(default_value = "-")]
        input: String,
        #[arg(long, default_value = "base64")]
        format: String,
        #[arg(short, long, default_value = "-")]
        output: String,
    },
    /// Decode and optionally verify an HMAC-signed JWT offline
    Jwt {
        token: String,
        #[arg(long)]
        secret: Option<String>,
        #[arg(long)]
        json: bool,
    },
    /// Encrypt a file or stdin (Age, AES-256-GCM, XChaCha20-Poly1305, ChaCha20-Poly1305, or OpenSSL AES-256-CBC)
    Encrypt {
        #[arg(default_value = "-")]
        input: String,
        #[arg(long)]
        passphrase: String,
        #[arg(long, default_value = "age-armor")]
        algo: String,
        #[arg(short, long, default_value = "-")]
        output: String,
    },
    /// Decrypt an Age, ogun AEAD (AES-256-GCM / XChaCha20 / ChaCha20), or OpenSSL AES-256-CBC file
    Decrypt {
        #[arg(default_value = "-")]
        input: String,
        #[arg(long)]
        passphrase: String,
        #[arg(short, long, default_value = "-")]
        output: String,
    },
    /// Generate an Ed25519 OpenSSH keypair locally
    Keygen {
        #[arg(long, default_value = "user@ogun.local")]
        comment: String,
        #[arg(long)]
        passphrase: Option<String>,
        #[arg(long)]
        json: bool,
    },
    /// Generate an RFC 6238 TOTP one-time passcode from a Base32 secret
    Totp {
        #[arg(long)]
        secret: String,
        #[arg(long, default_value_t = 6)]
        digits: u32,
        #[arg(long, default_value_t = 30)]
        period: u64,
        #[arg(long, default_value = "sha1")]
        algo: String,
        #[arg(long)]
        json: bool,
    },
    /// Inspect a PEM certificate chain or DER X.509 certificate offline
    Cert {
        #[arg(default_value = "-")]
        input: String,
        #[arg(long)]
        json: bool,
    },
}

#[derive(ValueEnum, Clone, Copy, Debug)]
enum AlgoArg {
    Blake3,
    Sha256,
    Sha512,
    Sha1,
    Md5,
}

impl From<AlgoArg> for HashAlgorithm {
    fn from(value: AlgoArg) -> Self {
        match value {
            AlgoArg::Blake3 => Self::Blake3,
            AlgoArg::Sha256 => Self::Sha256,
            AlgoArg::Sha512 => Self::Sha512,
            AlgoArg::Sha1 => Self::Sha1,
            AlgoArg::Md5 => Self::Md5,
        }
    }
}

#[derive(Args, Debug)]
struct CryptoHashArgs {
    #[arg(default_value = "-")]
    input: String,
    #[arg(long, value_enum, default_value_t = AlgoArg::Blake3)]
    algo: AlgoArg,
    #[arg(long)]
    all: bool,
    #[arg(long)]
    verify: Option<String>,
    #[arg(long)]
    json: bool,
}

#[derive(Args, Debug)]
struct CryptoUuidArgs {
    #[arg(long, default_value_t = 4)]
    version: u8,
    #[arg(long, default_value_t = 1)]
    count: usize,
    #[arg(long)]
    uppercase: bool,
    #[arg(long)]
    json: bool,
}

#[derive(Args, Debug)]
struct CryptoUlidArgs {
    #[arg(long, default_value_t = 1)]
    count: usize,
    #[arg(long, default_value_t = true)]
    uppercase: bool,
    #[arg(long)]
    json: bool,
}

#[derive(Args, Debug)]
struct CryptoNanoidArgs {
    #[arg(long, default_value_t = 21)]
    length: usize,
    #[arg(long)]
    alphabet: Option<String>,
    #[arg(long, default_value_t = 1)]
    count: usize,
    #[arg(long)]
    json: bool,
}

#[derive(Args, Debug)]
struct CryptoPasswordArgs {
    #[arg(long, default_value_t = 24)]
    length: usize,
    #[arg(long, default_value_t = true, action = clap::ArgAction::Set)]
    symbols: bool,
    #[arg(long)]
    no_uppercase: bool,
    #[arg(long)]
    no_lowercase: bool,
    #[arg(long)]
    no_digits: bool,
    #[arg(long)]
    exclude_ambiguous: bool,
    #[arg(long, default_value_t = 1)]
    count: usize,
    #[arg(long)]
    json: bool,
}

#[derive(Args, Debug)]
struct CryptoPassphraseArgs {
    #[arg(long, default_value_t = 6)]
    words: usize,
    #[arg(long, default_value = "-")]
    separator: String,
    #[arg(long)]
    capitalize: bool,
    #[arg(long)]
    include_number: bool,
    #[arg(long, default_value_t = 1)]
    count: usize,
    #[arg(long)]
    json: bool,
}

// ── GIF Subcommands ──

#[derive(Subcommand, Debug)]
enum GifCommands {
    Info {
        input: String,
        #[arg(long)]
        json: bool,
    },
    Reverse {
        input: String,
        #[arg(short, long)]
        output: String,
        #[arg(long)]
        json: bool,
    },
    Speed {
        input: String,
        #[arg(long)]
        factor: Option<f64>,
        #[arg(long)]
        fps: Option<f64>,
        #[arg(long, default_value_t = 2)]
        min_delay_cs: u16,
        #[arg(short, long)]
        output: String,
        #[arg(long)]
        json: bool,
    },
    Boomerang {
        input: String,
        #[arg(short, long)]
        output: String,
    },
    Spritesheet {
        input: String,
        #[arg(long, default_value_t = 4)]
        columns: u32,
        #[arg(short, long)]
        output: String,
    },
    ExtractFrames {
        input: String,
        #[arg(short, long)]
        output: String,
    },
}

// ── Text Subcommands ──

#[derive(Subcommand, Debug)]
enum TextCommands {
    Stats {
        #[arg(default_value = "-")]
        input: String,
        #[arg(long)]
        json: bool,
    },
    Case {
        #[arg(default_value = "-")]
        input: String,
        #[arg(long, default_value = "camel")]
        style: String,
    },
    Diff {
        left: String,
        right: String,
        #[arg(long)]
        patience: bool,
        #[arg(long)]
        json: bool,
    },
    Regex {
        pattern: String,
        #[arg(default_value = "-")]
        input: String,
        #[arg(long, default_value = "g")]
        flags: String,
        #[arg(long)]
        replace: Option<String>,
        #[arg(long)]
        json: bool,
    },
    Cron {
        expression: String,
        #[arg(long, default_value_t = 5)]
        count: usize,
        #[arg(long)]
        json: bool,
    },
    Lines {
        #[arg(default_value = "-")]
        input: String,
        #[arg(long)]
        dedupe: bool,
        #[arg(long)]
        trim: bool,
        #[arg(long)]
        remove_empty: bool,
        #[arg(long, default_value = "none")]
        sort: String,
    },
    Replace {
        #[arg(default_value = "-")]
        input: String,
        #[arg(long)]
        find: String,
        #[arg(long)]
        replace: String,
        #[arg(long)]
        regex: bool,
        #[arg(long)]
        ignore_case: bool,
    },
    Lorem {
        #[arg(long, default_value_t = 3)]
        count: usize,
        #[arg(long, default_value = "paragraphs")]
        unit: String,
    },
    Fake {
        #[arg(long, default_value_t = 5)]
        rows: usize,
        #[arg(long)]
        seed: Option<u64>,
    },
    Slug {
        text: String,
        #[arg(long)]
        separator: Option<String>,
    },
    Diacritics {
        #[arg(default_value = "-")]
        input: String,
    },
    MdTable {
        #[arg(default_value = "-")]
        input: String,
    },
    Fmt {
        #[arg(default_value = "-")]
        input: String,
        #[arg(long, default_value = "json")]
        lang: String,
        #[arg(long)]
        minify: bool,
        #[arg(long, default_value_t = 2)]
        indent: usize,
    },
}

// ── Calc Subcommands ──

#[derive(Subcommand, Debug)]
enum CalcCommands {
    Eval {
        expression: String,
    },
    Prog {
        value: String,
        #[arg(long)]
        json: bool,
    },
    Unit {
        category: String,
        value: f64,
        from: String,
        to: String,
        #[arg(long)]
        json: bool,
    },
    DateDiff {
        from: String,
        to: String,
        #[arg(long)]
        json: bool,
    },
    Timestamp {
        #[arg(default_value = "now")]
        input: String,
        #[arg(long)]
        json: bool,
    },
    WorldClock {
        #[arg(long, num_args = 1.., default_values_t = vec!["UTC".to_string(), "America/New_York".to_string(), "Europe/London".to_string(), "Asia/Tokyo".to_string()])]
        tz: Vec<String>,
        #[arg(long)]
        json: bool,
    },
    Chmod {
        mode: String,
        #[arg(long)]
        json: bool,
    },
    Subnet {
        cidr: String,
        #[arg(long)]
        json: bool,
    },
    Wcag {
        fg: String,
        bg: String,
        #[arg(long)]
        json: bool,
    },
    Aspect {
        width: u32,
        height: u32,
        #[arg(long)]
        diagonal: Option<f64>,
        #[arg(long)]
        json: bool,
    },
    Bill {
        subtotal: f64,
        #[arg(long, default_value_t = 0.0)]
        tax: f64,
        #[arg(long, default_value_t = 15.0)]
        tip: f64,
        #[arg(long, default_value_t = 0.0)]
        discount: f64,
        #[arg(long, default_value_t = 1)]
        people: u32,
        #[arg(long)]
        json: bool,
    },
    /// Inspect binary magic bytes, Shannon entropy, and printable strings
    InspectBin {
        #[arg(default_value = "-")]
        input: String,
        #[arg(long, default_value_t = 4)]
        min_len: usize,
        #[arg(long, default_value_t = 100)]
        max_strings: usize,
        #[arg(long)]
        json: bool,
    },
}

// ── Barcode Subcommands ──

#[derive(Subcommand, Debug)]
enum BarcodeCommands {
    Generate {
        content: String,
        #[arg(long, default_value = "qr")]
        format: String,
        #[arg(long)]
        wifi_pass: Option<String>,
        #[arg(short, long)]
        output: Option<String>,
    },
    Decode {
        input: String,
        #[arg(long)]
        json: bool,
    },
}

// ── Doc Subcommands ──

#[derive(Subcommand, Debug)]
enum DocCommands {
    Data {
        #[arg(default_value = "-")]
        input: String,
        #[arg(long)]
        from: String,
        #[arg(long)]
        to: String,
        #[arg(short, long, default_value = "-")]
        output: String,
    },
    Bibtex {
        #[arg(default_value = "-")]
        input: String,
        #[arg(long, default_value_t = true)]
        sort: bool,
        #[arg(long, default_value_t = true)]
        dedupe: bool,
        #[arg(long)]
        json: bool,
    },
    Cite {
        #[arg(default_value = "-")]
        input: String,
        #[arg(long)]
        from: String,
        #[arg(long)]
        to: String,
    },
    Convert {
        #[arg(default_value = "-")]
        input: String,
        #[arg(long)]
        from: String,
        #[arg(long)]
        to: String,
        #[arg(short, long, default_value = "-")]
        output: String,
    },
    /// Generate typed code definitions or JSON Schema from JSON
    JsonToTypes {
        #[arg(default_value = "-")]
        input: String,
        #[arg(long, default_value = "typescript")]
        to: String,
        #[arg(long, default_value = "Root")]
        name: String,
    },
    /// Query JSON input using an RFC 9535 JSONPath expression
    Jsonpath {
        #[arg(default_value = "-")]
        input: String,
        #[arg(long)]
        query: String,
    },
    /// Flatten nested JSON objects/arrays into dot-notation CSV
    FlattenCsv {
        #[arg(default_value = "-")]
        input: String,
        #[arg(short, long, default_value = "-")]
        output: String,
    },
}

// ── Image Subcommands ──

#[derive(Subcommand, Debug)]
enum ImgCommands {
    Convert {
        input: String,
        #[arg(long, default_value = "png")]
        format: String,
        #[arg(long)]
        width: Option<u32>,
        #[arg(long)]
        height: Option<u32>,
        #[arg(long, default_value_t = 85)]
        quality: u8,
        #[arg(short, long)]
        output: String,
    },
    Metadata {
        input: String,
        #[arg(long)]
        json: bool,
    },
    StripExif {
        input: String,
        #[arg(short, long)]
        output: String,
    },
    FaviconPack {
        input: String,
        #[arg(long, default_value = "ogun App")]
        name: String,
        #[arg(short, long)]
        output: String,
    },
    Color {
        hex: String,
        #[arg(long)]
        json: bool,
    },
    ChromaKey {
        input: String,
        #[arg(long, default_value = "#00FF00")]
        color: String,
        #[arg(long, default_value_t = 55)]
        tolerance: u8,
        #[arg(short, long)]
        output: String,
    },
    /// Hide a secret message inside a lossless PNG using RGB-LSB steganography
    StegoHide {
        input: String,
        #[arg(long)]
        message: String,
        #[arg(short, long)]
        output: String,
    },
    /// Extract a hidden message from an Ogun RGB-LSB PNG image
    StegoReveal { input: String },
}

// ── PDF Subcommands ──

#[derive(Subcommand, Debug)]
enum PdfCommands {
    Info {
        input: String,
        #[arg(long)]
        json: bool,
    },
    Merge {
        #[arg(required = true)]
        inputs: Vec<String>,
        #[arg(short, long)]
        output: String,
    },
    Split {
        input: String,
        #[arg(long)]
        pages: String,
        #[arg(short, long)]
        output: String,
    },
    Rotate {
        input: String,
        #[arg(long, default_value_t = 90)]
        degrees: i64,
        #[arg(short, long)]
        output: String,
    },
    Compress {
        input: String,
        #[arg(short, long)]
        output: String,
    },
    Stamp {
        input: String,
        #[arg(long)]
        watermark: Option<String>,
        #[arg(long)]
        page_numbers: bool,
        #[arg(short, long)]
        output: String,
    },
    ExtractImages {
        input: String,
        #[arg(short, long)]
        output: String,
    },
    FromImages {
        #[arg(required = true)]
        inputs: Vec<String>,
        #[arg(long)]
        fit: bool,
        #[arg(short, long)]
        output: String,
    },
    /// Place a signature or stamp image on a PDF page at a given normalized position
    Sign {
        input: String,
        #[arg(long)]
        image: String,
        #[arg(long, default_value_t = 1)]
        page: u32,
        #[arg(long, default_value_t = 0.65)]
        x: f64,
        #[arg(long, default_value_t = 0.80)]
        y: f64,
        #[arg(long, default_value_t = 0.25)]
        width: f64,
        #[arg(short, long)]
        output: String,
    },
    /// Reorder, delete, duplicate, rotate, or insert blank pages (e.g. "3,1,2r,blank")
    Organize {
        input: String,
        #[arg(long)]
        order: String,
        #[arg(short, long)]
        output: String,
    },
    /// Inspect or strip PDF metadata and privacy indicators
    Metadata {
        input: String,
        #[arg(long)]
        strip: bool,
        #[arg(short, long)]
        output: Option<String>,
        #[arg(long)]
        json: bool,
    },
    /// Crop PDF page margins by percentage
    Crop {
        input: String,
        #[arg(long, default_value_t = 5.0)]
        top: f64,
        #[arg(long, default_value_t = 5.0)]
        right: f64,
        #[arg(long, default_value_t = 5.0)]
        bottom: f64,
        #[arg(long, default_value_t = 5.0)]
        left: f64,
        #[arg(short, long)]
        output: String,
    },
    /// Arrange multiple PDF pages per sheet (e.g. 2x1 or 2x2)
    Nup {
        input: String,
        #[arg(long, default_value = "2x1")]
        grid: String,
        #[arg(long)]
        landscape: bool,
        #[arg(short, long)]
        output: String,
    },
}

// ── Archive Subcommands ──

#[derive(Subcommand, Debug)]
enum ArchiveCommands {
    Inspect {
        input: String,
        #[arg(long)]
        json: bool,
    },
    Extract {
        input: String,
        #[arg(long)]
        entry: String,
        #[arg(short, long)]
        output: String,
    },
    Create {
        #[arg(required = true)]
        inputs: Vec<String>,
        #[arg(long, default_value = "zip")]
        format: String,
        #[arg(short, long)]
        output: String,
    },
}

// ── Video & Audio Subcommands (native ffmpeg integration) ──

#[derive(Subcommand, Debug)]
enum VideoCommands {
    Convert {
        input: String,
        #[arg(short, long)]
        output: String,
    },
    Resize {
        input: String,
        #[arg(long, default_value = "original")]
        aspect: String,
        #[arg(long)]
        width: Option<u32>,
        #[arg(short, long)]
        output: String,
    },
    Trim {
        input: String,
        #[arg(long, default_value_t = 0.0)]
        start: f64,
        #[arg(long)]
        duration: Option<f64>,
        #[arg(long)]
        target_mb: Option<f64>,
        #[arg(short, long)]
        output: String,
    },
}

#[derive(Subcommand, Debug)]
enum AudioCommands {
    Extract {
        input: String,
        #[arg(long, default_value = "mp3")]
        format: String,
        #[arg(short, long)]
        output: String,
    },
}

fn sanitize_local_cli_path(raw: &str) -> Result<String> {
    if raw.trim().is_empty() || raw.contains('\0') {
        return Err(OgunError::InvalidInput(
            "File path must not be empty or contain NUL bytes".to_string(),
        ));
    }
    let lower = raw.to_ascii_lowercase();
    const BLOCKED_SCHEMES: &[&str] = &[
        "http:", "https:", "ftp:", "ftps:", "rtmp:", "rtsp:", "tcp:", "udp:", "concat:",
        "subfile:", "crypto:", "pipe:", "data:", "mmsh:", "mmst:", "file:", "hls:", "sftp:",
        "srt:",
    ];
    if BLOCKED_SCHEMES.iter().any(|s| lower.starts_with(s)) {
        return Err(OgunError::InvalidInput(format!(
            "Only local file paths are allowed (rejected protocol/URI in '{raw}')"
        )));
    }
    if raw.starts_with('-') {
        return Ok(format!("./{raw}"));
    }
    Ok(raw.to_string())
}

fn validate_ocr_lang(lang: &str) -> Result<&str> {
    if lang.is_empty() || lang.len() > 64 || lang.starts_with('-') {
        return Err(OgunError::InvalidInput(format!(
            "Invalid OCR language code '{lang}'"
        )));
    }
    if !lang
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '+' | '-'))
    {
        return Err(OgunError::InvalidInput(format!(
            "Invalid characters in OCR language code '{lang}'"
        )));
    }
    Ok(lang)
}

fn run_external_tool(bin: &str, args: &[String], install_hint: &str) -> Result<String> {
    let out = Command::new(bin).args(args).output().map_err(|e| {
        if e.kind() == io::ErrorKind::NotFound {
            OgunError::Processing(format!("'{bin}' is not installed on PATH. {install_hint}"))
        } else {
            OgunError::Processing(format!("Failed to launch '{bin}': {e}"))
        }
    })?;
    if !out.status.success() {
        let stderr = String::from_utf8_lossy(&out.stderr);
        return Err(OgunError::Processing(format!(
            "'{bin}' exited with status {}: {}",
            out.status,
            stderr.trim()
        )));
    }
    Ok(String::from_utf8_lossy(&out.stdout).into_owned())
}

struct CliProgress {
    bar: ProgressBar,
}

impl CliProgress {
    fn new(quiet: bool) -> Self {
        let bar = if quiet {
            ProgressBar::with_draw_target(None, ProgressDrawTarget::hidden())
        } else {
            let pb = ProgressBar::new_spinner();
            pb.set_draw_target(ProgressDrawTarget::stderr());
            pb.set_style(
                ProgressStyle::with_template(
                    "{spinner:.cyan} [{bar:24.orange/dim}] {pos}/{len} {msg}",
                )
                .unwrap_or_else(|_| ProgressStyle::default_bar())
                .progress_chars("#>-"),
            );
            pb
        };
        Self { bar }
    }

    fn finish(&self) {
        self.bar.finish_and_clear();
    }
}

impl ProgressSink for CliProgress {
    fn report(&mut self, progress: Progress) -> bool {
        if let Some(total) = progress.total {
            self.bar.set_length(total);
        }
        self.bar.set_position(progress.current);
        self.bar.set_message(progress.stage);
        true
    }
}

fn read_all_input(path: &str) -> Result<Vec<u8>> {
    if path == "-" {
        let mut buf = Vec::new();
        io::stdin().read_to_end(&mut buf)?;
        Ok(buf)
    } else {
        Ok(fs::read(path)?)
    }
}

fn read_text_input(path: &str) -> Result<String> {
    let bytes = read_all_input(path)?;
    String::from_utf8(bytes)
        .map_err(|e| OgunError::InvalidInput(format!("Input is not valid UTF-8: {e}")))
}

fn write_all_output(path: &str, bytes: &[u8]) -> Result<()> {
    if path == "-" {
        let mut out = io::stdout().lock();
        out.write_all(bytes)?;
        out.flush()?;
    } else {
        let p = PathBuf::from(path);
        if let Some(parent) = p.parent()
            && !parent.as_os_str().is_empty()
        {
            fs::create_dir_all(parent)?;
        }
        fs::write(&p, bytes)?;
    }
    Ok(())
}

fn run(cli: Cli) -> Result<()> {
    match cli.command {
        Commands::Crypto { command } => match command {
            CryptoCommands::Hash(args) => {
                let mut progress = CliProgress::new(args.json);
                if let Some(expected) = args.verify {
                    let bytes = read_all_input(&args.input)?;
                    let res = verify_hash(&bytes, &expected, None, &mut progress)?;
                    progress.finish();
                    if args.json {
                        print_json(&res)?;
                    } else if res.matched {
                        println!("OK ({})", res.algorithm.map_or("unknown", |a| a.as_str()));
                    } else {
                        return Err(OgunError::InvalidInput("Checksum mismatch".to_string()));
                    }
                } else if args.all {
                    let bytes = read_all_input(&args.input)?;
                    let results = hash_all_bytes(&bytes, &mut progress)?;
                    progress.finish();
                    if args.json {
                        print_json(&results)?;
                    } else {
                        for r in results {
                            println!("{:<8} {}", r.algorithm, r.hex);
                        }
                    }
                } else {
                    let algo: HashAlgorithm = args.algo.into();
                    let result = if args.input == "-" {
                        let stdin = io::stdin();
                        hash_reader(stdin.lock(), algo, None, &mut progress)?
                    } else {
                        let file = File::open(&args.input)?;
                        let len = file.metadata().ok().map(|m| m.len());
                        hash_reader(BufReader::new(file), algo, len, &mut progress)?
                    };
                    progress.finish();
                    if args.json {
                        print_json(&result)?;
                    } else {
                        println!("{}", result.hex);
                    }
                }
            }
            CryptoCommands::Uuid(args) => {
                let format = match args.version {
                    4 => IdFormat::UuidV4,
                    7 => IdFormat::UuidV7,
                    other => {
                        return Err(OgunError::InvalidInput(format!(
                            "Unsupported UUID version '{other}'. Use 4 or 7"
                        )));
                    }
                };
                let ids = generate_ids(&IdOptions {
                    format,
                    count: args.count,
                    uppercase: args.uppercase,
                    ..Default::default()
                })?;
                if args.json {
                    println!(
                        "{}",
                        format_json(&serde_json::json!({
                            "format": format,
                            "count": ids.len(),
                            "ids": ids,
                        }))?
                    );
                } else {
                    for id in ids {
                        println!("{id}");
                    }
                }
            }
            CryptoCommands::Ulid(args) => {
                let ids = generate_ids(&IdOptions {
                    format: IdFormat::Ulid,
                    count: args.count,
                    uppercase: args.uppercase,
                    ..Default::default()
                })?;
                if args.json {
                    println!(
                        "{}",
                        format_json(&serde_json::json!({
                            "format": "ulid",
                            "count": ids.len(),
                            "ids": ids,
                        }))?
                    );
                } else {
                    for id in ids {
                        println!("{id}");
                    }
                }
            }
            CryptoCommands::Nanoid(args) => {
                let ids = generate_ids(&IdOptions {
                    format: IdFormat::NanoId,
                    count: args.count,
                    length: Some(args.length),
                    alphabet: args.alphabet,
                    ..Default::default()
                })?;
                if args.json {
                    print_json(&ids)?;
                } else {
                    for id in ids {
                        println!("{id}");
                    }
                }
            }
            CryptoCommands::Password(args) => {
                let result = generate_passwords(&PasswordOptions {
                    length: args.length,
                    uppercase: !args.no_uppercase,
                    lowercase: !args.no_lowercase,
                    digits: !args.no_digits,
                    symbols: args.symbols,
                    exclude_ambiguous: args.exclude_ambiguous,
                    count: args.count,
                })?;
                if args.json {
                    print_json(&result)?;
                } else {
                    for pw in result.passwords {
                        println!("{pw}");
                    }
                }
            }
            CryptoCommands::Passphrase(args) => {
                let result = generate_passphrases(&PassphraseOptions {
                    words: args.words,
                    separator: args.separator,
                    capitalize: args.capitalize,
                    include_number: args.include_number,
                    count: args.count,
                })?;
                if args.json {
                    print_json(&result)?;
                } else {
                    for pp in result.passphrases {
                        println!("{pp}");
                    }
                }
            }
            CryptoCommands::Pin { length, count } => {
                for pin in generate_pins(&PinOptions { length, count })? {
                    println!("{pin}");
                }
            }
            CryptoCommands::Encode { input, format } => {
                let fmt = EncodingFormat::from_str(&format)?;
                let bytes = read_all_input(&input)?;
                println!("{}", encode_bytes(&bytes, fmt));
            }
            CryptoCommands::Decode {
                input,
                format,
                output,
            } => {
                let fmt = EncodingFormat::from_str(&format)?;
                let text = read_text_input(&input)?;
                let bytes = decode_bytes(&text, fmt)?;
                write_all_output(&output, &bytes)?;
            }
            CryptoCommands::Jwt {
                token,
                secret,
                json,
            } => {
                let decoded = decode_jwt(&token, None)?;
                let verified = match secret {
                    Some(s) => Some(verify_jwt_hmac(&token, s.as_bytes())?),
                    None => None,
                };
                if json {
                    println!(
                        "{}",
                        format_json(&serde_json::json!({
                            "decoded": decoded,
                            "verified": verified,
                        }))?
                    );
                } else {
                    println!("Header: {}", format_json(&decoded.header)?);
                    println!("Payload: {}", format_json(&decoded.payload)?);
                    if let Some(v) = verified {
                        println!("Signature ({}): {}", v.algorithm, v.message);
                    }
                }
            }
            CryptoCommands::Encrypt {
                input,
                passphrase,
                algo,
                output,
            } => {
                let bytes = read_all_input(&input)?;
                let algorithm = EncryptionAlgorithm::from_str(&algo)?;
                let mut progress = CliProgress::new(output == "-");
                let out = encrypt_bytes(&bytes, &passphrase, algorithm, &mut progress)?;
                progress.finish();
                write_all_output(&output, &out.bytes)?;
            }
            CryptoCommands::Decrypt {
                input,
                passphrase,
                output,
            } => {
                let bytes = read_all_input(&input)?;
                let mut progress = CliProgress::new(output == "-");
                let out = decrypt_bytes(&bytes, &passphrase, &mut progress)?;
                progress.finish();
                write_all_output(&output, &out.bytes)?;
            }
            CryptoCommands::Keygen {
                comment,
                passphrase,
                json,
            } => {
                let kp = generate_ssh_keypair(&KeypairOptions {
                    comment,
                    passphrase,
                })?;
                if json {
                    print_json(&kp)?;
                } else {
                    println!("Fingerprint: {}", kp.fingerprint_sha256);
                    println!("\nPublic Key:\n{}", kp.public_key_openssh);
                    println!("\nPrivate Key:\n{}", kp.private_key_openssh);
                }
            }
            CryptoCommands::Totp {
                secret,
                digits,
                period,
                algo,
                json,
            } => {
                let now = std::time::SystemTime::now()
                    .duration_since(std::time::UNIX_EPOCH)
                    .map_or(0, |d| d.as_secs());
                let res = generate_totp(
                    &TotpOptions {
                        secret,
                        digits,
                        period,
                        algorithm: TotpAlgorithm::from_str(&algo)?,
                        issuer: None,
                        account: None,
                    },
                    now,
                )?;
                if json {
                    print_json(&res)?;
                } else {
                    println!("{} ({}s left)", res.code, res.remaining_seconds);
                }
            }
            CryptoCommands::Cert { input, json } => {
                let bytes = read_all_input(&input)?;
                let now = std::time::SystemTime::now()
                    .duration_since(std::time::UNIX_EPOCH)
                    .map(|d| d.as_secs())
                    .ok();
                let certs = inspect_certificates(&bytes, now)?;
                if json {
                    print_json(&certs)?;
                } else {
                    for c in certs {
                        println!(
                            "[{}] {} (Issuer: {}, Expires: {}, Expired: {})",
                            c.index, c.subject, c.issuer, c.not_after, c.is_expired
                        );
                    }
                }
            }
        },
        Commands::Gif { command } => match command {
            GifCommands::Info { input, json } => {
                let bytes = read_all_input(&input)?;
                let meta = analyze(&bytes)?;
                if json {
                    print_json(&meta)?;
                } else {
                    println!(
                        "{}x{} | {} frames | {} ms ({:.2} fps) | {} bytes | transparency: {}",
                        meta.width,
                        meta.height,
                        meta.frame_count,
                        meta.total_duration_ms,
                        meta.average_fps,
                        meta.file_size,
                        meta.has_transparency
                    );
                }
            }
            GifCommands::Reverse {
                input,
                output,
                json,
            } => {
                let bytes = read_all_input(&input)?;
                let mut progress = CliProgress::new(json || output == "-");
                let out = reverse(&bytes, &mut progress)?;
                progress.finish();
                write_all_output(&output, &out.bytes)?;
                if json && output != "-" {
                    print_json(&out)?;
                }
            }
            GifCommands::Speed {
                input,
                factor,
                fps,
                min_delay_cs,
                output,
                json,
            } => {
                let bytes = read_all_input(&input)?;
                let factor = if fps.is_some() {
                    factor
                } else {
                    Some(factor.unwrap_or(1.0))
                };
                let mut progress = CliProgress::new(json || output == "-");
                let out = change_speed(
                    &bytes,
                    SpeedOptions {
                        factor,
                        target_fps: fps,
                        min_delay_cs,
                    },
                    &mut progress,
                )?;
                progress.finish();
                write_all_output(&output, &out.bytes)?;
                if json && output != "-" {
                    print_json(&out)?;
                }
            }
            GifCommands::Boomerang { input, output } => {
                let bytes = read_all_input(&input)?;
                let mut progress = CliProgress::new(output == "-");
                let out = boomerang(&bytes, &mut progress)?;
                progress.finish();
                write_all_output(&output, &out.bytes)?;
            }
            GifCommands::Spritesheet {
                input,
                columns,
                output,
            } => {
                let bytes = read_all_input(&input)?;
                let mut progress = CliProgress::new(output == "-");
                let out = gif_to_spritesheet(&bytes, columns, &mut progress)?;
                progress.finish();
                write_all_output(&output, &out.bytes)?;
            }
            GifCommands::ExtractFrames { input, output } => {
                let bytes = read_all_input(&input)?;
                let mut progress = CliProgress::new(output == "-");
                let out = extract_frames_zip(&bytes, &mut progress)?;
                progress.finish();
                write_all_output(&output, &out.bytes)?;
            }
        },
        Commands::Text { command } => match command {
            TextCommands::Stats { input, json } => {
                let text = read_text_input(&input)?;
                let stats = analyze_text(&text);
                if json {
                    print_json(&stats)?;
                } else {
                    println!(
                        "{} words | {} chars | {} sentences | {} lines | ~{}s read",
                        stats.words,
                        stats.characters,
                        stats.sentences,
                        stats.lines,
                        stats.reading_time_seconds
                    );
                }
            }
            TextCommands::Case { input, style } => {
                let text = read_text_input(&input)?;
                let st = CaseStyle::from_str(&style)?;
                println!("{}", convert_text_case(&text, st));
            }
            TextCommands::Diff {
                left,
                right,
                patience,
                json,
            } => {
                let l = read_text_input(&left)?;
                let r = read_text_input(&right)?;
                let algo = if patience {
                    DiffAlgorithm::Patience
                } else {
                    DiffAlgorithm::Myers
                };
                let res = diff_texts(&l, &r, algo);
                if json {
                    print_json(&res)?;
                } else {
                    print!("{}", res.unified);
                }
            }
            TextCommands::Regex {
                pattern,
                input,
                flags,
                replace,
                json,
            } => {
                let text = read_text_input(&input)?;
                let res = test_regex(&pattern, &flags, &text, replace.as_deref())?;
                if json {
                    print_json(&res)?;
                } else if let Some(rep) = res.replaced {
                    println!("{rep}");
                } else {
                    println!("{} matches", res.match_count);
                    for m in res.matches {
                        println!("[{}..{}] {}", m.start, m.end, m.value);
                    }
                }
            }
            TextCommands::Cron {
                expression,
                count,
                json,
            } => {
                let res = inspect_cron(&expression, count, None)?;
                if json {
                    print_json(&res)?;
                } else {
                    println!("{}", res.description);
                    for run in res.next_runs {
                        println!("  {run}");
                    }
                }
            }
            TextCommands::Lines {
                input,
                dedupe,
                trim,
                remove_empty,
                sort,
            } => {
                let text = read_text_input(&input)?;
                let sort_mode = match sort.to_ascii_lowercase().as_str() {
                    "asc" => LineSortMode::Asc,
                    "desc" => LineSortMode::Desc,
                    "numeric" => LineSortMode::Numeric,
                    "length" => LineSortMode::Length,
                    "reverse" => LineSortMode::Reverse,
                    "shuffle" => LineSortMode::Shuffle,
                    _ => LineSortMode::None,
                };
                println!(
                    "{}",
                    transform_lines(
                        &text,
                        &LineOptions {
                            trim,
                            remove_empty,
                            deduplicate: dedupe,
                            sort: sort_mode,
                            ..Default::default()
                        }
                    )
                );
            }
            TextCommands::Replace {
                input,
                find,
                replace,
                regex,
                ignore_case,
            } => {
                let text = read_text_input(&input)?;
                let res = find_and_replace(
                    &text,
                    &FindReplaceOptions {
                        find,
                        replace,
                        is_regex: regex,
                        case_insensitive: ignore_case,
                    },
                )?;
                print!("{}", res.output);
            }
            TextCommands::Lorem { count, unit } => {
                let u = match unit.to_ascii_lowercase().as_str() {
                    "words" => LoremUnit::Words,
                    "sentences" => LoremUnit::Sentences,
                    _ => LoremUnit::Paragraphs,
                };
                println!("{}", generate_lorem(count, u));
            }
            TextCommands::Fake { rows, seed } => {
                println!("{}", generate_fake_json(rows, seed));
            }
            TextCommands::Slug { text, separator } => {
                println!("{}", sanitize_slug(&text, separator.as_deref()));
            }
            TextCommands::Diacritics { input } => {
                let text = read_text_input(&input)?;
                print!("{}", strip_diacritics(&text, NormalizationForm::Ascii));
            }
            TextCommands::MdTable { input } => {
                let text = read_text_input(&input)?;
                println!("{}", csv_to_markdown_table(&text, b',')?);
            }
            TextCommands::Fmt {
                input,
                lang,
                minify,
                indent,
            } => {
                let text = read_text_input(&input)?;
                let language = FormatLanguage::from_str(&lang)?;
                println!(
                    "{}",
                    format_text(
                        &text,
                        &FormatOptions {
                            language,
                            minify,
                            indent,
                        }
                    )?
                );
            }
        },
        Commands::Calc { command } => match command {
            CalcCommands::Eval { expression } => {
                println!("{}", eval_expression(&expression)?);
            }
            CalcCommands::Prog { value, json } => {
                let res = programmer_convert(&value)?;
                if json {
                    print_json(&res)?;
                } else {
                    println!(
                        "DEC: {}\nHEX: {}\nBIN: {}\nOCT: {}",
                        res.decimal, res.hex, res.binary, res.octal
                    );
                }
            }
            CalcCommands::Unit {
                category,
                value,
                from,
                to,
                json,
            } => {
                let res = convert_unit(&category, value, &from, &to)?;
                if json {
                    print_json(&res)?;
                } else {
                    println!("{} {} = {} {}", res.input, res.from, res.output, res.to);
                }
            }
            CalcCommands::DateDiff { from, to, json } => {
                let res = date_diff(&from, &to)?;
                if json {
                    print_json(&res)?;
                } else {
                    println!(
                        "{} days ({} weeks, {} days)",
                        res.total_days, res.weeks, res.remaining_days
                    );
                }
            }
            CalcCommands::Timestamp { input, json } => {
                let res = inspect_timestamp(&input)?;
                if json {
                    print_json(&res)?;
                } else {
                    println!(
                        "{} | unix={} | week {}",
                        res.iso_utc, res.unix_seconds, res.iso_week
                    );
                }
            }
            CalcCommands::WorldClock { tz, json } => {
                let entries = world_clock(None, &tz)?;
                if json {
                    print_json(&entries)?;
                } else {
                    for e in entries {
                        println!("{:<24} {} ({})", e.timezone, e.formatted, e.offset);
                    }
                }
            }
            CalcCommands::Chmod { mode, json } => {
                let res = if mode.chars().all(|c| ('0'..='7').contains(&c)) {
                    parse_chmod_octal(&mode)?
                } else {
                    parse_chmod_symbolic(&mode)?
                };
                if json {
                    print_json(&res)?;
                } else {
                    println!("{}  {}  ({})", res.octal, res.symbolic, res.command);
                }
            }
            CalcCommands::Subnet { cidr, json } => {
                let res = calculate_subnet(&cidr)?;
                if json {
                    print_json(&res)?;
                } else {
                    println!(
                        "{} | network={} | broadcast={} | range={}..{} | total={}",
                        res.cidr,
                        res.network,
                        res.broadcast,
                        res.first_host,
                        res.last_host,
                        res.total_addresses
                    );
                }
            }
            CalcCommands::Wcag { fg, bg, json } => {
                let res = check_wcag_contrast(&fg, &bg)?;
                if json {
                    print_json(&res)?;
                } else {
                    println!(
                        "Ratio {:.2}:1 | AA: {} | AAA: {}",
                        res.ratio, res.aa_normal, res.aaa_normal
                    );
                }
            }
            CalcCommands::Aspect {
                width,
                height,
                diagonal,
                json,
            } => {
                let res = compute_aspect_ratio(width, height, diagonal)?;
                if json {
                    print_json(&res)?;
                } else {
                    println!(
                        "{}x{} -> {}:{} ({:.3}){}",
                        res.width,
                        res.height,
                        res.ratio_w,
                        res.ratio_h,
                        res.decimal,
                        res.ppi.map(|p| format!(" | {p} PPI")).unwrap_or_default()
                    );
                }
            }
            CalcCommands::Bill {
                subtotal,
                tax,
                tip,
                discount,
                people,
                json,
            } => {
                let res = compute_split_bill(&SplitBillInput {
                    subtotal,
                    tax_percent: tax,
                    tip_percent: tip,
                    discount_percent: discount,
                    people,
                })?;
                if json {
                    print_json(&res)?;
                } else {
                    println!(
                        "Total: {:.2} | Per person: {:.2}",
                        res.grand_total, res.per_person
                    );
                }
            }
            CalcCommands::InspectBin {
                input,
                min_len,
                max_strings,
                json,
            } => {
                let bytes = read_all_input(&input)?;
                let report = inspect_binary(&bytes, min_len, max_strings);
                if json {
                    print_json(&report)?;
                } else {
                    let fmt = report
                        .detected_format
                        .as_ref()
                        .map_or("Unknown", |m| m.format.as_str());
                    println!(
                        "Format: {fmt} | Bytes: {} | Entropy: {:.3} ({}) | Strings: {}",
                        report.byte_length,
                        report.entropy_bits,
                        report.entropy_label,
                        report.strings.len()
                    );
                }
            }
        },
        Commands::Barcode { command } => match command {
            BarcodeCommands::Generate {
                content,
                format,
                wifi_pass,
                output,
            } => {
                let kind = BarcodeKind::from_str(&format)?;
                let payload = match wifi_pass {
                    Some(pass) => format_wifi_qr_payload(&content, &pass, "WPA", false),
                    None => content,
                };
                let generated = generate_barcode(
                    &payload,
                    &BarcodeOptions {
                        format: kind,
                        ..Default::default()
                    },
                )?;
                match output {
                    Some(path) if path.ends_with(".png") => {
                        write_all_output(&path, &generated.png_bytes)?;
                    }
                    Some(path) => write_all_output(&path, generated.svg.as_bytes())?,
                    None => println!("{}", generated.svg),
                }
            }
            BarcodeCommands::Decode { input, json } => {
                let bytes = read_all_input(&input)?;
                let res = decode_barcode_image(&bytes)?;
                if json {
                    print_json(&res)?;
                } else {
                    println!("[{}] {}", res.format, res.text);
                }
            }
        },
        Commands::Doc { command } => match command {
            DocCommands::Data {
                input,
                from,
                to,
                output,
            } => {
                let bytes = read_all_input(&input)?;
                let out = convert_structured_data(
                    &bytes,
                    DataFormat::from_str(&from)?,
                    DataFormat::from_str(&to)?,
                )?;
                write_all_output(&output, &out.bytes)?;
            }
            DocCommands::Bibtex {
                input,
                sort,
                dedupe,
                json,
            } => {
                let text = read_text_input(&input)?;
                let res = clean_bibtex(&text, sort, dedupe)?;
                if json {
                    print_json(&res)?;
                } else {
                    println!("{}", res.formatted);
                }
            }
            DocCommands::Cite { input, from, to } => {
                let text = read_text_input(&input)?;
                let res = convert_citations(
                    &text,
                    CitationFormat::from_str(&from)?,
                    CitationFormat::from_str(&to)?,
                )?;
                println!("{res}");
            }
            DocCommands::Convert {
                input,
                from,
                to,
                output,
            } => {
                let bytes = read_all_input(&input)?;
                let out = convert_document(
                    &bytes,
                    DocumentFormat::from_str(&from)?,
                    DocumentFormat::from_str(&to)?,
                )?;
                write_all_output(&output, &out.bytes)?;
            }
            DocCommands::JsonToTypes { input, to, name } => {
                let text = read_text_input(&input)?;
                let code = json_to_types(&text, CodegenTarget::from_str(&to)?, &name)?;
                println!("{code}");
            }
            DocCommands::Jsonpath { input, query } => {
                let text = read_text_input(&input)?;
                let res = query_jsonpath(&text, &query)?;
                println!("{}", res.matches_json);
            }
            DocCommands::FlattenCsv { input, output } => {
                let text = read_text_input(&input)?;
                let csv = flatten_json_to_csv(&text)?;
                write_all_output(&output, csv.as_bytes())?;
            }
        },
        Commands::Img { command } => match command {
            ImgCommands::Convert {
                input,
                format,
                width,
                height,
                quality,
                output,
            } => {
                let bytes = read_all_input(&input)?;
                let out = process_image(
                    &bytes,
                    &ImageProcessOptions {
                        format: Some(OutputImageFormat::from_str(&format)?),
                        width,
                        height,
                        quality,
                        ..Default::default()
                    },
                )?;
                write_all_output(&output, &out.bytes)?;
            }
            ImgCommands::Metadata { input, json } => {
                let bytes = read_all_input(&input)?;
                let report = inspect_image_metadata(&bytes)?;
                if json {
                    print_json(&report)?;
                } else {
                    println!(
                        "{} {}x{} | {} bytes | metadata chunks: {}",
                        report.format,
                        report.width,
                        report.height,
                        report.file_size,
                        report.metadata_chunks.len()
                    );
                }
            }
            ImgCommands::StripExif { input, output } => {
                let bytes = read_all_input(&input)?;
                let out = strip_metadata_lossless(&bytes)?;
                write_all_output(&output, &out.bytes)?;
            }
            ImgCommands::FaviconPack {
                input,
                name,
                output,
            } => {
                let bytes = read_all_input(&input)?;
                let out = generate_favicon_pack(&bytes, &name)?;
                write_all_output(&output, &out.bytes)?;
            }
            ImgCommands::Color { hex, json } => {
                let res = convert_color_hex(&hex)?;
                if json {
                    print_json(&res)?;
                } else {
                    println!(
                        "{} | rgb({},{},{}) | {} | {} | {}",
                        res.hex, res.rgb[0], res.rgb[1], res.rgb[2], res.hsl, res.cmyk, res.oklch
                    );
                }
            }
            ImgCommands::ChromaKey {
                input,
                color,
                tolerance,
                output,
            } => {
                let bytes = read_all_input(&input)?;
                let out = process_image(
                    &bytes,
                    &ImageProcessOptions {
                        format: Some(OutputImageFormat::Png),
                        chroma_key_hex: Some(color),
                        chroma_tolerance: tolerance,
                        clean_edges: true,
                        ..Default::default()
                    },
                )?;
                write_all_output(&output, &out.bytes)?;
            }
            ImgCommands::StegoHide {
                input,
                message,
                output,
            } => {
                let bytes = read_all_input(&input)?;
                let out = embed_stego_png(&bytes, message.as_bytes(), false)?;
                write_all_output(&output, &out.bytes)?;
            }
            ImgCommands::StegoReveal { input } => {
                let bytes = read_all_input(&input)?;
                let res = extract_stego_png(&bytes)?;
                println!("{}", String::from_utf8_lossy(&res.payload));
            }
        },
        Commands::Pdf { command } => match command {
            PdfCommands::Info { input, json } => {
                let bytes = read_all_input(&input)?;
                let info = inspect_pdf(&bytes)?;
                if json {
                    print_json(&info)?;
                } else {
                    println!(
                        "PDF {} | {} pages | encrypted: {} | {} bytes",
                        info.version, info.page_count, info.encrypted, info.file_size
                    );
                }
            }
            PdfCommands::Merge { inputs, output } => {
                let buffers: Vec<Vec<u8>> = inputs
                    .iter()
                    .map(|p| read_all_input(p))
                    .collect::<Result<Vec<_>>>()?;
                let slices: Vec<&[u8]> = buffers.iter().map(Vec::as_slice).collect();
                let out = merge_pdfs(&slices)?;
                write_all_output(&output, &out.bytes)?;
            }
            PdfCommands::Split {
                input,
                pages,
                output,
            } => {
                let bytes = read_all_input(&input)?;
                let out = split_pdf(&bytes, &pages)?;
                write_all_output(&output, &out.bytes)?;
            }
            PdfCommands::Rotate {
                input,
                degrees,
                output,
            } => {
                let bytes = read_all_input(&input)?;
                let out = rotate_pdf(&bytes, degrees)?;
                write_all_output(&output, &out.bytes)?;
            }
            PdfCommands::Compress { input, output } => {
                let bytes = read_all_input(&input)?;
                let out = compress_pdf(&bytes)?;
                write_all_output(&output, &out.bytes)?;
            }
            PdfCommands::Stamp {
                input,
                watermark,
                page_numbers,
                output,
            } => {
                let bytes = read_all_input(&input)?;
                let out = stamp_pdf(&bytes, watermark.as_deref(), page_numbers)?;
                write_all_output(&output, &out.bytes)?;
            }
            PdfCommands::Sign {
                input,
                image,
                page,
                x,
                y,
                width,
                output,
            } => {
                let pdf_bytes = read_all_input(&input)?;
                let img_bytes = read_all_input(&image)?;
                let opts = PdfImageStampOptions {
                    page,
                    x_ratio: x,
                    y_ratio: y,
                    width_ratio: width,
                };
                let out = stamp_image_on_pdf(&pdf_bytes, &img_bytes, &opts)?;
                write_all_output(&output, &out.bytes)?;
            }
            PdfCommands::Organize {
                input,
                order,
                output,
            } => {
                let pdf_bytes = read_all_input(&input)?;
                let mut ops = Vec::new();
                for token in order.split(',').map(str::trim).filter(|s| !s.is_empty()) {
                    if token.eq_ignore_ascii_case("blank") {
                        ops.push(PdfPageOp {
                            page: None,
                            rotate_deg: 0,
                        });
                    } else {
                        let rot_count =
                            token.chars().filter(|&c| c == 'r' || c == 'R').count() as i64;
                        let digits: String = token.chars().filter(char::is_ascii_digit).collect();
                        let page = digits.parse::<u32>().map_err(|_| {
                            OgunError::InvalidInput(format!("Invalid page token '{token}'"))
                        })?;
                        ops.push(PdfPageOp {
                            page: Some(page),
                            rotate_deg: (rot_count * 90) % 360,
                        });
                    }
                }
                let out = organize_pdf(&pdf_bytes, &ops)?;
                write_all_output(&output, &out.bytes)?;
            }
            PdfCommands::Metadata {
                input,
                strip,
                output,
                json,
            } => {
                let pdf_bytes = read_all_input(&input)?;
                if strip {
                    let target = output.ok_or_else(|| {
                        OgunError::InvalidInput("--output is required with --strip".to_string())
                    })?;
                    let out = strip_pdf_metadata(&pdf_bytes)?;
                    write_all_output(&target, &out.bytes)?;
                } else {
                    let report = inspect_pdf_metadata(&pdf_bytes)?;
                    if json {
                        print_json(&report)?;
                    } else {
                        println!(
                            "Pages: {} | Title: {:?} | Author: {:?} | XMP: {} | JS: {}",
                            report.page_count,
                            report.title,
                            report.author,
                            report.has_xmp_metadata,
                            report.has_javascript
                        );
                    }
                }
            }
            PdfCommands::Crop {
                input,
                top,
                right,
                bottom,
                left,
                output,
            } => {
                let pdf_bytes = read_all_input(&input)?;
                let out = crop_pdf(
                    &pdf_bytes,
                    &PdfCropMargins {
                        top_pct: top,
                        right_pct: right,
                        bottom_pct: bottom,
                        left_pct: left,
                    },
                )?;
                write_all_output(&output, &out.bytes)?;
            }
            PdfCommands::Nup {
                input,
                grid,
                landscape,
                output,
            } => {
                let pdf_bytes = read_all_input(&input)?;
                let (c_str, r_str) = grid
                    .to_ascii_lowercase()
                    .split_once('x')
                    .map(|(a, b)| (a.to_string(), b.to_string()))
                    .ok_or_else(|| {
                        OgunError::InvalidInput(format!(
                            "Invalid grid '{grid}' (use e.g. 2x1 or 2x2)"
                        ))
                    })?;
                let cols = c_str.parse::<u32>().map_err(|_| {
                    OgunError::InvalidInput(format!("Invalid grid columns '{c_str}'"))
                })?;
                let rows = r_str
                    .parse::<u32>()
                    .map_err(|_| OgunError::InvalidInput(format!("Invalid grid rows '{r_str}'")))?;
                let out = nup_pdf(&pdf_bytes, cols, rows, landscape)?;
                write_all_output(&output, &out.bytes)?;
            }
            PdfCommands::ExtractImages { input, output } => {
                let bytes = read_all_input(&input)?;
                let prefix = if input == "-" {
                    None
                } else {
                    std::path::Path::new(&input)
                        .file_stem()
                        .and_then(|s| s.to_str())
                };
                let out = extract_pdf_images_with_prefix(&bytes, prefix)?;
                if out.bytes.is_empty() {
                    eprintln!("No embedded images found in PDF; no ZIP archive created.");
                } else {
                    write_all_output(&output, &out.bytes)?;
                }
            }
            PdfCommands::FromImages {
                inputs,
                fit,
                output,
            } => {
                let buffers: Vec<Vec<u8>> = inputs
                    .iter()
                    .map(|p| read_all_input(p))
                    .collect::<Result<Vec<_>>>()?;
                let slices: Vec<&[u8]> = buffers.iter().map(Vec::as_slice).collect();
                let out = images_to_pdf(&slices, fit)?;
                write_all_output(&output, &out.bytes)?;
            }
        },
        Commands::Archive { command } => match command {
            ArchiveCommands::Inspect { input, json } => {
                let bytes = read_all_input(&input)?;
                let report = inspect_archive(&bytes, Some(&input))?;
                if json {
                    print_json(&report)?;
                } else {
                    println!(
                        "{:?} | {} entries | {} bytes uncompressed",
                        report.format, report.entry_count, report.total_uncompressed_bytes
                    );
                    for e in report.entries {
                        println!("  {:>10}  {}", e.size, e.path);
                    }
                }
            }
            ArchiveCommands::Extract {
                input,
                entry,
                output,
            } => {
                let bytes = read_all_input(&input)?;
                let out = extract_entry(&bytes, &entry, Some(&input))?;
                write_all_output(&output, &out.bytes)?;
            }
            ArchiveCommands::Create {
                inputs,
                format,
                output,
            } => {
                let fmt = ArchiveFormat::from_str(&format)?;
                let mut pairs_owned: Vec<(String, Vec<u8>)> = Vec::new();
                for path in inputs {
                    let data = read_all_input(&path)?;
                    let name = PathBuf::from(&path).file_name().map_or_else(
                        || "file.bin".to_string(),
                        |n| n.to_string_lossy().into_owned(),
                    );
                    pairs_owned.push((name, data));
                }
                let slices: Vec<(&str, &[u8])> = pairs_owned
                    .iter()
                    .map(|(n, b)| (n.as_str(), b.as_slice()))
                    .collect();
                let out = create_archive(&slices, fmt)?;
                write_all_output(&output, &out.bytes)?;
            }
        },
        Commands::Video { command } => {
            let hint = "Install ffmpeg (e.g. `brew install ffmpeg` or `apt install ffmpeg`).";
            match command {
                VideoCommands::Convert { input, output } => {
                    let safe_in = sanitize_local_cli_path(&input)?;
                    let safe_out = sanitize_local_cli_path(&output)?;
                    let args = vec![
                        "-y".into(),
                        "-protocol_whitelist".into(),
                        "file,pipe".into(),
                        "-i".into(),
                        safe_in,
                        safe_out,
                    ];
                    run_external_tool("ffmpeg", &args, hint)?;
                }
                VideoCommands::Resize {
                    input,
                    aspect,
                    width,
                    output,
                } => {
                    let safe_in = sanitize_local_cli_path(&input)?;
                    let safe_out = sanitize_local_cli_path(&output)?;
                    let mut vf = Vec::new();
                    match aspect.as_str() {
                        "1:1" => vf.push("crop='min(iw,ih)':'min(iw,ih)'".to_string()),
                        "9:16" => vf.push("crop='min(iw,ih*9/16)':'min(ih,iw*16/9)'".to_string()),
                        "16:9" => vf.push("crop='min(iw,ih*16/9)':'min(ih,iw*9/16)'".to_string()),
                        _ => {}
                    }
                    if let Some(w) = width {
                        vf.push(format!("scale={w}:-2"));
                    }
                    let mut args = vec![
                        "-y".into(),
                        "-protocol_whitelist".into(),
                        "file,pipe".into(),
                        "-i".into(),
                        safe_in,
                    ];
                    if !vf.is_empty() {
                        args.push("-vf".into());
                        args.push(vf.join(","));
                    }
                    args.push(safe_out);
                    run_external_tool("ffmpeg", &args, hint)?;
                }
                VideoCommands::Trim {
                    input,
                    start,
                    duration,
                    target_mb,
                    output,
                } => {
                    let safe_in = sanitize_local_cli_path(&input)?;
                    let safe_out = sanitize_local_cli_path(&output)?;
                    if !start.is_finite() || start < 0.0 {
                        return Err(OgunError::InvalidInput(
                            "start must be a finite non-negative number".to_string(),
                        ));
                    }
                    if let Some(d) = duration
                        && (!d.is_finite() || d <= 0.0)
                    {
                        return Err(OgunError::InvalidInput(
                            "duration must be a finite positive number".to_string(),
                        ));
                    }
                    if let Some(mb) = target_mb
                        && (!mb.is_finite() || mb <= 0.0)
                    {
                        return Err(OgunError::InvalidInput(
                            "target_mb must be a finite positive number".to_string(),
                        ));
                    }
                    let mut args = vec![
                        "-y".into(),
                        "-protocol_whitelist".into(),
                        "file,pipe".into(),
                    ];
                    if start > 0.0 {
                        args.push("-ss".into());
                        args.push(format!("{start}"));
                    }
                    args.push("-i".into());
                    args.push(safe_in);
                    if let Some(d) = duration {
                        args.push("-t".into());
                        args.push(format!("{d}"));
                    }
                    if let Some(mb) = target_mb {
                        let dur = duration.unwrap_or(15.0).max(1.0);
                        let kbps = ((mb * 8192.0) / dur - 96.0).max(128.0).round() as u32;
                        args.push("-b:v".into());
                        args.push(format!("{kbps}k"));
                    }
                    args.push(safe_out);
                    run_external_tool("ffmpeg", &args, hint)?;
                }
            }
        }
        Commands::Audio { command } => {
            let hint = "Install ffmpeg (e.g. `brew install ffmpeg` or `apt install ffmpeg`).";
            match command {
                AudioCommands::Extract {
                    input,
                    format: _,
                    output,
                } => {
                    let safe_in = sanitize_local_cli_path(&input)?;
                    let safe_out = sanitize_local_cli_path(&output)?;
                    let args = vec![
                        "-y".into(),
                        "-protocol_whitelist".into(),
                        "file,pipe".into(),
                        "-i".into(),
                        safe_in,
                        "-vn".into(),
                        safe_out,
                    ];
                    run_external_tool("ffmpeg", &args, hint)?;
                }
            }
        }
        Commands::Ocr { input, lang } => {
            let hint =
                "Install tesseract (e.g. `brew install tesseract` or `apt install tesseract-ocr`).";
            let safe_in = sanitize_local_cli_path(&input)?;
            let safe_lang = validate_ocr_lang(&lang)?;
            let args = vec![safe_in, "stdout".into(), "-l".into(), safe_lang.into()];
            let text = run_external_tool("tesseract", &args, hint)?;
            print!("{text}");
        }
    }
    Ok(())
}

fn format_json<T: serde::Serialize>(value: &T) -> Result<String> {
    serde_json::to_string_pretty(value)
        .map_err(|e| OgunError::Processing(format!("JSON serialization failed: {e}")))
}

fn print_json<T: serde::Serialize>(value: &T) -> Result<()> {
    println!("{}", format_json(value)?);
    Ok(())
}

fn main() -> ExitCode {
    let cli = Cli::parse();
    match run(cli) {
        Ok(()) => ExitCode::SUCCESS,
        Err(err) => {
            eprintln!("error: {err}");
            ExitCode::FAILURE
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sanitizes_cli_paths_and_ocr_lang() {
        assert_eq!(sanitize_local_cli_path("clip.mp4").unwrap(), "clip.mp4");
        assert_eq!(
            sanitize_local_cli_path(r"C:\videos\clip.mp4").unwrap(),
            r"C:\videos\clip.mp4"
        );
        assert_eq!(sanitize_local_cli_path("-evil.mp4").unwrap(), "./-evil.mp4");
        assert!(sanitize_local_cli_path("https://example.com/v.mp4").is_err());
        assert!(sanitize_local_cli_path("concat:a|b").is_err());
        assert!(sanitize_local_cli_path("pipe:0").is_err());

        assert_eq!(validate_ocr_lang("eng").unwrap(), "eng");
        assert_eq!(validate_ocr_lang("eng+spa").unwrap(), "eng+spa");
        assert_eq!(validate_ocr_lang("chi_sim").unwrap(), "chi_sim");
        assert!(validate_ocr_lang("-c").is_err());
        assert!(validate_ocr_lang("eng;id").is_err());
        assert!(validate_ocr_lang("../eng").is_err());
    }
}
