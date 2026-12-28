import { cloneBufferForTransfer, DomainWorkerClient } from '../workers/workerPool';
import type {
  ArchiveReport,
  AspectRatioResult,
  BarcodeGenerated,
  BibtexCleanResult,
  BinaryInspectReport,
  BinaryResult,
  CertInfo,
  ChmodResult,
  CodegenTarget,
  ColorModels,
  ContrastResult,
  CronResult,
  CryptoEngine,
  DateDiffResult,
  DecodedBarcode,
  DecodedGif,
  DiffResult,
  EncodingFormat,
  EncryptionAlgorithm,
  FindReplaceResult,
  GifEngine,
  GifMetadata,
  GifSpeedOptions,
  HashResult,
  HashVerifyResult,
  IdOptions,
  ImageMetadataReport,
  JsonPathResult,
  JwtDecodeResult,
  JwtVerifyResult,
  LineOptions,
  OtpAuthUri,
  PassphraseOptions,
  PassphraseResult,
  PasswordOptions,
  PasswordResult,
  PdfCropMargins,
  PdfInfo,
  PdfMetadataReport,
  PdfMetadataUpdate,
  PdfPageOp,
  ProgrammerBases,
  RegexResult,
  SplitBillResult,
  SshKeypairResult,
  StegoExtractResult,
  SubnetInfo,
  TextStats,
  TimestampInfo,
  ToolExecutionOptions,
  TotpCodeResult,
  TotpOptions,
  UnitConversionResult,
  UserAgentInfo,
  WorkbookView,
  WorldClockEntry,
} from './types';

const cryptoClient = new DomainWorkerClient(
  () => new Worker(new URL('../workers/crypto.worker.ts', import.meta.url), { type: 'module' }),
);

const gifClient = new DomainWorkerClient(
  () => new Worker(new URL('../workers/gif.worker.ts', import.meta.url), { type: 'module' }),
);

const textClient = new DomainWorkerClient(
  () => new Worker(new URL('../workers/text.worker.ts', import.meta.url), { type: 'module' }),
);

const utilClient = new DomainWorkerClient(
  () => new Worker(new URL('../workers/util.worker.ts', import.meta.url), { type: 'module' }),
);

const docClient = new DomainWorkerClient(
  () => new Worker(new URL('../workers/doc.worker.ts', import.meta.url), { type: 'module' }),
);

const jsFmtClient = new DomainWorkerClient(
  () =>
    new Worker(new URL('../workers/jsFormatter.worker.ts', import.meta.url), { type: 'module' }),
);

const imgClient = new DomainWorkerClient(
  () => new Worker(new URL('../workers/img.worker.ts', import.meta.url), { type: 'module' }),
);

const pdfClient = new DomainWorkerClient(
  () => new Worker(new URL('../workers/pdf.worker.ts', import.meta.url), { type: 'module' }),
);

const archiveClient = new DomainWorkerClient(
  () => new Worker(new URL('../workers/archive.worker.ts', import.meta.url), { type: 'module' }),
);

