export interface HashFileOptions {
  /** Absolute native file URI/path on device storage */
  path: string;
  /** Hash algorithm: blake3 | sha256 | sha512 | sha1 | md5 */
  algorithm: string;
}

export interface HashFileResult {
  algorithm: string;
  hex: string;
  byteLength: number;
}

export interface EncryptFileOptions {
  inputPath: string;
  outputPath: string;
  passphrase: string;
  /** age | age-armor | aes256gcm */
  algorithm: string;
}

export interface DecryptFileOptions {
  inputPath: string;
  outputPath: string;
  passphrase: string;
}

export interface CompressArchiveOptions {
  inputPaths: string[];
  outputPath: string;
  /** zip | tar | tar.gz */
  format: string;
}

export interface ExtractArchiveOptions {
  archivePath: string;
  entryPath: string;
  outputPath: string;
}

export interface NativeFileOpResult {
  outputPath: string;
  bytesWritten: number;
}

export interface OgunNativePlugin {
  /** Stream-hash a large file on disk without loading it into WKWebView/WebView RAM */
  hashFilePath(options: HashFileOptions): Promise<HashFileResult>;
  /** Encrypt a file disk-to-disk via Rust ogun-crypto */
  encryptFilePath(options: EncryptFileOptions): Promise<NativeFileOpResult>;
  /** Decrypt a file disk-to-disk via Rust ogun-crypto */
  decryptFilePath(options: DecryptFileOptions): Promise<NativeFileOpResult>;
  /** Compress local file paths into an archive disk-to-disk via Rust ogun-archive */
  compressArchivePaths(options: CompressArchiveOptions): Promise<NativeFileOpResult>;
  /** Extract an entry from an archive directly to disk via Rust ogun-archive */
  extractArchivePath(options: ExtractArchiveOptions): Promise<NativeFileOpResult>;
}
