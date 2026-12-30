import type { LoadedFile } from '../components/ui/FileDropzone';
import { engines, type BinaryResult } from '../engines';
import {
  computeCompoundInterest,
  type CompoundingFrequency,
  type ContributionFrequency,
  type ContributionTiming,
} from '../engines/compoundInterest';
import {
  encodeAdvancedImage,
  normalizeImageInput,
  type AdvancedImageFormat,
} from '../engines/imageCodecs';
import { mediaEngine, type AudioOutputFormat, type VideoOutputFormat } from '../engines/media';
import type {
  CodegenTarget,
  EncodingFormat,
  EncryptionAlgorithm,
  HashAlgorithm,
  LineOptions,
  TotpAlgorithm,
} from '../engines/types';
import { analyzeUrl } from '../engines/urlInspector';
import type { ToolHandoff } from '../platform/handoff';
import { buildTesseractWorkerOptions } from '../platform/modelCache';
import {
  getDefaultParams,
  inferDataTypeFromMime,
  type ToolDataType,
} from '../registry/toolSpecs';
import { getToolById } from '../registry/tools';
import type { WorkflowArtifact, WorkflowStep } from './types';

function replaceExtension(filename: string | undefined, ext: string, fallbackStem = 'output'): string {
  const leaf = (filename || '').replace(/^.*[\\/]/, '');
  const stem = leaf.replace(/\.[^./\\]+$/, '') || fallbackStem;
  const cleanExt = ext.replace(/^\./, '') || 'bin';
  return `${stem}.${cleanExt}`;
}

export function artifactToText(artifact: WorkflowArtifact): string {
  if (artifact.kind === 'text') return artifact.text;
  if (artifact.kind === 'file') {
    return new TextDecoder('utf-8', { fatal: false }).decode(artifact.file.bytes);
  }
  if (artifact.kind === 'files' && artifact.files[0]) {
    return new TextDecoder('utf-8', { fatal: false }).decode(artifact.files[0].bytes);
  }
  return '';
}

export function artifactToFile(
  artifact: WorkflowArtifact,
  fallbackName = 'input.txt',
): LoadedFile {
  if (artifact.kind === 'file') return artifact.file;
  if (artifact.kind === 'files' && artifact.files[0]) return artifact.files[0];
  if (artifact.kind === 'text') {
    const bytes = new TextEncoder().encode(artifact.text);
    return {
      name: artifact.filename || fallbackName,
      size: bytes.byteLength,
      type: artifact.mimeType || 'text/plain',
      bytes,
    };
  }
  throw new Error('This step requires a file or text input.');
}

export function artifactToFiles(artifact: WorkflowArtifact): LoadedFile[] {
  if (artifact.kind === 'files') return artifact.files;
  if (artifact.kind === 'file') return [artifact.file];
  if (artifact.kind === 'text') return [artifactToFile(artifact)];
  return [];
}

export function artifactToHandoffPayload(
  artifact: WorkflowArtifact,
): Partial<Pick<ToolHandoff, 'text' | 'files' | 'formatHint'>> {
  if (artifact.kind === 'text') {
    return { text: artifact.text };
  }
  if (artifact.kind === 'file') {
    return { files: [artifact.file] };
  }
  if (artifact.kind === 'files' && artifact.files.length > 0) {
    return { files: artifact.files };
  }
  return {};
}

function binaryResultToArtifact(
  res: BinaryResult,
  sourceName: string | undefined,
  explicitType?: ToolDataType,
): WorkflowArtifact {
  const filename = replaceExtension(sourceName, res.suggestedExt || 'bin');
  const dataType = explicitType ?? inferDataTypeFromMime(res.mimeType, filename);
  return {
    kind: 'file',
    dataType,
    file: {
      name: filename,
      size: res.bytes.byteLength,
      type: res.mimeType,
      bytes: res.bytes,
    },
  };
}

function strParam(params: Record<string, string | number | boolean>, key: string, fallback = ''): string {
  const v = params[key];
  return v === undefined ? fallback : String(v);
}

function numParam(params: Record<string, string | number | boolean>, key: string, fallback = 0): number {
  const v = Number(params[key]);
  return Number.isFinite(v) ? v : fallback;
}

function boolParam(params: Record<string, string | number | boolean>, key: string, fallback = false): boolean {
  const v = params[key];
  if (typeof v === 'boolean') return v;
  if (v === 'true') return true;
  if (v === 'false') return false;
  return fallback;
}