export const cryptoEngine: CryptoEngine = {
  hashBytes(bytes, algorithm, opts) {
    const { bytes: copy, transfer } = cloneBufferForTransfer(bytes);
    return cryptoClient.call<HashResult>('hashBytes', { bytes: copy, algorithm }, transfer, opts);
  },
  hashAllBytes(bytes, opts) {
    const { bytes: copy, transfer } = cloneBufferForTransfer(bytes);
    return cryptoClient.call<HashResult[]>('hashAllBytes', { bytes: copy }, transfer, opts);
  },
  verifyHash(bytes, expectedHex, algorithm, opts) {
    const { bytes: copy, transfer } = cloneBufferForTransfer(bytes);
    return cryptoClient.call<HashVerifyResult>(
      'verifyHash',
      { bytes: copy, expectedHex, algorithm },
      transfer,
      opts,
    );
  },
  generateIds(options: IdOptions, opts?: ToolExecutionOptions) {
    return cryptoClient.call<string[]>('generateIds', options, [], opts);
  },
  generatePasswords(options: PasswordOptions, opts?: ToolExecutionOptions) {
    return cryptoClient.call<PasswordResult>('generatePasswords', options, [], opts);
  },
  generatePassphrases(options: PassphraseOptions, opts?: ToolExecutionOptions) {
    return cryptoClient.call<PassphraseResult>('generatePassphrases', options, [], opts);
  },
  generatePins(length: number, count: number, opts?: ToolExecutionOptions) {
    return cryptoClient.call<string[]>('generatePins', { length, count }, [], opts);
  },
  encodeBytes(bytes: Uint8Array, format: EncodingFormat, opts?: ToolExecutionOptions) {
    const { bytes: copy, transfer } = cloneBufferForTransfer(bytes);
    return cryptoClient.call<string>('encodeBytes', { bytes: copy, format }, transfer, opts);
  },
  decodeBytes(input: string, format: EncodingFormat, opts?: ToolExecutionOptions) {
    return cryptoClient.call<Uint8Array>('decodeBytes', { input, format }, [], opts);
  },
  encodeDataUri(bytes: Uint8Array, mimeType: string, opts?: ToolExecutionOptions) {
    const { bytes: copy, transfer } = cloneBufferForTransfer(bytes);
    return cryptoClient.call<string>('encodeDataUri', { bytes: copy, mimeType }, transfer, opts);
  },
  decodeJwt(token: string, opts?: ToolExecutionOptions) {
    return cryptoClient.call<JwtDecodeResult>('decodeJwt', { token }, [], opts);
  },
  verifyJwtHmac(token: string, secret: Uint8Array, opts?: ToolExecutionOptions) {
    const { bytes: copy, transfer } = cloneBufferForTransfer(secret);
    return cryptoClient.call<JwtVerifyResult>('verifyJwtHmac', { token, secret: copy }, transfer, opts);
  },
  encryptBytes(
    bytes: Uint8Array,
    passphrase: string,
    algorithm: EncryptionAlgorithm,
    opts?: ToolExecutionOptions,
  ) {
    const { bytes: copy, transfer } = cloneBufferForTransfer(bytes);
    return cryptoClient.call<BinaryResult>(
      'encryptBytes',
      { bytes: copy, passphrase, algorithm },
      transfer,
      opts,
    );
  },
  decryptBytes(bytes: Uint8Array, passphrase: string, opts?: ToolExecutionOptions) {
    const { bytes: copy, transfer } = cloneBufferForTransfer(bytes);
    return cryptoClient.call<BinaryResult>(
      'decryptBytes',
      { bytes: copy, passphrase },
      transfer,
      opts,
    );
  },
  generateSshKeypair(options, opts) {
    return cryptoClient.call<SshKeypairResult>('generateSshKeypair', options, [], opts);
  },
  generateTotp(options: TotpOptions, unixSeconds: number, opts?: ToolExecutionOptions) {
    return cryptoClient.call<TotpCodeResult>(
      'generateTotp',
      { options, unixSeconds },
      [],
      opts,
    );
  },
  parseOtpauthUri(uri: string, opts?: ToolExecutionOptions) {
    return cryptoClient.call<OtpAuthUri>('parseOtpauthUri', { uri }, [], opts);
  },
  inspectCertificates(bytes: Uint8Array, nowUnix?: number, opts?: ToolExecutionOptions) {
    const { bytes: copy, transfer } = cloneBufferForTransfer(bytes);
    return cryptoClient.call<CertInfo[]>(
      'inspectCertificates',
      { bytes: copy, nowUnix },
      transfer,
      opts,
    );
  },
};

