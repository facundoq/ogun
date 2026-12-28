import type { LoadedFile } from '../components/ui/FileDropzone';
import { formatBytes } from './index';

export interface SmartSuggestion {
  toolId: string;
  reason: string;
  badge?: string;
  formatHint?: string;
  extractZipForBatch?: boolean;
  priority: number;
}

export interface SmartDetectionResult {
  kind: 'text' | 'file' | 'files';
  detectedLabel: string;
  summary: string;
  suggestions: SmartSuggestion[];
}

function dedupeSuggestions(items: SmartSuggestion[]): SmartSuggestion[] {
  const map = new Map<string, SmartSuggestion>();
  for (const item of items) {
    const existing = map.get(item.toolId);
    if (!existing || item.priority > existing.priority) {
      map.set(item.toolId, item);
    }
  }
  return Array.from(map.values()).sort((a, b) => b.priority - a.priority);
}

function looksLikeBase64(s: string): boolean {
  if (s.length < 16 || s.length % 4 !== 0) return false;
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(s)) return false;
  // Require at least one non-letter or padding so plain English words aren't flagged
  return /[0-9+/=]/.test(s);
}

function looksLikeCsv(s: string): boolean {
  const lines = s
    .slice(0, 8192)
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return false;
  const delim = lines[0].includes('\t') ? '\t' : ',';
  const headerCols = lines[0].split(delim).length;
  if (headerCols < 2) return false;
  const matching = lines.slice(1, 5).filter((l) => l.split(delim).length === headerCols);
  return matching.length >= Math.min(2, lines.length - 1);
}

function looksLikeYaml(s: string): boolean {
  const lines = s
    .slice(0, 8192)
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'));
  if (lines.length < 2) return false;
  const kvLines = lines.filter((l) => /^[a-zA-Z0-9_.-]+\s*:\s*.+$/.test(l) || /^-\s+\S+/.test(l));
  return kvLines.length >= 2 && kvLines.length / lines.length >= 0.6;
}

function looksLikeCron(s: string): boolean {
  if (s.length > 128) return false;
  const parts = s.trim().split(/\s+/);
  if (parts.length !== 5) return false;
  const fieldRe = /^(\*|(\*\/\d+)|(\d+(-\d+)?(,\d+(-\d+)?)*)(\/\d+)?)$/;
  return parts.every((p) => fieldRe.test(p)) && parts.some((p) => p.includes('*') || p.includes('/'));
}

function looksLikeXml(s: string): boolean {
  if (/^<\?xml\b/i.test(s)) return true;
  if (!s.startsWith('<') || !s.endsWith('>')) return false;
  const m = s.slice(0, 256).match(/^<([a-zA-Z][\w:-]*)(?:\s[^>]*)?>/);
  return Boolean(m && s.endsWith(`</${m[1]}>`));
}

