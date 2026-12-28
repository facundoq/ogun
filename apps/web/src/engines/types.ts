export type OgunErrorCode =
  | 'InvalidInput'
  | 'UnsupportedFormat'
  | 'Cancelled'
  | 'Processing'
  | 'Io';

export interface OgunErrorData {
  code: OgunErrorCode;
  message?: string;
}

export class OgunToolError extends Error {
  readonly code: OgunErrorCode;

  constructor(code: OgunErrorCode, message?: string) {
    super(message ?? code);
    this.name = 'OgunToolError';
    this.code = code;
  }

  static fromUnknown(err: unknown): OgunToolError {
    if (err instanceof OgunToolError) return err;
    if (err && typeof err === 'object' && 'code' in err) {
      const e = err as { code?: string; message?: string };
      const code = (e.code ?? 'Processing') as OgunErrorCode;
      return new OgunToolError(code, e.message ?? String(code));
    }
    if (err instanceof Error) {
      return new OgunToolError('Processing', err.message);
    }
    return new OgunToolError('Processing', String(err));
  }
}

export interface ToolProgress {
  current: number;
  total?: number;
  stage: string;
  /** Estimated seconds remaining (`null` while warming up, `0` when finishing) */
  etaSeconds?: number | null;
  /** Elapsed seconds since processing started */
  elapsedSeconds?: number | null;
}

export interface ToolExecutionOptions {
  signal?: AbortSignal;
  onProgress?: (progress: ToolProgress) => void;
}

export interface BinaryResult {
  bytes: Uint8Array;
  mimeType: string;
  suggestedExt: string;
  stats: Record<string, unknown>;
}

// ── Crypto Domain Types ──
export type HashAlgorithm = 'blake3' | 'sha256' | 'sha512' | 'sha1' | 'md5';

export interface HashResult {
  algorithm: HashAlgorithm;
  hex: string;
  bytesProcessed: number;
}

export interface HashVerifyResult {
  matched: boolean;
  algorithm: HashAlgorithm | null;
  expectedHex: string;
  computedHex: string | null;
}

export type IdFormat = 'uuidv4' | 'uuidv7' | 'ulid' | 'nanoid';

export interface IdOptions {
  format: IdFormat;
  count: number;
  uppercase?: boolean;
  length?: number;
  alphabet?: string;
}

export interface PasswordOptions {
  length: number;
  uppercase: boolean;
  lowercase: boolean;
  digits: boolean;
  symbols: boolean;
  excludeAmbiguous?: boolean;
  count?: number;
}

export interface PasswordResult {
  passwords: string[];
  entropyBits: number;
  charsetSize: number;
  strength: 'weak' | 'fair' | 'strong' | 'verystrong';
}

export interface PassphraseOptions {
  words: number;
  separator: string;
  capitalize: boolean;
  includeNumber: boolean;
  count: number;
}

export interface PassphraseResult {
  passphrases: string[];
  entropyBits: number;
  wordlistSize: number;
  strength: 'weak' | 'fair' | 'strong' | 'verystrong';
}

export type EncodingFormat = 'base64' | 'base64url' | 'base58' | 'hex' | 'url';
export type EncryptionAlgorithm =
  | 'age'
  | 'age-armor'
  | 'aes256gcm'
  | 'aes256gcm-armor'
  | 'xchacha20poly1305'
  | 'xchacha20poly1305-armor'
  | 'chacha20poly1305'
  | 'chacha20poly1305-armor'
  | 'openssl-aes256cbc'
  | 'openssl-aes256cbc-base64';

export interface JwtDecodeResult {
  header: Record<string, unknown>;
  payload: Record<string, unknown>;
  signatureB64: string;
  algorithm: string | null;
  issuedAt: number | null;
  notBefore: number | null;
  expiresAt: number | null;
  isExpired: boolean | null;
  expiresInSeconds: number | null;
}

export interface JwtVerifyResult {
  valid: boolean;
  algorithm: string;
  message: string;
}

export interface SshKeypairResult {
  algorithm: string;
  publicKeyOpenssh: string;
  privateKeyOpenssh: string;
  fingerprintSha256: string;
}