export const gifEngine: GifEngine = {
  analyze(bytes, opts) {
    const { bytes: copy, transfer } = cloneBufferForTransfer(bytes);
    return gifClient.call<GifMetadata>('analyze', { bytes: copy }, transfer, opts);
  },
  decodeFrames(bytes, opts) {
    const { bytes: copy, transfer } = cloneBufferForTransfer(bytes);
    return gifClient.call<DecodedGif>('decodeFrames', { bytes: copy }, transfer, opts);
  },
  reverse(bytes, opts) {
    const { bytes: copy, transfer } = cloneBufferForTransfer(bytes);
    return gifClient.call<BinaryResult>('reverse', { bytes: copy }, transfer, opts);
  },
  changeSpeed(bytes: Uint8Array, options: GifSpeedOptions, opts?: ToolExecutionOptions) {
    const { bytes: copy, transfer } = cloneBufferForTransfer(bytes);
    return gifClient.call<BinaryResult>('changeSpeed', { bytes: copy, options }, transfer, opts);
  },
  boomerang(bytes, opts) {
    const { bytes: copy, transfer } = cloneBufferForTransfer(bytes);
    return gifClient.call<BinaryResult>('boomerang', { bytes: copy }, transfer, opts);
  },
  editFrames(bytes, options, opts) {
    const { bytes: copy, transfer } = cloneBufferForTransfer(bytes);
    return gifClient.call<BinaryResult>('editFrames', { bytes: copy, options }, transfer, opts);
  },
  extractFramesZip(bytes, opts) {
    const { bytes: copy, transfer } = cloneBufferForTransfer(bytes);
    return gifClient.call<BinaryResult>('extractFramesZip', { bytes: copy }, transfer, opts);
  },
  toSpritesheet(bytes, columns, opts) {
    const { bytes: copy, transfer } = cloneBufferForTransfer(bytes);
    return gifClient.call<BinaryResult>('toSpritesheet', { bytes: copy, columns }, transfer, opts);
  },
  fromSpritesheet(bytes, columns, rows, delayCs, opts) {
    const { bytes: copy, transfer } = cloneBufferForTransfer(bytes);
    return gifClient.call<BinaryResult>(
      'fromSpritesheet',
      { bytes: copy, columns, rows, delayCs },
      transfer,
      opts,
    );
  },
  optimizePalette(bytes, options, opts) {
    const { bytes: copy, transfer } = cloneBufferForTransfer(bytes);
    return gifClient.call<BinaryResult>('optimizePalette', { bytes: copy, options }, transfer, opts);
  },
  processStudio(bytes, options, opts) {
    const { bytes: copy, transfer } = cloneBufferForTransfer(bytes);
    return gifClient.call<BinaryResult>('processStudio', { bytes: copy, options }, transfer, opts);
  },
  generateUtility(options, opts) {
    return gifClient.call<BinaryResult>('generateUtility', { options }, [], opts);
  },
};

export const imgEngine = {
  processImage: (bytes: Uint8Array, options: Record<string, unknown>) => {
    const { bytes: copy, transfer } = cloneBufferForTransfer(bytes);
    return imgClient.call<BinaryResult>('processImage', { bytes: copy, options }, transfer);
  },
  convertColor: (hex: string) => imgClient.call<ColorModels>('convertColor', { hex }),
  extractPalette: (bytes: Uint8Array, count = 6) => {
    const { bytes: copy, transfer } = cloneBufferForTransfer(bytes);
    return imgClient.call<ColorModels[]>('extractPalette', { bytes: copy, count }, transfer);
  },
  inspectMetadata: (bytes: Uint8Array) => {
    const { bytes: copy, transfer } = cloneBufferForTransfer(bytes);
    return imgClient.call<ImageMetadataReport>('inspectMetadata', { bytes: copy }, transfer);
  },
  stripMetadata: (bytes: Uint8Array) => {
    const { bytes: copy, transfer } = cloneBufferForTransfer(bytes);
    return imgClient.call<BinaryResult>('stripMetadata', { bytes: copy }, transfer);
  },
  generateFaviconPack: (bytes: Uint8Array, appName: string) => {
    const { bytes: copy, transfer } = cloneBufferForTransfer(bytes);
    return imgClient.call<BinaryResult>('generateFaviconPack', { bytes: copy, appName }, transfer);
  },
  stegoCapacity: (bytes: Uint8Array) => {
    const { bytes: copy, transfer } = cloneBufferForTransfer(bytes);
    return imgClient.call<number>('stegoCapacity', { bytes: copy }, transfer);
  },
  embedStego: (bytes: Uint8Array, payload: Uint8Array, encrypted = false) => {
    const imgCopy = cloneBufferForTransfer(bytes);
    const payloadCopy = cloneBufferForTransfer(payload);
    return imgClient.call<BinaryResult>(
      'embedStego',
      { bytes: imgCopy.bytes, payload: payloadCopy.bytes, encrypted },
      [...imgCopy.transfer, ...payloadCopy.transfer],
    );
  },
  extractStego: (bytes: Uint8Array) => {
    const { bytes: copy, transfer } = cloneBufferForTransfer(bytes);
    return imgClient.call<StegoExtractResult>('extractStego', { bytes: copy }, transfer);
  },
};