export function detectTextPayload(raw: string): SmartDetectionResult | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const suggestions: SmartSuggestion[] = [];
  let detectedLabel = 'Plain Text';
  const charCount = trimmed.length;
  const lineCount = trimmed.split(/\r?\n/).length;
  let summary = `${charCount} chars · ${lineCount} ${lineCount === 1 ? 'line' : 'lines'}`;

  // 1. JWT token
  if (/^eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]*$/.test(trimmed)) {
    detectedLabel = 'JWT Token';
    summary = 'JSON Web Token (header.payload.signature)';
    suggestions.push(
      { toolId: 'crypto-jwt', reason: 'Decode claims & verify signature', badge: 'Best Match', priority: 100 },
      { toolId: 'crypto-encode', reason: 'Inspect Base64URL segments', priority: 60 },
      { toolId: 'crypto-hash', reason: 'Compute token digest', priority: 40 },
    );
  }
  // 1b. otpauth:// 2FA URI
  else if (/^otpauth:\/\/(totp|hotp)\//i.test(trimmed)) {
    detectedLabel = '2FA / TOTP URI';
    summary = 'otpauth:// authenticator secret URI';
    suggestions.push(
      { toolId: 'crypto-totp', reason: 'Generate live TOTP code & inspect URI', badge: 'Best Match', priority: 100 },
      { toolId: 'barcode-generate', reason: 'Render QR code', priority: 75 },
    );
  }
  // 1c. X.509 PEM certificate
  else if (trimmed.includes('-----BEGIN CERTIFICATE-----')) {
    detectedLabel = 'X.509 PEM Certificate';
    summary = 'TLS/SSL certificate block or chain';
    suggestions.push(
      { toolId: 'crypto-cert', reason: 'Inspect subject, issuer, SANs, expiry & fingerprints', badge: 'Best Match', priority: 100 },
      { toolId: 'crypto-hash', reason: 'Compute SHA-256 checksum', priority: 50 },
    );
  }
  // 2. Age or OpenSSL encrypted armor
  else if (
    trimmed.startsWith('-----BEGIN AGE ENCRYPTED FILE-----') ||
    trimmed.startsWith('U2FsdGVkX1')
  ) {
    detectedLabel = 'Encrypted Payload';
    summary = trimmed.startsWith('U2FsdGVkX1') ? 'OpenSSL salted ciphertext' : 'Age ASCII-armored file';
    suggestions.push(
      { toolId: 'crypto-encrypt', reason: 'Decrypt with passphrase', badge: 'Best Match', priority: 100 },
      { toolId: 'crypto-hash', reason: 'Compute checksum', priority: 45 },
    );
  }
  // 3. SVG markup
  else if (/^<svg[\s>]/i.test(trimmed) || (trimmed.includes('<svg') && trimmed.includes('</svg>'))) {
    detectedLabel = 'SVG Vector Markup';
    summary = `${charCount} chars of inline SVG`;
    suggestions.push(
      { toolId: 'design-svgo', reason: 'Optimize & minify SVG', badge: 'Best Match', priority: 100 },
      { toolId: 'text-formatter', reason: 'Format XML/SVG markup', formatHint: 'xml', priority: 80 },
      { toolId: 'crypto-encode', reason: 'Encode as Base64 / Data URI', priority: 50 },
    );
  }
  // 4. Color code (HEX, RGB, HSL, OKLCH)
  else if (
    /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(trimmed) ||
    /^(rgba?|hsla?|oklch)\([^)]+\)$/i.test(trimmed)
  ) {
    detectedLabel = `Color (${trimmed})`;
    summary = 'Convert across HEX, RGB, HSL, CMYK & OKLCH';
    suggestions.push(
      { toolId: 'design-color', reason: 'Convert color spaces', badge: 'Best Match', priority: 100 },
      { toolId: 'design-contrast', reason: 'Check WCAG AA/AAA contrast', priority: 85 },
    );
  }
  // 5. CIDR / Subnet (IPv4 or IPv6)
  else if (
    (trimmed.length <= 50 &&
      trimmed.includes('/') &&
      /^[0-9a-fA-F:]+:[0-9a-fA-F:]+\/\d{1,3}$/.test(trimmed)) ||
    /^(\d{1,3}\.){3}\d{1,3}\/\d{1,2}$/.test(trimmed)
  ) {
    detectedLabel = 'CIDR Subnet';
    summary = `Network prefix ${trimmed}`;
    suggestions.push(
      { toolId: 'calc-subnet', reason: 'Calculate host range & netmask', badge: 'Best Match', priority: 100 },
    );
  }
  // 6. Cron expression
  else if (looksLikeCron(trimmed)) {
    detectedLabel = 'Cron Expression';
    summary = `Schedule "${trimmed}"`;
    suggestions.push(
      { toolId: 'text-cron', reason: 'Explain & preview upcoming runs', badge: 'Best Match', priority: 100 },
    );
  }
  // 7. Unix timestamp or ISO-8601 date-time
  else if (
    /^\d{10}$/.test(trimmed) ||
    /^\d{13}$/.test(trimmed) ||
    /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/.test(trimmed)
  ) {
    detectedLabel = /^\d+$/.test(trimmed) ? 'Unix Timestamp' : 'ISO-8601 Date / Time';
    summary = `Timestamp ${trimmed}`;
    suggestions.push(
      { toolId: 'calc-timestamp', reason: 'Convert epoch, UTC & RFC-2822', badge: 'Best Match', priority: 100 },
      { toolId: 'calc-clock', reason: 'Compare across timezones', priority: 75 },
      { toolId: 'calc-date', reason: 'Compute date difference', priority: 60 },
    );
  }
  // 8. BibTeX or RIS academic citations
  else if (/^@(article|book|inproceedings|misc|phdthesis|techreport|incollection|proceedings)\s*\{/im.test(trimmed)) {
    detectedLabel = 'BibTeX Bibliography';
    summary = `${(trimmed.match(/^@\w+\s*\{/gm) ?? []).length} BibTeX entries`;
    suggestions.push(
      { toolId: 'doc-bibtex', reason: 'Clean, sort & validate BibTeX', badge: 'Best Match', priority: 100 },
      { toolId: 'doc-citations', reason: 'Convert to APA, IEEE, MLA, Chicago, RIS', priority: 92 },
    );
  } else if (/^TY\s+-\s+/m.test(trimmed)) {
    detectedLabel = 'RIS Citation Data';
    summary = 'Research Information Systems bibliography';
    suggestions.push(
      { toolId: 'doc-citations', reason: 'Convert to APA, IEEE, MLA, BibTeX', badge: 'Best Match', priority: 100 },
    );
  }
  // 9. URL
  else if (/^https?:\/\/\S+$/i.test(trimmed)) {
    detectedLabel = 'URL';
    summary = trimmed.length > 64 ? `${trimmed.slice(0, 61)}...` : trimmed;
    suggestions.push(
      { toolId: 'barcode-generate', reason: 'Generate QR code', badge: 'Best Match', priority: 100 },
      { toolId: 'net-url', reason: 'Inspect URL, query params & Punycode', priority: 92 },
      { toolId: 'crypto-encode', reason: 'URL encode / decode', formatHint: 'url', priority: 80 },
      { toolId: 'text-slug', reason: 'Generate safe slug', priority: 55 },
    );
  }
  // 10. Valid JSON object or array
  else if (
    (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
    (trimmed.startsWith('[') && trimmed.endsWith(']'))
  ) {
    let validJson = false;
    try {
      JSON.parse(trimmed);
      validJson = true;
    } catch {
      validJson = false;
    }
    detectedLabel = validJson ? 'JSON Document' : 'JSON-like Snippet';
    summary = validJson ? `Valid JSON · ${charCount} chars` : 'Contains JSON syntax errors — validate & highlight';
    suggestions.push(
      { toolId: 'text-formatter', reason: validJson ? 'Format, minify or inspect JSON' : 'Highlight JSON syntax error', badge: 'Best Match', formatHint: 'json', priority: 100 },
      { toolId: 'doc-data-converter', reason: 'Convert JSON → YAML, CSV, TOML, XLSX', formatHint: 'json', priority: 88 },
      { toolId: 'dev-json-types', reason: 'Generate TS / Rust / Go / Zod types', priority: 82 },
      { toolId: 'doc-explorer', reason: 'Explore JSON tree & run JSONPath', priority: 80 },
      { toolId: 'text-diff', reason: 'Diff against another JSON', priority: 55 },
    );
  }
  // 11. SQL query
  else if (/^(SELECT|INSERT|UPDATE|DELETE|CREATE|ALTER|WITH)\s+.+/is.test(trimmed) && trimmed.includes(' ')) {
    detectedLabel = 'SQL Query';
    summary = `${charCount} chars of SQL`;
    suggestions.push(
      { toolId: 'text-formatter', reason: 'Format & validate SQL', badge: 'Best Match', formatHint: 'sql', priority: 100 },
    );
  }
  // 12. HTML or XML
  else if (/^<!DOCTYPE\s+html|^<html\b|^<(div|section|article|main|header|p|table|ul|ol)\b/i.test(trimmed)) {
    detectedLabel = 'HTML Markup';
    summary = `${charCount} chars of HTML`;
    suggestions.push(
      { toolId: 'text-formatter', reason: 'Beautify HTML', badge: 'Best Match', formatHint: 'html', priority: 100 },
      { toolId: 'doc-converter', reason: 'Convert HTML → Markdown, PDF, DOCX', formatHint: 'html', priority: 88 },
    );
  } else if (looksLikeXml(trimmed)) {
    detectedLabel = 'XML Document';
    summary = `${charCount} chars of XML`;
    suggestions.push(
      { toolId: 'text-formatter', reason: 'Format & minify XML', badge: 'Best Match', formatHint: 'xml', priority: 100 },
      { toolId: 'doc-data-converter', reason: 'Convert XML → JSON / YAML', formatHint: 'xml', priority: 82 },
    );
  }
  // 13. CSV / TSV tabular data
  else if (looksLikeCsv(trimmed)) {
    const isTsv = trimmed.split(/\r?\n/)[0].includes('\t');
    detectedLabel = isTsv ? 'TSV Tabular Data' : 'CSV Tabular Data';
    summary = `${lineCount} rows detected`;
    suggestions.push(
      { toolId: 'doc-data-converter', reason: 'Convert CSV ↔ JSON, YAML, XLSX', badge: 'Best Match', formatHint: isTsv ? 'tsv' : 'csv', priority: 100 },
      { toolId: 'calc-stats', reason: 'Plot 1D/2D data & compute statistics', priority: 92 },
      { toolId: 'doc-explorer', reason: 'Browse, sort & filter table', priority: 90 },
      { toolId: 'text-md-table', reason: 'Convert to Markdown table', priority: 88 },
      { toolId: 'text-formatter', reason: 'Format & validate CSV', formatHint: 'csv', priority: 70 },
    );
  }
  // 14. YAML
  else if (looksLikeYaml(trimmed)) {
    detectedLabel = 'YAML Document';
    summary = `${lineCount} lines of YAML`;
    suggestions.push(
      { toolId: 'text-formatter', reason: 'Format & validate YAML', badge: 'Best Match', formatHint: 'yaml', priority: 100 },
      { toolId: 'doc-data-converter', reason: 'Convert YAML → JSON, TOML, CSV', formatHint: 'yaml', priority: 88 },
    );
  }
  // 15. Unix chmod permission
  else if (/^[0-7]{3,4}$/.test(trimmed) || /^[r-][w-][x-][r-][w-][x-][r-][w-][x-]$/.test(trimmed)) {
    detectedLabel = 'Unix Permission Mode';
    summary = `chmod ${trimmed}`;
    suggestions.push(
      { toolId: 'calc-chmod', reason: 'Inspect octal & symbolic permissions', badge: 'Best Match', priority: 100 },
    );
  }
  // 16. Hex hash / hex digest
  else if (/^[0-9a-fA-F]{32}$/.test(trimmed) || /^[0-9a-fA-F]{40}$/.test(trimmed) || /^[0-9a-fA-F]{64}$/.test(trimmed) || /^[0-9a-fA-F]{128}$/.test(trimmed)) {
    const lenLabel: Record<number, string> = {
      32: 'MD5 (128-bit)',
      40: 'SHA-1 (160-bit)',
      64: 'SHA-256 / BLAKE3 (256-bit)',
      128: 'SHA-512 (512-bit)',
    };
    detectedLabel = `Hex Digest (${lenLabel[trimmed.length] ?? `${trimmed.length} hex chars`})`;
    summary = 'Verify against a file or decode hex bytes';
    suggestions.push(
      { toolId: 'crypto-hash', reason: 'Verify checksum against text or file', badge: 'Best Match', priority: 100 },
      { toolId: 'crypto-encode', reason: 'Decode hex string', formatHint: 'hex', priority: 70 },
    );
  }
  // 17. Base64 string
  else if (looksLikeBase64(trimmed)) {
    detectedLabel = 'Base64 String';
    summary = `${charCount} Base64 characters`;
    suggestions.push(
      { toolId: 'crypto-encode', reason: 'Decode Base64', badge: 'Best Match', formatHint: 'base64', priority: 100 },
      { toolId: 'crypto-hash', reason: 'Hash payload', priority: 50 },
    );
  }
  // 18. Markdown
  else if (/^#{1,6}\s+.+/m.test(trimmed) || /\*\*[^*]+\*\*/.test(trimmed) || /\[[^\]]+\]\(https?:\/\/[^)]+\)/.test(trimmed)) {
    detectedLabel = 'Markdown Document';
    summary = `${charCount} chars · ${lineCount} lines`;
    suggestions.push(
      { toolId: 'doc-converter', reason: 'Convert Markdown → HTML, PDF, DOCX', badge: 'Best Match', formatHint: 'markdown', priority: 100 },
      { toolId: 'doc-markdown', reason: 'Edit with live preview & export', priority: 96 },
      { toolId: 'text-counter', reason: 'Count words & reading time', priority: 75 },
    );
  }
  // 19. Math expression
  else if (
    /^[0-9\s.+\-*/^()%]+$/.test(trimmed) &&
    /[+\-*/^]/.test(trimmed) &&
    /\d/.test(trimmed)
  ) {
    detectedLabel = 'Math Expression';
    summary = `Evaluate ${trimmed}`;
    suggestions.push(
      { toolId: 'calc-scientific', reason: 'Evaluate expression', badge: 'Best Match', priority: 100 },
      { toolId: 'calc-programmer', reason: 'Inspect HEX / BIN / OCT bases', priority: 60 },
    );
  }

  // Always offer helpful general text utilities after specialized matches
  suggestions.push(
    { toolId: 'crypto-hash', reason: 'Compute BLAKE3 / SHA-256 / MD5', priority: 35 },
    { toolId: 'text-counter', reason: 'Word, character & reading stats', priority: 30 },
    { toolId: 'text-case', reason: 'Convert camelCase / snake_case / Title', priority: 28 },
    { toolId: 'crypto-encode', reason: 'Encode Base64 / Hex / URL', priority: 25 },
    { toolId: 'crypto-encrypt', reason: 'Encrypt text locally', priority: 22 },
    { toolId: 'barcode-generate', reason: 'Turn into QR code', priority: 20 },
  );
  if (lineCount > 1) {
    suggestions.push({ toolId: 'text-lines', reason: 'Sort & deduplicate lines', priority: 32 });
  }

  return {
    kind: 'text',
    detectedLabel,
    summary,
    suggestions: dedupeSuggestions(suggestions).slice(0, 6),
  };
}

function hasAsciiPrefix(bytes: Uint8Array, prefix: string, offset = 0): boolean {
  if (bytes.byteLength < offset + prefix.length) return false;
  for (let i = 0; i < prefix.length; i++) {
    if (bytes[offset + i] !== prefix.charCodeAt(i)) return false;
  }
  return true;
}

export type FileCategory =
  | 'gif'
  | 'heic'
  | 'svg'
  | 'image'
  | 'pdf'
  | 'video'
  | 'audio'
  | 'archive'
  | 'docx'
  | 'richdoc'
  | 'spreadsheet'
  | 'presentation'
  | 'data'
  | 'bib'
  | 'encrypted'
  | 'text'
  | 'binary';

export function classifyFile(file: LoadedFile): FileCategory {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const mime = (file.type || '').toLowerCase();
  const b = file.bytes;

  // Magic-byte sniffing first
  if (hasAsciiPrefix(b, '%PDF-')) return 'pdf';
  if (hasAsciiPrefix(b, 'GIF87a') || hasAsciiPrefix(b, 'GIF89a')) return 'gif';
  if (b.byteLength >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) {
    return 'image';
  }
  if (b.byteLength >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) {
    return 'image';
  }
  if (hasAsciiPrefix(b, 'RIFF') && hasAsciiPrefix(b, 'WEBP', 8)) {
    return 'image';
  }
  if (hasAsciiPrefix(b, 'ftyp', 4)) {
    const brand = String.fromCharCode(b[8] ?? 0, b[9] ?? 0, b[10] ?? 0, b[11] ?? 0).toLowerCase();
    if (['heic', 'heix', 'hevc', 'hevx', 'mif1', 'msf1', 'heif'].includes(brand)) return 'heic';
    if (['avif', 'avis'].includes(brand)) return 'image';
  }
  if (ext === 'heic' || ext === 'heif' || mime === 'image/heic' || mime === 'image/heif') return 'heic';
  if (ext === 'svg' || mime === 'image/svg+xml') return 'svg';
  if (ext === 'gif' || mime === 'image/gif') return 'gif';
  if (
    ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'ico', 'avif', 'jxl'].includes(ext) ||
    mime.startsWith('image/')
  ) {
    return 'image';
  }
  if (ext === 'pdf' || mime === 'application/pdf') return 'pdf';
  if (['mp4', 'webm', 'mov', 'mkv', 'avi', 'wmv', 'm4v'].includes(ext) || mime.startsWith('video/')) {
    return 'video';
  }
  if (['mp3', 'wav', 'ogg', 'flac', 'm4a', 'aac'].includes(ext) || mime.startsWith('audio/')) {
    return 'audio';
  }
  if (['docx', 'docm', 'dotx'].includes(ext) || mime.includes('wordprocessingml')) return 'docx';
  if (
    ['odt', 'ott', 'fodt', 'rtf', 'epub', 'mhtml', 'mht'].includes(ext) ||
    mime === 'application/vnd.oasis.opendocument.text' ||
    mime === 'application/rtf' ||
    mime === 'text/rtf' ||
    mime === 'application/epub+zip'
  ) {
    return 'richdoc';
  }
  if (
    ['pptx', 'ppsx', 'potx', 'pptm', 'odp', 'otp', 'fodp'].includes(ext) ||
    mime.includes('presentationml') ||
    mime === 'application/vnd.oasis.opendocument.presentation'
  ) {
    return 'presentation';
  }
  if (
    ['xlsx', 'xlsm', 'xlam', 'xltx', 'xltm', 'xlsb', 'xls', 'xla', 'ods', 'fods', 'dif', 'slk'].includes(ext) ||
    mime.includes('spreadsheetml') ||
    mime === 'application/vnd.ms-excel' ||
    mime === 'application/vnd.oasis.opendocument.spreadsheet'
  ) {
    return 'spreadsheet';
  }
  if (['zip', 'tar', 'tgz', 'gz', '7z'].includes(ext) || hasAsciiPrefix(b, '7z\xBC\xAF\x27\x1C')) {
    return 'archive';
  }
  if (['age', 'enc', 'xchacha20', 'chacha20', 'openssl'].includes(ext)) return 'encrypted';
  if (['bib', 'ris'].includes(ext)) return 'bib';
  if (['csv', 'tsv', 'ssv', 'psv', 'dsv', 'json', 'ndjson', 'jsonl', 'yaml', 'yml', 'toml', 'xml'].includes(ext)) {
    return 'data';
  }
  if (['md', 'markdown', 'mdx', 'html', 'htm', 'xhtml', 'txt', 'log', 'rst', 'tex', 'adoc', 'org', 'srt', 'vtt', 'js', 'ts', 'css', 'sql', 'py', 'rs'].includes(ext) || mime.startsWith('text/')) {
    return 'text';
  }
  return 'binary';
}