export interface CryptoEngine {
  hashBytes(
    bytes: Uint8Array,
    algorithm: HashAlgorithm,
    opts?: ToolExecutionOptions,
  ): Promise<HashResult>;
  hashAllBytes(bytes: Uint8Array, opts?: ToolExecutionOptions): Promise<HashResult[]>;
  verifyHash(
    bytes: Uint8Array,
    expectedHex: string,
    algorithm?: HashAlgorithm,
    opts?: ToolExecutionOptions,
  ): Promise<HashVerifyResult>;
  generateIds(options: IdOptions, opts?: ToolExecutionOptions): Promise<string[]>;
  generatePasswords(options: PasswordOptions, opts?: ToolExecutionOptions): Promise<PasswordResult>;
  generatePassphrases(
    options: PassphraseOptions,
    opts?: ToolExecutionOptions,
  ): Promise<PassphraseResult>;
  generatePins(length: number, count: number, opts?: ToolExecutionOptions): Promise<string[]>;
  encodeBytes(
    bytes: Uint8Array,
    format: EncodingFormat,
    opts?: ToolExecutionOptions,
  ): Promise<string>;
  decodeBytes(
    input: string,
    format: EncodingFormat,
    opts?: ToolExecutionOptions,
  ): Promise<Uint8Array>;
  encodeDataUri(
    bytes: Uint8Array,
    mimeType: string,
    opts?: ToolExecutionOptions,
  ): Promise<string>;
  decodeJwt(token: string, opts?: ToolExecutionOptions): Promise<JwtDecodeResult>;
  verifyJwtHmac(
    token: string,
    secret: Uint8Array,
    opts?: ToolExecutionOptions,
  ): Promise<JwtVerifyResult>;
  encryptBytes(
    bytes: Uint8Array,
    passphrase: string,
    algorithm: EncryptionAlgorithm,
    opts?: ToolExecutionOptions,
  ): Promise<BinaryResult>;
  decryptBytes(
    bytes: Uint8Array,
    passphrase: string,
    opts?: ToolExecutionOptions,
  ): Promise<BinaryResult>;
  generateSshKeypair(
    options: { comment?: string; passphrase?: string },
    opts?: ToolExecutionOptions,
  ): Promise<SshKeypairResult>;
  generateTotp(
    options: TotpOptions,
    unixSeconds: number,
    opts?: ToolExecutionOptions,
  ): Promise<TotpCodeResult>;
  parseOtpauthUri(uri: string, opts?: ToolExecutionOptions): Promise<OtpAuthUri>;
  inspectCertificates(
    bytes: Uint8Array,
    nowUnix?: number,
    opts?: ToolExecutionOptions,
  ): Promise<CertInfo[]>;
}

export type TotpAlgorithm = 'sha1' | 'sha256' | 'sha512';

export interface TotpOptions {
  secret: string;
  digits?: number;
  period?: number;
  algorithm?: TotpAlgorithm;
  issuer?: string;
  account?: string;
}

export interface TotpCodeResult {
  code: string;
  period: number;
  remainingSeconds: number;
  counter: number;
  uri: string;
}

export interface OtpAuthUri {
  kind: string;
  issuer: string | null;
  account: string;
  secret: string;
  algorithm: TotpAlgorithm;
  digits: number;
  period: number;
  counter: number | null;
}

export interface CertInfo {
  index: number;
  version: number;
  serialHex: string;
  subject: string;
  issuer: string;
  notBefore: string;
  notAfter: string;
  notBeforeUnix: number;
  notAfterUnix: number;
  isExpired: boolean;
  isSelfSigned: boolean;
  isCa: boolean;
  sanDns: string[];
  sanIps: string[];
  sanEmails: string[];
  signatureAlgorithm: string;
  publicKeyAlgorithm: string;
  sha256Fingerprint: string;
  sha1Fingerprint: string;
  encoding: string;
}

// ── GIF Domain Types ──
export type GifRepeat = { mode: 'infinite' } | { mode: 'finite'; count: number };

export interface GifFrameInfo {
  index: number;
  delayCs: number;
  delayMs: number;
  left: number;
  top: number;
  width: number;
  height: number;
  disposal: string;
  transparentIndex: number | null;
}

export interface GifMetadata {
  width: number;
  height: number;
  fileSize: number;
  frameCount: number;
  totalDurationMs: number;
  averageFps: number;
  repeat: GifRepeat;
  hasTransparency: boolean;
  globalPalette: string[];
  frames: GifFrameInfo[];
}

export interface DecodedGifFrame {
  width: number;
  height: number;
  delayCs: number;
  rgba: Uint8Array;
}

export interface DecodedGif {
  metadata: GifMetadata;
  frames: DecodedGifFrame[];
}

export interface GifSpeedOptions {
  factor?: number;
  targetFps?: number;
  minDelayCs?: number;
}