export const pdfEngine = {
  inspect: (bytes: Uint8Array) => {
    const { bytes: copy, transfer } = cloneBufferForTransfer(bytes);
    return pdfClient.call<PdfInfo>('inspect', { bytes: copy }, transfer);
  },
  merge: (files: Uint8Array[]) => {
    const copies = files.map((f) => cloneBufferForTransfer(f));
    return pdfClient.call<BinaryResult>(
      'merge',
      { files: copies.map((c) => c.bytes) },
      copies.flatMap((c) => c.transfer),
    );
  },
  split: (bytes: Uint8Array, range: string) => {
    const { bytes: copy, transfer } = cloneBufferForTransfer(bytes);
    return pdfClient.call<BinaryResult>('split', { bytes: copy, range }, transfer);
  },
  rotate: (bytes: Uint8Array, degrees: number) => {
    const { bytes: copy, transfer } = cloneBufferForTransfer(bytes);
    return pdfClient.call<BinaryResult>('rotate', { bytes: copy, degrees }, transfer);
  },
  compress: (bytes: Uint8Array) => {
    const { bytes: copy, transfer } = cloneBufferForTransfer(bytes);
    return pdfClient.call<BinaryResult>('compress', { bytes: copy }, transfer);
  },
  stamp: (bytes: Uint8Array, watermark: string | undefined, pageNumbers: boolean) => {
    const { bytes: copy, transfer } = cloneBufferForTransfer(bytes);
    return pdfClient.call<BinaryResult>(
      'stamp',
      { bytes: copy, watermark, pageNumbers },
      transfer,
    );
  },
  extractImages: (bytes: Uint8Array, prefix?: string) => {
    const { bytes: copy, transfer } = cloneBufferForTransfer(bytes);
    return pdfClient.call<BinaryResult>('extractImages', { bytes: copy, prefix }, transfer);
  },
  imagesToPdf: (
    images: Uint8Array[],
    fitPage = false,
    pageSizesPt?: Array<[number, number]>,
  ) => {
    const copies = images.map((f) => cloneBufferForTransfer(f));
    return pdfClient.call<BinaryResult>(
      'imagesToPdf',
      { images: copies.map((c) => c.bytes), fitPage, pageSizesPt },
      copies.flatMap((c) => c.transfer),
    );
  },
  unlock: (bytes: Uint8Array, password: string) => {
    const { bytes: copy, transfer } = cloneBufferForTransfer(bytes);
    return pdfClient.call<BinaryResult>('unlock', { bytes: copy, password }, transfer);
  },
  stampImage: (
    pdfBytes: Uint8Array,
    imageBytes: Uint8Array,
    options: { page: number; xRatio: number; yRatio: number; widthRatio: number },
  ) => {
    const pdfCopy = cloneBufferForTransfer(pdfBytes);
    const imgCopy = cloneBufferForTransfer(imageBytes);
    return pdfClient.call<BinaryResult>(
      'stampImage',
      {
        pdfBytes: pdfCopy.bytes,
        imageBytes: imgCopy.bytes,
        page: options.page,
        xRatio: options.xRatio,
        yRatio: options.yRatio,
        widthRatio: options.widthRatio,
      },
      [...pdfCopy.transfer, ...imgCopy.transfer],
    );
  },
  organize: (bytes: Uint8Array, ops: PdfPageOp[]) => {
    const { bytes: copy, transfer } = cloneBufferForTransfer(bytes);
    return pdfClient.call<BinaryResult>('organize', { bytes: copy, ops }, transfer);
  },
  inspectMetadata: (bytes: Uint8Array) => {
    const { bytes: copy, transfer } = cloneBufferForTransfer(bytes);
    return pdfClient.call<PdfMetadataReport>('inspectMetadata', { bytes: copy }, transfer);
  },
  updateMetadata: (bytes: Uint8Array, update: PdfMetadataUpdate) => {
    const { bytes: copy, transfer } = cloneBufferForTransfer(bytes);
    return pdfClient.call<BinaryResult>('updateMetadata', { bytes: copy, update }, transfer);
  },
  stripMetadata: (bytes: Uint8Array) => {
    const { bytes: copy, transfer } = cloneBufferForTransfer(bytes);
    return pdfClient.call<BinaryResult>('stripMetadata', { bytes: copy }, transfer);
  },
  crop: (bytes: Uint8Array, margins: PdfCropMargins) => {
    const { bytes: copy, transfer } = cloneBufferForTransfer(bytes);
    return pdfClient.call<BinaryResult>('crop', { bytes: copy, margins }, transfer);
  },
  nup: (bytes: Uint8Array, cols: number, rows: number, landscape = true) => {
    const { bytes: copy, transfer } = cloneBufferForTransfer(bytes);
    return pdfClient.call<BinaryResult>('nup', { bytes: copy, cols, rows, landscape }, transfer);
  },
  embedOcr: (bytes: Uint8Array, pageTexts: string[]) => {
    const { bytes: copy, transfer } = cloneBufferForTransfer(bytes);
    return pdfClient.call<BinaryResult>('embedOcr', { bytes: copy, pageTexts }, transfer);
  },
};