export async function executeAutoStep(
  step: WorkflowStep,
  input: WorkflowArtifact,
): Promise<WorkflowArtifact> {
  const params = { ...getDefaultParams(step.toolId), ...step.params };
  const toolName = getToolById(step.toolId).name;

  switch (step.toolId) {
    // ── Crypto & Security ──
    case 'crypto-hash': {
      const f = artifactToFile(input, 'input.txt');
      const algo = strParam(params, 'algorithm', 'sha256') as HashAlgorithm;
      const res = await engines.crypto.hashBytes(f.bytes, algo);
      return { kind: 'text', dataType: 'text', text: res.hex, filename: 'hash.txt', mimeType: 'text/plain' };
    }
    case 'crypto-id': {
      const format = strParam(params, 'format', 'uuidv7') as 'uuidv4' | 'uuidv7' | 'ulid' | 'nanoid';
      const ids = await engines.crypto.generateIds({
        format,
        count: Math.max(1, numParam(params, 'count', 5)),
        length: numParam(params, 'length', 21),
        uppercase: boolParam(params, 'uppercase', false),
      });
      return { kind: 'text', dataType: 'text', text: ids.join('\n'), filename: 'ids.txt', mimeType: 'text/plain' };
    }
    case 'crypto-password': {
      const mode = strParam(params, 'mode', 'password');
      const length = Math.max(4, numParam(params, 'length', 20));
      const count = Math.max(1, numParam(params, 'count', 5));
      if (mode === 'passphrase') {
        const res = await engines.crypto.generatePassphrases({
          words: length,
          separator: '-',
          capitalize: true,
          includeNumber: true,
          count,
        });
        return { kind: 'text', dataType: 'text', text: res.passphrases.join('\n'), filename: 'passphrases.txt', mimeType: 'text/plain' };
      }
      if (mode === 'pin') {
        const pins = await engines.crypto.generatePins(length, count);
        return { kind: 'text', dataType: 'text', text: pins.join('\n'), filename: 'pins.txt', mimeType: 'text/plain' };
      }
      const res = await engines.crypto.generatePasswords({
        length,
        uppercase: true,
        lowercase: true,
        digits: true,
        symbols: boolParam(params, 'symbols', true),
        excludeAmbiguous: false,
        count,
      });
      return { kind: 'text', dataType: 'text', text: res.passwords.join('\n'), filename: 'passwords.txt', mimeType: 'text/plain' };
    }
    case 'crypto-jwt': {
      const res = await engines.crypto.decodeJwt(artifactToText(input).trim());
      return {
        kind: 'text',
        dataType: 'data',
        text: JSON.stringify(res, null, 2),
        filename: 'jwt-claims.json',
        mimeType: 'application/json',
      };
    }
    case 'crypto-encode': {
      const direction = strParam(params, 'direction', 'encode');
      const format = strParam(params, 'format', 'base64') as EncodingFormat;
      if (direction === 'decode') {
        const decodedBytes = await engines.crypto.decodeBytes(artifactToText(input).trim(), format);
        const decodedText = new TextDecoder('utf-8', { fatal: false }).decode(decodedBytes);
        return { kind: 'text', dataType: 'text', text: decodedText, filename: 'decoded.txt', mimeType: 'text/plain' };
      }
      const f = artifactToFile(input, 'input.bin');
      const encoded = await engines.crypto.encodeBytes(f.bytes, format);
      return { kind: 'text', dataType: 'text', text: encoded, filename: 'encoded.txt', mimeType: 'text/plain' };
    }
    case 'crypto-encrypt': {
      const f = artifactToFile(input, 'secret.txt');
      const passphrase = strParam(params, 'passphrase');
      if (!passphrase) throw new Error(`${toolName} requires a passphrase parameter.`);
      const action = strParam(params, 'action', 'encrypt');
      if (action === 'decrypt') {
        const out = await engines.crypto.decryptBytes(f.bytes, passphrase);
        return binaryResultToArtifact(out, f.name, 'file');
      }
      const algo = strParam(params, 'algorithm', 'age-armor') as EncryptionAlgorithm;
      const out = await engines.crypto.encryptBytes(f.bytes, passphrase, algo);
      return binaryResultToArtifact(out, f.name, 'file');
    }
    case 'crypto-keygen': {
      const res = await engines.crypto.generateSshKeypair({
        comment: strParam(params, 'comment', 'user@ogun.local'),
      });
      return {
        kind: 'text',
        dataType: 'text',
        text: `${res.publicKeyOpenssh}\n\n${res.privateKeyOpenssh}`,
        filename: 'id_ed25519.txt',
        mimeType: 'text/plain',
      };
    }

    // ── Text & Code ──
    case 'text-formatter': {
      const raw = artifactToText(input);
      const language = strParam(params, 'language', 'json');
      const indent = numParam(params, 'indent', 2);
      const minify = boolParam(params, 'minify', false);
      const isJsFmt = ['javascript', 'typescript', 'html', 'css', 'yaml'].includes(language);
      const formatted = isJsFmt
        ? await engines.text.formatCodeJs(raw, language, indent)
        : await engines.text.formatRust(raw, language, minify, indent);
      const extMap: Record<string, string> = {
        json: 'json',
        yaml: 'yaml',
        xml: 'xml',
        sql: 'sql',
        javascript: 'js',
        typescript: 'ts',
        html: 'html',
        css: 'css',
        csv: 'csv',
      };
      return {
        kind: 'text',
        dataType: 'text',
        text: formatted,
        filename: `formatted.${extMap[language] ?? 'txt'}`,
        mimeType: 'text/plain',
      };
    }
    case 'text-counter': {
      const stats = await engines.text.analyzeText(artifactToText(input));
      return {
        kind: 'text',
        dataType: 'data',
        text: JSON.stringify(stats, null, 2),
        filename: 'text-metrics.json',
        mimeType: 'application/json',
      };
    }
    case 'text-case': {
      const out = await engines.text.convertCase(artifactToText(input), strParam(params, 'style', 'camel'));
      return { kind: 'text', dataType: 'text', text: out, filename: 'converted.txt', mimeType: 'text/plain' };
    }
    case 'text-diff': {
      const diff = await engines.text.diffTexts(
        strParam(params, 'baseline', ''),
        artifactToText(input),
        boolParam(params, 'patience', false),
      );
      return { kind: 'text', dataType: 'text', text: diff.unified, filename: 'changes.diff', mimeType: 'text/plain' };
    }
    case 'text-regex': {
      const res = await engines.text.testRegex(
        strParam(params, 'pattern', '\\w+'),
        strParam(params, 'flags', 'g'),
        artifactToText(input),
        strParam(params, 'replacement') || undefined,
      );
      const out =
        res.replaced !== null ? res.replaced : res.matches.map((m) => m.value).join('\n');
      return { kind: 'text', dataType: 'text', text: out, filename: 'regex-output.txt', mimeType: 'text/plain' };
    }
    case 'text-cron': {
      const res = await engines.text.inspectCron(artifactToText(input).trim(), numParam(params, 'count', 6));
      return {
        kind: 'text',
        dataType: 'data',
        text: JSON.stringify(res, null, 2),
        filename: 'cron.json',
        mimeType: 'application/json',
      };
    }
    case 'text-lines': {
      const out = await engines.text.transformLines(artifactToText(input), {
        sort: strParam(params, 'sort', 'asc') as LineOptions['sort'],
        deduplicate: boolParam(params, 'deduplicate', true),
        trim: boolParam(params, 'trim', true),
        removeEmpty: boolParam(params, 'removeEmpty', true),
      });
      return { kind: 'text', dataType: 'text', text: out, filename: 'lines.txt', mimeType: 'text/plain' };
    }
    case 'text-replace': {
      const res = await engines.text.findAndReplace(artifactToText(input), {
        find: strParam(params, 'find', ''),
        replace: strParam(params, 'replace', ''),
        isRegex: boolParam(params, 'isRegex', false),
        caseInsensitive: boolParam(params, 'caseInsensitive', false),
      });
      return { kind: 'text', dataType: 'text', text: res.output, filename: 'replaced.txt', mimeType: 'text/plain' };
    }
    case 'text-slug': {
      const raw = artifactToText(input);
      const out =
        strParam(params, 'mode', 'slug') === 'filename'
          ? await engines.text.sanitizeFilename(raw)
          : await engines.text.sanitizeSlug(raw, strParam(params, 'separator', '-'));
      return { kind: 'text', dataType: 'text', text: out, filename: 'slug.txt', mimeType: 'text/plain' };
    }
    case 'text-accents': {
      const out = await engines.text.stripDiacritics(artifactToText(input), strParam(params, 'form', 'ascii'));
      return { kind: 'text', dataType: 'text', text: out, filename: 'ascii.txt', mimeType: 'text/plain' };
    }
    case 'text-lorem': {
      const unit = strParam(params, 'unit', 'paragraphs');
      const count = Math.max(1, numParam(params, 'count', 3));
      if (unit === 'json') {
        const json = await engines.text.generateFakeJson(count);
        return { kind: 'text', dataType: 'data', text: json, filename: 'mock.json', mimeType: 'application/json' };
      }
      const txt = await engines.text.generateLorem(count, unit as 'paragraphs' | 'sentences' | 'words');
      return { kind: 'text', dataType: 'text', text: txt, filename: 'lorem.txt', mimeType: 'text/plain' };
    }
    case 'text-md-table': {
      const md = await engines.text.csvToMarkdownTable(artifactToText(input), strParam(params, 'delimiter', ','));
      return { kind: 'text', dataType: 'text', text: md, filename: 'table.md', mimeType: 'text/markdown' };
    }

    // ── Math, Network, Dev, Time & Everyday ──
    case 'calc-scientific': {
      const res = await engines.util.evalExpression(artifactToText(input).trim() || '0');
      return { kind: 'text', dataType: 'text', text: String(res), filename: 'calc.txt', mimeType: 'text/plain' };
    }
    case 'calc-units': {
      const val = Number.parseFloat(artifactToText(input).trim()) || 1;
      const res = await engines.util.convertUnit(
        strParam(params, 'category', 'length'),
        val,
        strParam(params, 'from', 'km'),
        strParam(params, 'to', 'mi'),
      );
      return { kind: 'text', dataType: 'text', text: String(res.output), filename: 'unit.txt', mimeType: 'text/plain' };
    }
    case 'calc-compound': {
      const raw = artifactToText(input).replace(/[$€£¥,\s]/g, '');
      const parsed = Number.parseFloat(raw);
      const principal =
        Number.isFinite(parsed) && parsed >= 0 ? parsed : numParam(params, 'principal', 10000);
      const res = computeCompoundInterest({
        principal,
        annualRatePercent: numParam(params, 'annualRatePercent', 7),
        years: Math.round(numParam(params, 'years', 10)),
        compoundingFrequency: strParam(params, 'compoundingFrequency', 'monthly') as CompoundingFrequency,
        contributionAmount: numParam(params, 'contributionAmount', 200),
        contributionFrequency: strParam(params, 'contributionFrequency', 'monthly') as ContributionFrequency,
        contributionTiming: strParam(params, 'contributionTiming', 'end') as ContributionTiming,
        inflationRatePercent: numParam(params, 'inflationRatePercent', 0),
      });
      return {
        kind: 'text',
        dataType: 'data',
        text: JSON.stringify(res, null, 2),
        filename: 'compound-interest.json',
        mimeType: 'application/json',
      };
    }
    case 'calc-subnet': {
      const res = await engines.util.calculateSubnet(artifactToText(input).trim());
      return { kind: 'text', dataType: 'data', text: JSON.stringify(res, null, 2), filename: 'subnet.json', mimeType: 'application/json' };
    }
    case 'calc-programmer': {
      const res = await engines.util.programmerConvert(artifactToText(input).trim());
      return { kind: 'text', dataType: 'data', text: JSON.stringify(res, null, 2), filename: 'bases.json', mimeType: 'application/json' };
    }
    case 'calc-chmod': {
      const raw = artifactToText(input).trim() || '755';
      const res = /^[0-7]{3,4}$/.test(raw)
        ? await engines.util.chmodOctal(raw)
        : await engines.util.chmodSymbolic(raw);
      return { kind: 'text', dataType: 'data', text: JSON.stringify(res, null, 2), filename: 'chmod.json', mimeType: 'application/json' };
    }
    case 'barcode-generate': {
      const content = artifactToText(input).trim() || 'https://ogun.download';
      const format = strParam(params, 'format', 'qr');
      const generated = await engines.util.generateBarcode(content, {
        format,
        scale: numParam(params, 'scale', 6),
      });
      return {
        kind: 'file',
        dataType: 'image',
        file: {
          name: `ogun-${format}.png`,
          size: generated.pngBytes.byteLength,
          type: 'image/png',
          bytes: generated.pngBytes,
        },
      };
    }
    case 'calc-date': {
      const fromDate = artifactToText(input).trim() || new Date().toISOString().slice(0, 10);
      const res = await engines.util.dateDiff(fromDate, strParam(params, 'toDate', '2026-12-31'));
      return { kind: 'text', dataType: 'data', text: JSON.stringify(res, null, 2), filename: 'date-diff.json', mimeType: 'application/json' };
    }
    case 'calc-timestamp': {
      const res = await engines.util.inspectTimestamp(artifactToText(input).trim() || 'now');
      return { kind: 'text', dataType: 'data', text: JSON.stringify(res, null, 2), filename: 'timestamp.json', mimeType: 'application/json' };
    }
    case 'barcode-scan': {
      const f = artifactToFile(input, 'barcode.png');
      const decoded = await engines.util.decodeBarcode(f.bytes);
      return { kind: 'text', dataType: 'text', text: decoded.text, filename: 'decoded-barcode.txt', mimeType: 'text/plain' };
    }
    case 'calc-bill': {
      const subtotal = Number.parseFloat(artifactToText(input).trim()) || 100;
      const res = await engines.util.computeSplitBill({
        subtotal,
        taxPercent: numParam(params, 'taxPercent', 8),
        tipPercent: numParam(params, 'tipPercent', 15),
        discountPercent: numParam(params, 'discountPercent', 0),
        people: Math.max(1, numParam(params, 'people', 2)),
      });
      return { kind: 'text', dataType: 'data', text: JSON.stringify(res, null, 2), filename: 'bill-split.json', mimeType: 'application/json' };
    }

    // ── Design & Color ──
    case 'design-contrast': {
      const fg = artifactToText(input).trim() || '#0F172A';
      const res = await engines.util.checkWcagContrast(fg, strParam(params, 'bg', '#FFFFFF'));
      return { kind: 'text', dataType: 'data', text: JSON.stringify(res, null, 2), filename: 'wcag.json', mimeType: 'application/json' };
    }
    case 'design-aspect': {
      const raw = artifactToText(input).trim();
      const match = raw.match(/(\d+)\s*[x×:,/]\s*(\d+)/i);
      const w = match ? Number(match[1]) : numParam(params, 'width', 1920);
      const h = match ? Number(match[2]) : numParam(params, 'height', 1080);
      const res = await engines.util.computeAspectRatio(w, h);
      return { kind: 'text', dataType: 'data', text: JSON.stringify(res, null, 2), filename: 'aspect.json', mimeType: 'application/json' };
    }
    case 'design-color': {
      const hex = artifactToText(input).trim() || '#EA580C';
      const res = await engines.img.convertColor(hex);
      return { kind: 'text', dataType: 'data', text: JSON.stringify(res, null, 2), filename: 'color.json', mimeType: 'application/json' };
    }
    case 'design-palette': {
      const f = artifactToFile(input, 'image.png');
      const norm = await normalizeImageInput(f.bytes, f.name, f.type);
      const swatches = await engines.img.extractPalette(norm.bytes, numParam(params, 'count', 6));
      return { kind: 'text', dataType: 'data', text: JSON.stringify(swatches, null, 2), filename: 'palette.json', mimeType: 'application/json' };
    }
    case 'design-favicon': {
      const f = artifactToFile(input, 'logo.png');
      const norm = await normalizeImageInput(f.bytes, f.name, f.type);
      const out = await engines.img.generateFaviconPack(norm.bytes, strParam(params, 'appName', 'ogun app'));
      return binaryResultToArtifact(out, 'favicons.zip', 'archive');
    }
    case 'design-svgo': {
      const res = await engines.text.optimizeSvg(artifactToText(input), boolParam(params, 'multipass', true));
      return { kind: 'text', dataType: 'text', text: res.data, filename: 'optimized.svg', mimeType: 'image/svg+xml' };
    }

    // ── Docs & Data ──
    case 'doc-data-converter': {
      const f = artifactToFile(input, `data.${strParam(params, 'from', 'csv')}`);
      const to = strParam(params, 'to', 'json');
      const out = await engines.doc.convertStructuredData(f.bytes, strParam(params, 'from', 'csv'), to);
      if (to === 'xlsx') {
        return binaryResultToArtifact(out, f.name, 'data');
      }
      return {
        kind: 'text',
        dataType: 'data',
        text: new TextDecoder().decode(out.bytes),
        filename: replaceExtension(f.name, out.suggestedExt || to),
        mimeType: out.mimeType,
      };
    }
    case 'doc-bibtex': {
      const res = await engines.doc.cleanBibtex(
        artifactToText(input),
        boolParam(params, 'sort', true),
        boolParam(params, 'deduplicate', true),
      );
      return { kind: 'text', dataType: 'text', text: res.formatted, filename: 'cleaned.bib', mimeType: 'application/x-bibtex' };
    }
    case 'doc-citations': {
      const out = await engines.doc.convertCitations(
        artifactToText(input),
        strParam(params, 'from', 'bibtex'),
        strParam(params, 'to', 'apa'),
      );
      return { kind: 'text', dataType: 'text', text: out, filename: 'citations.txt', mimeType: 'text/plain' };
    }
    case 'doc-converter': {
      const f = artifactToFile(input, `document.${strParam(params, 'from', 'markdown')}`);
      const to = strParam(params, 'to', 'pdf');
      const out = await engines.doc.convertDocument(f.bytes, strParam(params, 'from', 'markdown'), to);
      if (to === 'pdf') return binaryResultToArtifact(out, f.name, 'pdf');
      if (to === 'docx') return binaryResultToArtifact(out, f.name, 'document');
      return {
        kind: 'text',
        dataType: 'document',
        text: new TextDecoder().decode(out.bytes),
        filename: replaceExtension(f.name, out.suggestedExt || to),
        mimeType: out.mimeType,
      };
    }

    // ── Images & AI ──
    case 'img-convert': {
      const f = artifactToFile(input, 'image.png');
      const rawFormat = strParam(params, 'format', 'webp');
      const format = rawFormat === 'mozjpeg' ? 'jpeg' : rawFormat === 'oxipng' ? 'png' : rawFormat;
      const quality = numParam(params, 'quality', 85);
      const scaleFactor = numParam(params, 'scaleFactor', 1);
      const maxWidth = numParam(params, 'maxWidth', 0);
      const advancedFmt: AdvancedImageFormat | null =
        format === 'avif' || format === 'jxl' || format === 'webp'
          ? format
          : format === 'jpeg'
            ? 'mozjpeg'
            : null;
      if (advancedFmt) {
        try {
          const out = await encodeAdvancedImage(f.bytes, f.name, f.type, advancedFmt, {
            quality,
            scaleFactor: scaleFactor !== 1 ? scaleFactor : undefined,
            maxWidth: maxWidth > 0 ? maxWidth : undefined,
          });
          return binaryResultToArtifact(out, f.name, 'image');
        } catch {
          // Fall back to Rust WASM encoder
        }
      }
      const norm = await normalizeImageInput(f.bytes, f.name, f.type);
      const out = await engines.img.processImage(norm.bytes, {
        format,
        quality,
        width: maxWidth > 0 ? maxWidth : undefined,
      });
      return binaryResultToArtifact(out, f.name, 'image');
    }
    case 'img-edit': {
      const f = artifactToFile(input, 'image.png');
      const norm = await normalizeImageInput(f.bytes, f.name, f.type);
      const maxWidth = numParam(params, 'maxWidth', 0);
      const deg = numParam(params, 'rotateDeg', 0);
      const wm = strParam(params, 'watermark', '').trim();
      const out = await engines.img.processImage(norm.bytes, {
        format: 'png',
        quality: 92,
        width: maxWidth > 0 ? maxWidth : undefined,
        rotateDeg: deg > 0 ? deg : undefined,
        flipH: boolParam(params, 'flipH', false),
        filters: {
          brightness: numParam(params, 'brightness', 0),
          contrast: numParam(params, 'contrast', 0),
          grayscale: boolParam(params, 'grayscale', false),
        },
        watermarkText: wm || undefined,
      });
      return binaryResultToArtifact(out, f.name, 'image');
    }
    case 'img-exif': {
      const f = artifactToFile(input, 'photo.jpg');
      const out = await engines.img.stripMetadata(f.bytes);
      return binaryResultToArtifact(out, f.name, 'image');
    }
    case 'ai-ocr': {
      const f = artifactToFile(input, 'scan.png');
      const lang = strParam(params, 'lang', 'eng');
      const { createWorker } = await import('tesseract.js');
      const worker = await createWorker(lang, 1, buildTesseractWorkerOptions());
      try {
        const norm = await normalizeImageInput(f.bytes, f.name, f.type);
        const copy = new Uint8Array(norm.bytes.byteLength);
        copy.set(norm.bytes);
        const res = await worker.recognize(new Blob([copy.buffer], { type: norm.mimeType }));
        return { kind: 'text', dataType: 'text', text: res.data.text, filename: 'ocr.txt', mimeType: 'text/plain' };
      } finally {
        await worker.terminate();
      }
    }
    case 'ai-bg-remove': {
      const f = artifactToFile(input, 'photo.png');
      const norm = await normalizeImageInput(f.bytes, f.name, f.type);
      const out = await engines.img.processImage(norm.bytes, {
        format: 'png',
        chromaKeyHex: strParam(params, 'keyColor', '#00FF00'),
        chromaTolerance: numParam(params, 'tolerance', 55),
        cleanEdges: true,
      });
      return binaryResultToArtifact(out, f.name, 'image');
    }

    // ── GIF ──
    case 'gif-reverse': {
      const f = artifactToFile(input, 'anim.gif');
      return binaryResultToArtifact(await engines.gif.reverse(f.bytes), f.name, 'gif');
    }
    case 'gif-speed': {
      const f = artifactToFile(input, 'anim.gif');
      const out = await engines.gif.changeSpeed(f.bytes, {
        factor: numParam(params, 'factor', 2),
        minDelayCs: numParam(params, 'minDelayCs', 2),
      });
      return binaryResultToArtifact(out, f.name, 'gif');
    }
    case 'gif-edit': {
      const f = artifactToFile(input, 'anim.gif');
      const deg = numParam(params, 'rotateDeg', 0);
      const out = await engines.gif.processStudio(f.bytes, {
        rotateDeg: deg || undefined,
        flipH: boolParam(params, 'flipH', false),
        filters: { grayscale: boolParam(params, 'grayscale', false) },
        caption: strParam(params, 'caption', '').trim() || undefined,
      });
      return binaryResultToArtifact(out, f.name, 'gif');
    }
    case 'gif-optimize': {
      const f = artifactToFile(input, 'anim.gif');
      const out = await engines.gif.optimizePalette(f.bytes, {
        maxColors: numParam(params, 'maxColors', 32),
        dither: boolParam(params, 'dither', true),
      });
      return binaryResultToArtifact(out, f.name, 'gif');
    }
    case 'gif-frames': {
      const f = artifactToFile(input, 'anim.gif');
      const action = strParam(params, 'action', 'boomerang');
      const out =
        action === 'decimate'
          ? await engines.gif.editFrames(f.bytes, { step: numParam(params, 'step', 2) })
          : await engines.gif.boomerang(f.bytes);
      return binaryResultToArtifact(out, f.name, 'gif');
    }
    case 'gif-spritesheet': {
      const f = artifactToFile(input, 'anim.gif');
      const out = await engines.gif.toSpritesheet(f.bytes, numParam(params, 'columns', 4));
      return binaryResultToArtifact(out, f.name, 'image');
    }
    case 'gif-create': {
      const size = numParam(params, 'width', 128);
      const out = await engines.gif.generateUtility({
        kind: strParam(params, 'kind', 'gradient'),
        width: size,
        height: size,
        frames: 8,
        delayCs: 10,
        colorA: '#EA580C',
        colorB: '#0F172A',
        label: strParam(params, 'label', 'ogun'),
      });
      return binaryResultToArtifact(out, 'generated.gif', 'gif');
    }

    // ── PDF ──
    case 'pdf-merge': {
      const files = artifactToFiles(input);
      if (files.length === 0) throw new Error('Provide one or more PDF files to merge.');
      const out = await engines.pdf.merge(files.map((f) => f.bytes));
      return binaryResultToArtifact(out, 'merged.pdf', 'pdf');
    }
    case 'pdf-split': {
      const f = artifactToFile(input, 'document.pdf');
      const out = await engines.pdf.split(f.bytes, strParam(params, 'range', '1'));
      return binaryResultToArtifact(out, f.name, 'pdf');
    }
    case 'pdf-rotate': {
      const f = artifactToFile(input, 'document.pdf');
      const out = await engines.pdf.rotate(f.bytes, numParam(params, 'degrees', 90));
      return binaryResultToArtifact(out, f.name, 'pdf');
    }
    case 'pdf-compress': {
      const f = artifactToFile(input, 'document.pdf');
      const out = await engines.pdf.compress(f.bytes);
      return binaryResultToArtifact(out, f.name, 'pdf');
    }
    case 'pdf-stamp': {
      const f = artifactToFile(input, 'document.pdf');
      const out = await engines.pdf.stamp(
        f.bytes,
        strParam(params, 'watermark', 'CONFIDENTIAL').trim() || undefined,
        boolParam(params, 'pageNumbers', true),
      );
      return binaryResultToArtifact(out, f.name, 'pdf');
    }
    case 'pdf-images': {
      const f = artifactToFile(input, 'document.pdf');
      const out = await engines.pdf.extractImages(f.bytes, f.name);
      return binaryResultToArtifact(out, replaceExtension(f.name, 'zip'), 'archive');
    }
    case 'pdf-from-images': {
      const files = artifactToFiles(input);
      if (files.length === 0) throw new Error('Provide at least one image to build a PDF.');
      const normImgs = await Promise.all(
        files.map(async (f) => (await normalizeImageInput(f.bytes, f.name, f.type)).bytes),
      );
      const out = await engines.pdf.imagesToPdf(normImgs, boolParam(params, 'fitPage', true));
      return binaryResultToArtifact(out, replaceExtension(files[0].name, 'pdf'), 'pdf');
    }
    case 'pdf-unlock': {
      const f = artifactToFile(input, 'locked.pdf');
      const out = await engines.pdf.unlock(f.bytes, strParam(params, 'password', ''));
      return binaryResultToArtifact(out, f.name, 'pdf');
    }

    // ── Archives ──
    case 'archive-create': {
      const files = artifactToFiles(input);
      if (files.length === 0) throw new Error('Provide files to pack into an archive.');
      const format = strParam(params, 'format', 'zip');
      const out = await engines.archive.create(
        files.map((f) => ({ name: f.name, bytes: f.bytes })),
        format,
      );
      return binaryResultToArtifact(out, `ogun-workflow.${format}`, 'archive');
    }

    // ── Video & Audio ──
    case 'video-convert': {
      const f = artifactToFile(input, 'clip.mp4');
      const outputFormat = strParam(params, 'outputFormat', 'mp4') as VideoOutputFormat;
      const maxH = numParam(params, 'maxHeight', 720);
      const out = await mediaEngine.convertVideo(f.bytes, f.name, {
        outputFormat,
        maxHeight: maxH > 0 ? maxH : undefined,
        removeAudio: boolParam(params, 'removeAudio', false),
      });
      return binaryResultToArtifact(out, f.name, outputFormat === 'gif' ? 'gif' : 'video');
    }
    case 'video-crop': {
      const f = artifactToFile(input, 'clip.mp4');
      const out = await mediaEngine.convertVideo(f.bytes, f.name, {
        outputFormat: 'mp4',
        aspectPreset: strParam(params, 'aspectPreset', '9:16') as '9:16' | '1:1' | '16:9',
        scaleWidth: numParam(params, 'scaleWidth', 720),
      });
      return binaryResultToArtifact(out, f.name, 'video');
    }
    case 'video-trim': {
      const f = artifactToFile(input, 'clip.mp4');
      const targetMb = numParam(params, 'targetSizeMb', 0);
      const out = await mediaEngine.convertVideo(f.bytes, f.name, {
        outputFormat: 'mp4',
        startSeconds: numParam(params, 'startSeconds', 0),
        durationSeconds: Math.max(1, numParam(params, 'durationSeconds', 10)),
        targetSizeMb: targetMb > 0 ? targetMb : undefined,
      });
      return binaryResultToArtifact(out, f.name, 'video');
    }
    case 'audio-extract': {
      const f = artifactToFile(input, 'clip.mp4');
      const fmt = strParam(params, 'format', 'mp3') as AudioOutputFormat;
      const out = await mediaEngine.extractAudio(f.bytes, f.name, fmt);
      return binaryResultToArtifact(out, f.name, 'audio');
    }

    // ── New Automated Tools ──
    case 'crypto-totp': {
      const raw = artifactToText(input).trim();
      const nowSec = Math.floor(Date.now() / 1000);
      if (raw.toLowerCase().startsWith('otpauth://')) {
        const parsed = await engines.crypto.parseOtpauthUri(raw);
        const res = await engines.crypto.generateTotp(
          {
            secret: parsed.secret,
            digits: parsed.digits,
            period: parsed.period,
            algorithm: parsed.algorithm,
            issuer: parsed.issuer ?? undefined,
            account: parsed.account,
          },
          nowSec,
        );
        return { kind: 'text', text: res.code, dataType: 'text' };
      }
      const res = await engines.crypto.generateTotp(
        {
          secret: raw,
          digits: numParam(params, 'digits', 6),
          period: numParam(params, 'period', 30),
          algorithm: strParam(params, 'algorithm', 'sha1') as TotpAlgorithm,
        },
        nowSec,
      );
      return { kind: 'text', text: res.code, dataType: 'text' };
    }
    case 'crypto-cert': {
      const f = artifactToFile(input, 'cert.pem');
      const certs = await engines.crypto.inspectCertificates(
        f.bytes,
        Math.floor(Date.now() / 1000),
      );
      return { kind: 'text', text: JSON.stringify(certs, null, 2), dataType: 'data' };
    }
    case 'net-url': {
      const raw = artifactToText(input).trim();
      const parsed = analyzeUrl(raw);
      return { kind: 'text', text: JSON.stringify(parsed, null, 2), dataType: 'data' };
    }
    case 'dev-hex': {
      const f = artifactToFile(input, 'sample.bin');
      const report = await engines.util.inspectBinary(f.bytes, numParam(params, 'minStringLen', 4));
      return { kind: 'text', text: JSON.stringify(report, null, 2), dataType: 'data' };
    }
    case 'dev-json-types': {
      const text = artifactToText(input);
      const code = await engines.doc.jsonToTypes(
        text,
        strParam(params, 'target', 'typescript') as CodegenTarget,
        strParam(params, 'rootName', 'Root'),
      );
      return { kind: 'text', text: code, dataType: 'text' };
    }
    case 'img-stego': {
      const f = artifactToFile(input, 'image.png');
      const mode = strParam(params, 'mode', 'reveal');
      if (mode === 'hide') {
        const msg = strParam(params, 'message', '');
        const out = await engines.img.embedStego(f.bytes, new TextEncoder().encode(msg), false);
        return binaryResultToArtifact(out, replaceExtension(f.name, 'png'), 'image');
      }
      const extracted = await engines.img.extractStego(f.bytes);
      return {
        kind: 'text',
        text: new TextDecoder('utf-8', { fatal: false }).decode(extracted.payload),
        dataType: 'text',
      };
    }
    case 'pdf-metadata': {
      const f = artifactToFile(input, 'document.pdf');
      if (boolParam(params, 'strip', true)) {
        const out = await engines.pdf.stripMetadata(f.bytes);
        return binaryResultToArtifact(out, f.name, 'pdf');
      }
      const report = await engines.pdf.inspectMetadata(f.bytes);
      return { kind: 'text', text: JSON.stringify(report, null, 2), dataType: 'data' };
    }
    case 'pdf-layout': {
      const f = artifactToFile(input, 'document.pdf');
      const mode = strParam(params, 'mode', 'nup2');
      let out: BinaryResult;
      if (mode === 'nup4') out = await engines.pdf.nup(f.bytes, 2, 2, true);
      else if (mode === 'crop5')
        out = await engines.pdf.crop(f.bytes, { topPct: 5, rightPct: 5, bottomPct: 5, leftPct: 5 });
      else if (mode === 'crop10')
        out = await engines.pdf.crop(f.bytes, { topPct: 10, rightPct: 10, bottomPct: 10, leftPct: 10 });
      else out = await engines.pdf.nup(f.bytes, 2, 1, true);
      return binaryResultToArtifact(out, f.name, 'pdf');
    }

    default:
      throw new Error(`Step "${toolName}" requires manual interaction or is not automatable.`);
  }
}