export interface GifEngine {
  analyze(bytes: Uint8Array, opts?: ToolExecutionOptions): Promise<GifMetadata>;
  decodeFrames(bytes: Uint8Array, opts?: ToolExecutionOptions): Promise<DecodedGif>;
  reverse(bytes: Uint8Array, opts?: ToolExecutionOptions): Promise<BinaryResult>;
  changeSpeed(
    bytes: Uint8Array,
    options: GifSpeedOptions,
    opts?: ToolExecutionOptions,
  ): Promise<BinaryResult>;
  boomerang(bytes: Uint8Array, opts?: ToolExecutionOptions): Promise<BinaryResult>;
  editFrames(
    bytes: Uint8Array,
    options: Record<string, unknown>,
    opts?: ToolExecutionOptions,
  ): Promise<BinaryResult>;
  extractFramesZip(bytes: Uint8Array, opts?: ToolExecutionOptions): Promise<BinaryResult>;
  toSpritesheet(
    bytes: Uint8Array,
    columns: number,
    opts?: ToolExecutionOptions,
  ): Promise<BinaryResult>;
  fromSpritesheet(
    bytes: Uint8Array,
    columns: number,
    rows: number,
    delayCs: number,
    opts?: ToolExecutionOptions,
  ): Promise<BinaryResult>;
  optimizePalette(
    bytes: Uint8Array,
    options: Record<string, unknown>,
    opts?: ToolExecutionOptions,
  ): Promise<BinaryResult>;
  processStudio(
    bytes: Uint8Array,
    options: Record<string, unknown>,
    opts?: ToolExecutionOptions,
  ): Promise<BinaryResult>;
  generateUtility(
    options: Record<string, unknown>,
    opts?: ToolExecutionOptions,
  ): Promise<BinaryResult>;
}

export interface ColorModels {
  hex: string;
  rgb: [number, number, number];
  hsl: string;
  cmyk: string;
  oklch: string;
}

export interface ImageMetadataReport {
  format: string;
  width: number;
  height: number;
  fileSize: number;
  metadataChunks: string[];
  hasExifOrTextMetadata: boolean;
}

export interface PdfPageSize {
  width: number;
  height: number;
}

export interface PdfInfo {
  version: string;
  pageCount: number;
  encrypted: boolean;
  fileSize: number;
  pageSizes?: PdfPageSize[];
}

export interface PdfImageStampOptions {
  page: number;
  xRatio: number;
  yRatio: number;
  widthRatio: number;
}

export interface PdfPageOp {
  page: number | null;
  rotateDeg?: number;
}

export interface PdfMetadataReport {
  title: string | null;
  author: string | null;
  subject: string | null;
  keywords: string | null;
  creator: string | null;
  producer: string | null;
  creationDate: string | null;
  modDate: string | null;
  hasXmpMetadata: boolean;
  hasJavascript: boolean;
  embeddedFileCount: number;
  annotationCount: number;
  pageCount: number;
  encrypted: boolean;
}

export interface PdfMetadataUpdate {
  title?: string;
  author?: string;
  subject?: string;
  keywords?: string;
  creator?: string;
  producer?: string;
  stripXmp?: boolean;
}

export interface PdfCropMargins {
  topPct: number;
  rightPct: number;
  bottomPct: number;
  leftPct: number;
}

export interface StegoExtractResult {
  payload: Uint8Array;
  encrypted: boolean;
  capacityBytes: number;
}

export interface MagicSignature {
  format: string;
  mime: string;
  extension: string;
  description: string;
}

export interface BinaryInspectReport {
  byteLength: number;
  entropyBits: number;
  entropyLabel: string;
  detectedFormat: MagicSignature | null;
  printableRatio: number;
  nullByteCount: number;
  strings: string[];
}

export interface JsonPathResult {
  matchesJson: string;
  matchCount: number;
}

export type WorkbookCellKind = 'empty' | 'text' | 'number' | 'bool' | 'date' | 'error';

export interface WorkbookCellView {
  display: string;
  kind: WorkbookCellKind;
  numeric?: number;
  formula?: string;
}

export interface WorkbookMergedRegion {
  startRow: number;
  startCol: number;
  endRow: number;
  endCol: number;
}

export interface WorkbookSheetView {
  name: string;
  rowCount: number;
  colCount: number;
  rows: WorkbookCellView[][];
  mergedRegions: WorkbookMergedRegion[];
  truncated: boolean;
}