export const archiveEngine = {
  inspect: (bytes: Uint8Array, filename?: string) => {
    const { bytes: copy, transfer } = cloneBufferForTransfer(bytes);
    return archiveClient.call<ArchiveReport>('inspect', { bytes: copy, filename }, transfer);
  },
  extract: (bytes: Uint8Array, entry: string, filename?: string) => {
    const { bytes: copy, transfer } = cloneBufferForTransfer(bytes);
    return archiveClient.call<BinaryResult>('extract', { bytes: copy, entry, filename }, transfer);
  },
  create: (items: { name: string; bytes: Uint8Array }[], format: string) => {
    const copies = items.map((it) => ({
      name: it.name,
      ...cloneBufferForTransfer(it.bytes),
    }));
    return archiveClient.call<BinaryResult>(
      'create',
      {
        names: copies.map((c) => c.name),
        files: copies.map((c) => c.bytes),
        format,
      },
      copies.flatMap((c) => c.transfer),
    );
  },
};

export const textEngine = {
  analyzeText: (text: string) => textClient.call<TextStats>('analyzeText', { text }),
  convertCase: (text: string, style: string) =>
    textClient.call<string>('convertCase', { text, style }),
  convertAllCases: (text: string) =>
    textClient.call<Record<string, string>>('convertAllCases', { text }),
  diffTexts: (left: string, right: string, patience = false) =>
    textClient.call<DiffResult>('diffTexts', { left, right, patience }),
  testRegex: (pattern: string, flags: string, text: string, replacement?: string) =>
    textClient.call<RegexResult>('testRegex', { pattern, flags, text, replacement }),
  inspectCron: (expr: string, count = 6, fromIso?: string) =>
    textClient.call<CronResult>('inspectCron', { expr, count, fromIso }),
  transformLines: (text: string, options: LineOptions) =>
    textClient.call<string>('transformLines', { text, options }),
  findAndReplace: (
    text: string,
    options: { find: string; replace: string; isRegex: boolean; caseInsensitive: boolean },
  ) => textClient.call<FindReplaceResult>('findAndReplace', { text, options }),
  generateLorem: (count: number, unit: 'paragraphs' | 'sentences' | 'words') =>
    textClient.call<string>('generateLorem', { count, unit }),
  generateFakeJson: (rows: number, seed?: number) =>
    textClient.call<string>('generateFakeJson', { rows, seed }),
  sanitizeSlug: (text: string, separator?: string) =>
    textClient.call<string>('sanitizeSlug', { text, separator }),
  sanitizeFilename: (text: string) => textClient.call<string>('sanitizeFilename', { text }),
  stripDiacritics: (text: string, form = 'ascii') =>
    textClient.call<string>('stripDiacritics', { text, form }),
  csvToMarkdownTable: (text: string, delimiter = ',') =>
    textClient.call<string>('csvToMarkdownTable', { text, delimiter }),
  formatMarkdownTable: (text: string) =>
    textClient.call<string>('formatMarkdownTable', { text }),
  formatRust: (text: string, language: string, minify = false, indent = 2) =>
    textClient.call<string>('formatText', { text, options: { language, minify, indent } }),
  formatCodeJs: (code: string, language: string, indent = 2) =>
    jsFmtClient.call<string>('formatCode', { code, language, indent }),
  optimizeSvg: (svg: string, multipass = true) =>
    jsFmtClient.call<{ data: string; originalBytes: number; optimizedBytes: number }>(
      'optimizeSvg',
      { svg, multipass },
    ),
};

