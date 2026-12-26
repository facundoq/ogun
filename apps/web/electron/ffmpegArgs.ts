import { basename } from 'node:path';

export const ALLOWED_MEDIA_OUTPUT_EXTENSIONS = new Set([
  'mp4',
  'webm',
  'mov',
  'mkv',
  'avi',
  'wmv',
  'gif',
  'mp3',
  'wav',
  'ogg',
  'flac',
  'm4a',
]);

export const MAX_NATIVE_FFMPEG_INPUT_BYTES = 2 * 1024 * 1024 * 1024; // 2 GiB
const MAX_FFMPEG_ARGS = 32;
const MAX_TIME_SECONDS = 864_000; // 10 days

const ALLOWED_VIDEO_CODECS = new Set([
  'libx264',
  'libx265',
  'libvpx',
  'libvpx-vp9',
  'libsvtav1',
  'mpeg4',
  'copy',
]);

const ALLOWED_PRESETS = new Set(['veryfast', 'fast', '8']);

const ALLOWED_CROP_FILTERS = new Set([
  "crop='min(iw,ih)':'min(iw,ih)'",
  "crop='min(iw,ih*9/16)':'min(ih,iw*16/9)'",
  "crop='min(iw,ih*16/9)':'min(ih,iw*9/16)'",
]);

export function sanitizeLeafName(name: string, fallback: string): string {
  const withoutDirs = String(name || '').split(/[/\\]/).pop() ?? '';
  const leaf = basename(withoutDirs)
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/\.{2,}/g, '_')
    .replace(/^\.+/, '');
  return leaf.length > 0 && leaf !== '.' && leaf !== '..' ? leaf : fallback;
}

export function validateOutputFilename(name: string, fallback = 'output.mp4'): string {
  const safe = sanitizeLeafName(name, fallback);
  const dotIdx = safe.lastIndexOf('.');
  if (dotIdx <= 0 || dotIdx === safe.length - 1) {
    throw new Error(`Invalid native FFmpeg output filename: "${safe}".`);
  }
  const ext = safe.slice(dotIdx + 1).toLowerCase();
  if (!ALLOWED_MEDIA_OUTPUT_EXTENSIONS.has(ext)) {
    throw new Error(`Disallowed native FFmpeg output extension: ".${ext}".`);
  }
  return safe;
}

export function isTrustedElectronUrl(url: string, isPackaged: boolean): boolean {
  if (typeof url !== 'string' || url.length === 0) return false;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol === 'capacitor-electron:') {
    return true;
  }
  if (
    !isPackaged &&
    parsed.protocol === 'http:' &&
    (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
  ) {
    return true;
  }
  return false;
}

function splitFilterClauses(expr: string): string[] {
  const clauses: string[] = [];
  let current = '';
  let inSingleQuote = false;
  for (let i = 0; i < expr.length; i++) {
    const ch = expr[i];
    if (ch === ';' || ch === '"' || ch === '\\') {
      throw new Error(`Disallowed character in FFmpeg video filter: "${ch}".`);
    }
    if (ch === "'") {
      inSingleQuote = !inSingleQuote;
      current += ch;
      continue;
    }
    if (ch === ',' && !inSingleQuote) {
      if (current.length === 0) {
        throw new Error('Empty clause in FFmpeg video filter.');
      }
      clauses.push(current);
      current = '';
      continue;
    }
    current += ch;
  }
  if (inSingleQuote) {
    throw new Error('Unclosed quote in FFmpeg video filter.');
  }
  if (current.length === 0) {
    throw new Error('Empty clause in FFmpeg video filter.');
  }
  clauses.push(current);
  return clauses;
}

function isValidScaleDimension(token: string): boolean {
  if (!/^\d{2,4}$/.test(token)) return false;
  const n = Number(token);
  return Number.isInteger(n) && n >= 16 && n <= 7680;
}

function validateVideoFilter(vf: string): void {
  if (!vf || vf.length > 256 || /movie|amovie|sendcmd|lavfi/i.test(vf)) {
    throw new Error(`Disallowed FFmpeg video filter: "${vf}".`);
  }
  const clauses = splitFilterClauses(vf);
  if (clauses.length < 1 || clauses.length > 2) {
    throw new Error('FFmpeg video filter must contain 1 or 2 clauses.');
  }
  for (const clause of clauses) {
    if (ALLOWED_CROP_FILTERS.has(clause)) {
      continue;
    }
    const maxHeightMatch = clause.match(/^scale=-2:'min\(ih,(\d{2,4})\)'$/);
    if (maxHeightMatch) {
      if (!isValidScaleDimension(maxHeightMatch[1])) {
        throw new Error(`Invalid FFmpeg maxHeight scale dimension: "${clause}".`);
      }
      continue;
    }
    const scaleMatch = clause.match(/^scale=(-2|\d{2,4}):(-2|\d{2,4})$/);
    if (scaleMatch) {
      const [, w, h] = scaleMatch;
      if (w === '-2' && h === '-2') {
        throw new Error(`Invalid FFmpeg scale dimensions: "${clause}".`);
      }
      if ((w !== '-2' && !isValidScaleDimension(w)) || (h !== '-2' && !isValidScaleDimension(h))) {
        throw new Error(`FFmpeg scale dimensions out of range: "${clause}".`);
      }
      continue;
    }
    throw new Error(`Disallowed FFmpeg video filter clause: "${clause}".`);
  }
}