export function isSinglePdfPayload(files?: LoadedFile[]): boolean {
  return Boolean(files && files.length === 1 && classifyFile(files[0]) === 'pdf');
}

export function detectFilesPayload(files: LoadedFile[]): SmartDetectionResult {
  const count = files.length;
  const totalBytes = files.reduce((sum, f) => sum + f.size, 0);
  const categories = files.map(classifyFile);
  const isBatch = count > 1;
  const allImages = categories.every((c) => c === 'image' || c === 'heic' || c === 'gif' || c === 'svg');
  const allPdfs = categories.every((c) => c === 'pdf');
  const firstCat = categories[0] ?? 'binary';

  const suggestions: SmartSuggestion[] = [];
  let detectedLabel = isBatch ? `${count} Files` : files[0]?.name || 'File';
  const summary = isBatch
    ? `${count} files · ${formatBytes(totalBytes)} total`
    : `${files[0]?.name ?? 'file'} · ${formatBytes(totalBytes)}`;

  if (isBatch && allImages) {
    const hasHeic = categories.includes('heic');
    detectedLabel = hasHeic ? `${count} Images (incl. HEIC · Batch)` : `${count} Images (Batch)`;
    suggestions.push(
      { toolId: 'img-convert', reason: `Batch convert ${count} images → ZIP`, badge: 'Batch', priority: 100 },
      { toolId: 'img-compress', reason: `Batch compress ${count} images → ZIP`, badge: 'Batch', priority: 95 },
      { toolId: 'img-exif', reason: `Batch strip EXIF from ${count} photos → ZIP`, badge: 'Batch', priority: 90 },
      { toolId: 'ai-ocr', reason: `Batch OCR text extraction (${count} images)`, badge: 'Batch', priority: 85 },
      { toolId: 'pdf-from-images', reason: `Combine ${count} images into 1 PDF`, priority: 82 },
      { toolId: 'archive-create', reason: `Pack ${count} files into .zip / .7z`, priority: 70 },
    );
  } else if (isBatch && allPdfs) {
    detectedLabel = `${count} PDF Documents (Batch)`;
    suggestions.push(
      { toolId: 'pdf-merge', reason: `Merge ${count} PDFs into one file`, badge: 'Best Match', priority: 100 },
      {
        toolId: 'pdf-diff',
        reason:
          count === 2
            ? 'Compare 2 PDFs visually & by text'
            : 'Compare first 2 PDFs visually & by text',
        badge: count === 2 ? 'Compare' : undefined,
        priority: count === 2 ? 98 : 72,
      },
      { toolId: 'pdf-compress', reason: `Batch compress ${count} PDFs → ZIP`, badge: 'Batch', priority: 92 },
      { toolId: 'pdf-rotate', reason: `Batch rotate ${count} PDFs → ZIP`, badge: 'Batch', priority: 86 },
      { toolId: 'pdf-stamp', reason: `Batch watermark ${count} PDFs → ZIP`, badge: 'Batch', priority: 80 },
      { toolId: 'archive-create', reason: `Pack ${count} PDFs into archive`, priority: 65 },
    );
  } else if (isBatch) {
    detectedLabel = `${count} Mixed Files`;
    suggestions.push(
      { toolId: 'archive-create', reason: `Pack ${count} files into .zip / .7z / .tar.gz`, badge: 'Best Match', priority: 100 },
      { toolId: 'crypto-hash', reason: 'Hash first file', priority: 45 },
    );
  } else {
    // Single file smart routing
    switch (firstCat) {
      case 'heic':
        detectedLabel = 'HEIC / HEIF Photo';
        suggestions.push(
          { toolId: 'img-convert', reason: 'Convert HEIC → WebP, PNG, JPG, AVIF, JXL', badge: 'Best Match', priority: 100 },
          { toolId: 'img-compress', reason: 'Compress to WebP, AVIF, or MozJPEG', priority: 92 },
          { toolId: 'ai-bg-remove', reason: 'Remove solid/green-screen background (Chroma Key)', priority: 84 },
          { toolId: 'ai-ocr', reason: 'Extract text with OCR', priority: 78 },
          { toolId: 'img-exif', reason: 'Inspect & strip EXIF metadata', priority: 74 },
        );
        break;
      case 'gif':
        detectedLabel = 'Animated GIF';
        suggestions.push(
          { toolId: 'gif-inspector', reason: 'Inspect frames, delays & palette', badge: 'Best Match', priority: 100 },
          { toolId: 'gif-speed', reason: 'Adjust playback speed / FPS', priority: 92 },
          { toolId: 'gif-reverse', reason: 'Reverse animation frames', priority: 88 },
          { toolId: 'gif-optimize', reason: 'Optimize palette & shrink size', priority: 85 },
          { toolId: 'gif-edit', reason: 'Apply masks, filters & captions', priority: 80 },
          { toolId: 'gif-frames', reason: 'Boomerang or export PNG frames ZIP', priority: 76 },
        );
        break;
      case 'svg':
        detectedLabel = 'SVG Vector Image';
        suggestions.push(
          { toolId: 'design-svgo', reason: 'Optimize & minify SVG (SVGO)', badge: 'Best Match', priority: 100 },
          { toolId: 'img-convert', reason: 'Convert SVG to PNG / WebP / AVIF', priority: 88 },
          { toolId: 'design-favicon', reason: 'Generate favicon & app icon pack', priority: 80 },
        );
        break;
      case 'image':
        detectedLabel = 'Raster Image';
        suggestions.push(
          { toolId: 'img-convert', reason: 'Convert to WebP, AVIF, JXL, PNG, JPG', badge: 'Best Match', priority: 100 },
          { toolId: 'img-compress', reason: 'Compress with MozJPEG / WebP / AVIF / OxiPNG', priority: 95 },
          { toolId: 'ai-bg-remove', reason: 'Remove solid/green-screen background (Chroma Key)', priority: 90 },
          { toolId: 'img-exif', reason: 'Inspect & strip EXIF metadata', priority: 86 },
          { toolId: 'img-paint', reason: 'Open in Pixel Image Editor & Drawing', priority: 84 },
          { toolId: 'ai-ocr', reason: 'Extract text (Local OCR)', priority: 82 },
          { toolId: 'img-edit', reason: 'Resize, rotate, filters & watermark', priority: 78 },
          { toolId: 'design-palette', reason: 'Extract dominant color palette', priority: 74 },
          { toolId: 'barcode-scan', reason: 'Scan QR code or barcode', priority: 72 },
          { toolId: 'img-compare', reason: 'Compare visually with another image', priority: 70 },
          { toolId: 'img-collage', reason: 'Combine into collage or stitched strip', priority: 68 },
          { toolId: 'img-stego', reason: 'Hide or reveal secret LSB message', priority: 64 },
        );
        break;
      case 'pdf':
        detectedLabel = 'PDF Document';
        suggestions.push(
          { toolId: 'pdf-viewer', reason: 'Read, zoom, search & open in other PDF tools', badge: 'Best Match', priority: 100 },
          { toolId: 'pdf-sign', reason: 'Sign or stamp image on PDF', priority: 96 },
          { toolId: 'pdf-compress', reason: 'Compress PDF size locally', priority: 92 },
          { toolId: 'pdf-to-images', reason: 'Render pages as PNG / JPEG / WebP ZIP', priority: 90 },
          { toolId: 'pdf-split', reason: 'Split or extract page ranges', priority: 88 },
          { toolId: 'pdf-organize', reason: 'Reorder, delete, duplicate or rotate pages', priority: 86 },
          { toolId: 'pdf-rotate', reason: 'Rotate PDF pages', priority: 84 },
          { toolId: 'pdf-text', reason: 'Extract text or build searchable OCR PDF', priority: 82 },
          { toolId: 'pdf-stamp', reason: 'Add watermark & page numbers', priority: 80 },
          { toolId: 'pdf-metadata', reason: 'Inspect, edit & strip metadata', priority: 78 },
          { toolId: 'pdf-images', reason: 'Extract raw embedded images', priority: 76 },
          { toolId: 'pdf-diff', reason: 'Compare against another PDF', priority: 74 },
          { toolId: 'pdf-unlock', reason: 'Unlock password-protected PDF', priority: 72 },
          { toolId: 'pdf-layout', reason: 'Crop margins or create 2-up / 4-up sheets', priority: 70 },
        );
        break;
      case 'video':
        detectedLabel = 'Video Clip';
        suggestions.push(
          { toolId: 'video-convert', reason: 'Convert container, codec & resolution', badge: 'Best Match', priority: 100 },
          { toolId: 'video-trim', reason: 'Trim clip & compress to target MB', priority: 92 },
          { toolId: 'video-crop', reason: 'Crop for 9:16, 1:1, or 16:9', priority: 88 },
          { toolId: 'audio-extract', reason: 'Extract audio track (MP3/WAV/FLAC)', priority: 84 },
          { toolId: 'video-frames', reason: 'Extract frames, burst ZIP & contact sheet', priority: 82 },
          { toolId: 'video-edit', reason: 'Merge, speed, reverse or rotate video', priority: 80 },
        );
        break;
      case 'audio':
        detectedLabel = 'Audio File';
        suggestions.push(
          { toolId: 'audio-extract', reason: 'Convert to MP3, WAV, OGG, FLAC, M4A', badge: 'Best Match', priority: 100 },
          { toolId: 'audio-edit', reason: 'Trim, merge, speed, fade & normalize', priority: 92 },
          { toolId: 'crypto-hash', reason: 'Compute checksum', priority: 50 },
        );
        break;
      case 'archive':
        detectedLabel = 'Compressed Archive';
        suggestions.push(
          { toolId: 'archive-extract', reason: 'Inspect tree & extract files', badge: 'Best Match', priority: 100 },
          { toolId: 'crypto-hash', reason: 'Verify archive checksum', priority: 65 },
        );
        break;
      case 'docx':
        detectedLabel = 'Word Document (.docx)';
        suggestions.push(
          { toolId: 'doc-viewer', reason: 'Read & search Word document with formatting', badge: 'Best Match', priority: 100 },
          { toolId: 'doc-converter', reason: 'Convert DOCX → PDF, HTML, Markdown', formatHint: 'docx', priority: 95 },
          { toolId: 'crypto-hash', reason: 'Compute checksum', priority: 50 },
        );
        break;
      case 'richdoc':
        detectedLabel = 'Rich Document / e-Book';
        suggestions.push(
          { toolId: 'doc-viewer', reason: 'Read ODT, RTF, EPUB or MHTML offline', badge: 'Best Match', priority: 100 },
          { toolId: 'crypto-hash', reason: 'Compute checksum', priority: 50 },
        );
        break;
      case 'spreadsheet':
        detectedLabel = 'Spreadsheet Workbook';
        suggestions.push(
          { toolId: 'sheet-viewer', reason: 'Inspect sheets, formulas, sort & filter', badge: 'Best Match', priority: 100 },
          { toolId: 'doc-data-converter', reason: 'Convert XLSX → CSV, JSON, YAML', formatHint: 'xlsx', priority: 92 },
          { toolId: 'doc-explorer', reason: 'Explore table & query JSONPath', priority: 86 },
        );
        break;
      case 'presentation':
        detectedLabel = 'Presentation Slide Deck';
        suggestions.push(
          { toolId: 'slides-viewer', reason: 'Present slides, thumbnails & speaker notes', badge: 'Best Match', priority: 100 },
          { toolId: 'crypto-hash', reason: 'Compute checksum', priority: 50 },
        );
        break;
      case 'data':
        detectedLabel = 'Structured Data File';
        suggestions.push(
          { toolId: 'sheet-viewer', reason: 'Open as sortable spreadsheet grid', badge: 'Best Match', priority: 100 },
          { toolId: 'doc-data-converter', reason: 'Convert CSV / JSON / YAML / TOML / XML / XLSX', priority: 96 },
          { toolId: 'calc-stats', reason: 'Plot 1D/2D data & compute summary statistics', priority: 90 },
          { toolId: 'text-formatter', reason: 'Format, validate & minify', priority: 88 },
        );
        break;
      case 'bib':
        detectedLabel = 'Bibliography File';
        suggestions.push(
          { toolId: 'doc-bibtex', reason: 'Clean & validate BibTeX', badge: 'Best Match', priority: 100 },
          { toolId: 'doc-citations', reason: 'Convert to APA, IEEE, MLA, Chicago', priority: 92 },
        );
        break;
      case 'encrypted':
        detectedLabel = 'Encrypted File';
        suggestions.push(
          { toolId: 'crypto-encrypt', reason: 'Decrypt file locally', badge: 'Best Match', priority: 100 },
          { toolId: 'crypto-hash', reason: 'Verify file hash', priority: 55 },
        );
        break;
      case 'text':
        detectedLabel = 'Text / Code File';
        suggestions.push(
          { toolId: 'doc-viewer', reason: 'Read with outline, search & line numbers', badge: 'Best Match', priority: 98 },
          { toolId: 'doc-converter', reason: 'Convert MD / HTML / TXT → PDF / DOCX', priority: 95 },
          { toolId: 'doc-markdown', reason: 'Edit Markdown with live preview', priority: 92 },
          { toolId: 'text-formatter', reason: 'Format & validate code', priority: 90 },
          { toolId: 'text-counter', reason: 'Word & character stats', priority: 80 },
          { toolId: 'crypto-hash', reason: 'Compute checksum', priority: 70 },
        );
        break;
      default:
        detectedLabel = 'Binary File';
        suggestions.push(
          { toolId: 'crypto-hash', reason: 'Compute BLAKE3 / SHA-256 / MD5 checksum', badge: 'Best Match', priority: 100 },
          { toolId: 'crypto-encrypt', reason: 'Encrypt locally with Age / AES-256', priority: 90 },
          { toolId: 'crypto-encode', reason: 'Encode to Base64 / Hex / Data URI', priority: 82 },
          { toolId: 'archive-create', reason: 'Compress into .zip / .7z / .tar.gz', priority: 76 },
        );
        break;
    }

    suggestions.push(
      { toolId: 'crypto-hash', reason: 'Compute file checksum', priority: 40 },
      { toolId: 'crypto-encrypt', reason: 'Encrypt locally', priority: 35 },
      { toolId: 'archive-create', reason: 'Pack into archive', priority: 30 },
    );
  }

  return {
    kind: isBatch ? 'files' : 'file',
    detectedLabel,
    summary,
    suggestions: dedupeSuggestions(suggestions).slice(0, 6),
  };
}