export const utilEngine = {
  evalExpression: (expr: string) => utilClient.call<number>('evalExpression', { expr }),
  programmerConvert: (input: string) =>
    utilClient.call<ProgrammerBases>('programmerConvert', { input }),
  programmerBitwise: (a: string, op: string, b?: string) =>
    utilClient.call<ProgrammerBases>('programmerBitwise', { a, op, b }),
  convertUnit: (category: string, value: number, from: string, to: string) =>
    utilClient.call<UnitConversionResult>('convertUnit', { category, value, from, to }),
  dateDiff: (from: string, to: string) => utilClient.call<DateDiffResult>('dateDiff', { from, to }),
  addDays: (from: string, days: number) => utilClient.call<string>('addDays', { from, days }),
  inspectTimestamp: (input: string) =>
    utilClient.call<TimestampInfo>('inspectTimestamp', { input }),
  worldClock: (timezones: string[], unixSeconds?: number) =>
    utilClient.call<WorldClockEntry[]>('worldClock', { timezones, unixSeconds }),
  chmodOctal: (input: string) => utilClient.call<ChmodResult>('chmodOctal', { input }),
  chmodSymbolic: (input: string) => utilClient.call<ChmodResult>('chmodSymbolic', { input }),
  calculateSubnet: (cidr: string) => utilClient.call<SubnetInfo>('calculateSubnet', { cidr }),
  parseUserAgent: (ua: string) => utilClient.call<UserAgentInfo>('parseUserAgent', { ua }),
  checkWcagContrast: (fg: string, bg: string) =>
    utilClient.call<ContrastResult>('checkWcagContrast', { fg, bg }),
  computeAspectRatio: (width: number, height: number, diagonalInches?: number) =>
    utilClient.call<AspectRatioResult>('computeAspectRatio', { width, height, diagonalInches }),
  computeSplitBill: (input: {
    subtotal: number;
    taxPercent: number;
    tipPercent: number;
    discountPercent: number;
    people: number;
  }) => utilClient.call<SplitBillResult>('computeSplitBill', input),
  computePercentageChange: (from: number, to: number) =>
    utilClient.call<number>('computePercentageChange', { from, to }),
  formatWifiQr: (ssid: string, password: string, security: string, hidden: boolean) =>
    utilClient.call<string>('formatWifiQr', { ssid, password, security, hidden }),
  generateBarcode: (
    content: string,
    options: { format: string; scale?: number; margin?: number; fgColor?: string; bgColor?: string },
  ) => utilClient.call<BarcodeGenerated>('generateBarcode', { content, options }),
  decodeBarcode: (bytes: Uint8Array) => {
    const { bytes: copy, transfer } = cloneBufferForTransfer(bytes);
    return utilClient.call<DecodedBarcode>('decodeBarcode', { bytes: copy }, transfer);
  },
  inspectBinary: (bytes: Uint8Array, minStringLen = 4, maxStrings = 200) => {
    const { bytes: copy, transfer } = cloneBufferForTransfer(bytes);
    return utilClient.call<BinaryInspectReport>(
      'inspectBinary',
      { bytes: copy, minStringLen, maxStrings },
      transfer,
    );
  },
};

export const docEngine = {
  convertStructuredData: (bytes: Uint8Array, from: string, to: string) => {
    const { bytes: copy, transfer } = cloneBufferForTransfer(bytes);
    return docClient.call<BinaryResult>('convertStructuredData', { bytes: copy, from, to }, transfer);
  },
  cleanBibtex: (input: string, sort = true, deduplicate = true) =>
    docClient.call<BibtexCleanResult>('cleanBibtex', { input, sort, deduplicate }),
  convertCitations: (input: string, from: string, to: string) =>
    docClient.call<string>('convertCitations', { input, from, to }),
  convertDocument: (bytes: Uint8Array, from: string, to: string) => {
    const { bytes: copy, transfer } = cloneBufferForTransfer(bytes);
    return docClient.call<BinaryResult>('convertDocument', { bytes: copy, from, to }, transfer);
  },
  jsonToTypes: (jsonInput: string, target: CodegenTarget, rootName = 'Root') =>
    docClient.call<string>('jsonToTypes', { jsonInput, target, rootName }),
  queryJsonpath: (jsonInput: string, query: string) =>
    docClient.call<JsonPathResult>('queryJsonpath', { jsonInput, query }),
  flattenJsonToCsv: (jsonInput: string) =>
    docClient.call<string>('flattenJsonToCsv', { jsonInput }),
  inspectWorkbook: (bytes: Uint8Array, filename: string) => {
    const { bytes: copy, transfer } = cloneBufferForTransfer(bytes);
    return docClient.call<WorkbookView>('inspectWorkbook', { bytes: copy, filename }, transfer);
  },
};

export const engines = {
  crypto: cryptoEngine,
  gif: gifEngine,
  img: imgEngine,
  pdf: pdfEngine,
  archive: archiveEngine,
  text: textEngine,
  util: utilEngine,
  doc: docEngine,
};

export * from './types';