export interface WorkbookView {
  format: string;
  formatLabel: string;
  sheets: WorkbookSheetView[];
  totalSheets: number;
  sheetNames: string[];
  truncated: boolean;
}

export type CodegenTarget =
  | 'typescript'
  | 'zod'
  | 'rust'
  | 'go'
  | 'python'
  | 'json-schema';

export interface ArchiveEntryInfo {
  path: string;
  size: number;
  compressedSize: number | null;
  isDir: boolean;
}

export interface ArchiveReport {
  format: string;
  entryCount: number;
  totalUncompressedBytes: number;
  archiveBytes: number;
  entries: ArchiveEntryInfo[];
}

// ── Text Domain Types ──
export interface TextStats {
  characters: number;
  charactersNoSpaces: number;
  graphemes: number;
  words: number;
  sentences: number;
  paragraphs: number;
  lines: number;
  bytes: number;
  readingTimeSeconds: number;
  speakingTimeSeconds: number;
}

export interface DiffLine {
  tag: 'insert' | 'delete' | 'equal';
  leftLine: number | null;
  rightLine: number | null;
  text: string;
}

export interface DiffResult {
  unified: string;
  lines: DiffLine[];
  insertions: number;
  deletions: number;
  equal: number;
}

export interface RegexMatch {
  value: string;
  start: number;
  end: number;
  captures: { index: number; name: string | null; value: string; start: number; end: number }[];
}

export interface RegexResult {
  matchCount: number;
  matches: RegexMatch[];
  replaced: string | null;
  explanation: string[];
}

export interface CronResult {
  expression: string;
  description: string;
  nextRuns: string[];
}

export interface LineOptions {
  trim?: boolean;
  removeEmpty?: boolean;
  deduplicate?: boolean;
  caseInsensitiveDedupe?: boolean;
  sort?: 'none' | 'asc' | 'desc' | 'numeric' | 'length' | 'reverse' | 'shuffle';
  numberLines?: boolean;
}

export interface FindReplaceResult {
  output: string;
  replacements: number;
}

// ── Calc & Barcode Types ──
export interface ProgrammerBases {
  decimal: string;
  unsigned: string;
  hex: string;
  binary: string;
  octal: string;
}

export interface UnitConversionResult {
  category: string;
  from: string;
  to: string;
  input: number;
  output: number;
}

export interface DateDiffResult {
  from: string;
  to: string;
  totalDays: number;
  weeks: number;
  remainingDays: number;
  hours: number;
  fromIsoWeek: number;
  toIsoWeek: number;
}

export interface TimestampInfo {
  unixSeconds: number;
  unixMillis: number;
  isoUtc: string;
  rfc2822: string;
  isoWeek: number;
  weekday: string;
}

export interface WorldClockEntry {
  timezone: string;
  formatted: string;
  iso: string;
  offset: string;
}

export interface ChmodResult {
  octal: string;
  symbolic: string;
  command: string;
  setuid: boolean;
  setgid: boolean;
  sticky: boolean;
  owner: { read: boolean; write: boolean; execute: boolean };
  group: { read: boolean; write: boolean; execute: boolean };
  other: { read: boolean; write: boolean; execute: boolean };
}

export interface SubnetInfo {
  cidr: string;
  version: string;
  address: string;
  network: string;
  broadcast: string;
  netmask: string;
  hostmask: string;
  prefixLen: number;
  firstHost: string;
  lastHost: string;
  totalAddresses: string;
}

export interface UserAgentInfo {
  raw: string;
  browser: string;
  os: string;
  deviceType: string;
}

export interface ContrastResult {
  foreground: string;
  background: string;
  ratio: number;
  aaNormal: boolean;
  aaLarge: boolean;
  aaaNormal: boolean;
  aaaLarge: boolean;
}

export interface AspectRatioResult {
  width: number;
  height: number;
  ratioW: number;
  ratioH: number;
  decimal: number;
  ppi: number | null;
}

export interface SplitBillResult {
  discountedSubtotal: number;
  taxAmount: number;
  tipAmount: number;
  grandTotal: number;
  perPerson: number;
}

export interface BarcodeGenerated {
  svg: string;
  pngBytes: Uint8Array;
  width: number;
  height: number;
}

export interface DecodedBarcode {
  text: string;
  format: string;
}

export interface BibtexCleanResult {
  formatted: string;
  entryCount: number;
  duplicatesRemoved: number;
  issues: { key: string; severity: string; message: string }[];
}