export const ZIP_BATCH_MAX_BYTES = 100 * 1024 * 1024; // 100 MB

export function isZipFile(file: LoadedFile): boolean {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const mime = (file.type || '').toLowerCase();
  const hasZipMagic =
    file.bytes.byteLength >= 4 &&
    file.bytes[0] === 0x50 &&
    file.bytes[1] === 0x4b &&
    (file.bytes[2] === 0x03 || file.bytes[2] === 0x05 || file.bytes[2] === 0x07);
  return ext === 'zip' || mime === 'application/zip' || hasZipMagic;
}

export interface ZipBatchAnalysis {
  kind: 'images' | 'pdfs';
  entryPaths: string[];
  detectedLabel: string;
  summary: string;
  suggestions: SmartSuggestion[];
}

function isIgnoredArchiveEntry(name: string): boolean {
  const normalized = name.replace(/\\/g, '/').trim();
  if (!normalized || normalized.endsWith('/')) return true;
  if (normalized.startsWith('/') || /^[a-zA-Z]:/.test(normalized)) return true;
  const parts = normalized.split('/');
  if (parts.some((p) => p === '__MACOSX' || p === '..')) return true;
  const base = parts[parts.length - 1] ?? '';
  if (!base || base === '.DS_Store' || base === 'Thumbs.db' || base.startsWith('._')) return true;
  return false;
}