function validateNumericTime(value: string, flag: string, allowZero: boolean): void {
  if (!/^\d+(?:\.\d+)?$/.test(value)) {
    throw new Error(`Invalid numeric value for ${flag}: "${value}".`);
  }
  const num = Number(value);
  const minOk = allowZero ? num >= 0 : num > 0;
  if (!Number.isFinite(num) || !minOk || num > MAX_TIME_SECONDS) {
    throw new Error(`Out-of-range numeric value for ${flag}: "${value}".`);
  }
}

export function validateNativeFfmpegArgs(rawArgs: unknown): string[] {
  if (!Array.isArray(rawArgs) || rawArgs.length < 3 || rawArgs.length > MAX_FFMPEG_ARGS) {
    throw new Error('Invalid native FFmpeg arguments array.');
  }

  const args: string[] = [];
  for (const item of rawArgs) {
    if (typeof item !== 'string' || item.length === 0 || /[\0\r\n]/.test(item)) {
      throw new Error('Invalid token in native FFmpeg arguments.');
    }
    args.push(item);
  }

  if (args[args.length - 1] !== '__OUTPUT__') {
    throw new Error('Native FFmpeg arguments must end with "__OUTPUT__".');
  }

  const body = args.slice(0, -1);
  const seenFlags = new Set<string>();
  let inputCount = 0;

  let i = 0;
  while (i < body.length) {
    const flag = body[i];
    if (flag === '__OUTPUT__') {
      throw new Error('"__OUTPUT__" may only appear as the final FFmpeg argument.');
    }
    if (flag === '__INPUT__') {
      throw new Error('Unexpected positional "__INPUT__" token in FFmpeg arguments.');
    }
    if (!flag.startsWith('-')) {
      throw new Error(`Unexpected positional FFmpeg argument: "${flag}".`);
    }
    if (seenFlags.has(flag)) {
      throw new Error(`Duplicate FFmpeg flag is not allowed: "${flag}".`);
    }
    seenFlags.add(flag);

    if (flag === '-an' || flag === '-vn') {
      i += 1;
      continue;
    }

    const value = body[i + 1];
    if (value === undefined) {
      throw new Error(`Missing value for FFmpeg flag "${flag}".`);
    }

    switch (flag) {
      case '-i':
        if (value !== '__INPUT__') {
          throw new Error('FFmpeg input must be the exact "__INPUT__" placeholder.');
        }
        inputCount += 1;
        break;
      case '-ss':
        validateNumericTime(value, '-ss', true);
        break;
      case '-t':
        validateNumericTime(value, '-t', false);
        break;
      case '-vf':
        validateVideoFilter(value);
        break;
      case '-c:v':
        if (!ALLOWED_VIDEO_CODECS.has(value)) {
          throw new Error(`Disallowed video codec: "${value}".`);
        }
        break;
      case '-preset':
        if (!ALLOWED_PRESETS.has(value)) {
          throw new Error(`Disallowed encoder preset: "${value}".`);
        }
        break;
      case '-pix_fmt':
        if (value !== 'yuv420p') {
          throw new Error(`Disallowed pixel format: "${value}".`);
        }
        break;
      case '-tag:v':
        if (value !== 'hvc1') {
          throw new Error(`Disallowed video tag: "${value}".`);
        }
        break;
      case '-b:v':
        if (value !== '0' && value !== '1M') {
          const match = value.match(/^(\d{3,6})k$/);
          const kbps = match ? Number(match[1]) : NaN;
          if (!match || !Number.isInteger(kbps) || kbps < 128 || kbps > 500_000) {
            throw new Error(`Disallowed video bitrate: "${value}".`);
          }
        }
        break;
      case '-crf': {
        if (!/^\d{1,2}$/.test(value)) {
          throw new Error(`Disallowed CRF value: "${value}".`);
        }
        const crf = Number(value);
        if (crf < 0 || crf > 63) {
          throw new Error(`CRF value out of range: "${value}".`);
        }
        break;
      }
      case '-q:v': {
        if (!/^\d{1,2}$/.test(value)) {
          throw new Error(`Disallowed quality value: "${value}".`);
        }
        const q = Number(value);
        if (q < 1 || q > 31) {
          throw new Error(`Quality value out of range: "${value}".`);
        }
        break;
      }
      case '-c:a':
        if (value !== 'libvorbis') {
          throw new Error(`Disallowed audio codec: "${value}".`);
        }
        break;
      case '-movflags':
        if (value !== '+faststart') {
          throw new Error(`Disallowed movflags value: "${value}".`);
        }
        break;
      default:
        throw new Error(`Disallowed FFmpeg flag: "${flag}".`);
    }

    i += 2;
  }

  if (inputCount !== 1) {
    throw new Error('Native FFmpeg arguments must include "-i __INPUT__" exactly once.');
  }

  return args;
}