function classifyArchiveEntryExt(name: string): 'image' | 'heic' | 'pdf' | 'other' {
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  if (ext === 'heic' || ext === 'heif') return 'heic';
  if (['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'ico', 'avif', 'jxl', 'svg'].includes(ext)) {
    return 'image';
  }
  if (ext === 'pdf') return 'pdf';
  return 'other';
}

/**
 * Checks whether all real files inside a ZIP (< 100 MB) share a single batchable family
 * (e.g. all images or all PDFs), returning batch tool suggestions that unpack & feed the ZIP.
 */
export function detectZipBatchFromEntries(
  entries: { name?: string; path?: string; isDir?: boolean }[],
  zipName: string,
  zipBytes: number,
): ZipBatchAnalysis | null {
  if (zipBytes >= ZIP_BATCH_MAX_BYTES) return null;
  const realPaths = entries
    .filter((e) => !e.isDir)
    .map((e) => e.path ?? e.name ?? '')
    .filter((p) => !isIgnoredArchiveEntry(p));
  if (realPaths.length === 0 || realPaths.length > 500) return null;

  const cats = realPaths.map(classifyArchiveEntryExt);
  const allImages = cats.every((c) => c === 'image' || c === 'heic');
  const allPdfs = cats.every((c) => c === 'pdf');
  const count = realPaths.length;

  if (allImages) {
    const hasHeic = cats.includes('heic');
    return {
      kind: 'images',
      entryPaths: realPaths,
      detectedLabel: hasHeic
        ? `ZIP of ${count} ${count === 1 ? 'Image' : 'Images'} (incl. HEIC · Batch)`
        : `ZIP of ${count} ${count === 1 ? 'Image' : 'Images'} (Batch)`,
      summary: `${zipName} · ${count} ${count === 1 ? 'image' : 'images'} · ${formatBytes(zipBytes)}`,
      suggestions: [
        {
          toolId: 'img-convert',
          reason: `Batch convert all ${count} images from ZIP`,
          badge: 'ZIP Batch',
          extractZipForBatch: true,
          priority: 105,
        },
        {
          toolId: 'img-compress',
          reason: `Batch compress all ${count} images from ZIP`,
          badge: 'ZIP Batch',
          extractZipForBatch: true,
          priority: 102,
        },
        {
          toolId: 'img-exif',
          reason: `Batch strip EXIF from all ${count} images`,
          badge: 'ZIP Batch',
          extractZipForBatch: true,
          priority: 98,
        },
        {
          toolId: 'ai-ocr',
          reason: `Batch OCR across all ${count} images`,
          badge: 'ZIP Batch',
          extractZipForBatch: true,
          priority: 94,
        },
        {
          toolId: 'pdf-from-images',
          reason: `Combine all ${count} images into 1 PDF`,
          badge: 'ZIP Batch',
          extractZipForBatch: true,
          priority: 90,
        },
        {
          toolId: 'archive-extract',
          reason: 'Inspect archive tree & extract files',
          priority: 85,
        },
      ],
    };
  }

  if (allPdfs) {
    return {
      kind: 'pdfs',
      entryPaths: realPaths,
      detectedLabel: `ZIP of ${count} ${count === 1 ? 'PDF' : 'PDFs'} (Batch)`,
      summary: `${zipName} · ${count} ${count === 1 ? 'PDF' : 'PDFs'} · ${formatBytes(zipBytes)}`,
      suggestions: [
        {
          toolId: 'pdf-merge',
          reason: `Merge all ${count} PDFs from ZIP into one`,
          badge: 'ZIP Batch',
          extractZipForBatch: true,
          priority: 105,
        },
        {
          toolId: 'pdf-compress',
          reason: `Batch compress all ${count} PDFs from ZIP`,
          badge: 'ZIP Batch',
          extractZipForBatch: true,
          priority: 102,
        },
        {
          toolId: 'pdf-rotate',
          reason: `Batch rotate all ${count} PDFs from ZIP`,
          badge: 'ZIP Batch',
          extractZipForBatch: true,
          priority: 98,
        },
        {
          toolId: 'pdf-stamp',
          reason: `Batch watermark all ${count} PDFs from ZIP`,
          badge: 'ZIP Batch',
          extractZipForBatch: true,
          priority: 94,
        },
        {
          toolId: 'archive-extract',
          reason: 'Inspect archive tree & extract files',
          priority: 85,
        },
      ],
    };
  }

  return null;
}
