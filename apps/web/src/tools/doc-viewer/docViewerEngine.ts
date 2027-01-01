import { renderAsync } from 'docx-preview';
import JSZip from 'jszip';
import { marked } from 'marked';
import { convertRtfToHtml } from 'rtf-to-html-converter';
import type { LoadedFile } from '../../components/ui/FileDropzone';
import { engines } from '../../engines';
import { i18n } from '../../i18n';
import {
  isSafeDataImageUrl,
  sanitizeCssText,
  sanitizeOfficeHtml,
} from '../../engines/officeSanitize';

export type DocumentViewerFormat =
  | 'docx'
  | 'odt'
  | 'rtf'
  | 'markdown'
  | 'epub'
  | 'html'
  | 'mhtml'
  | 'text';

export interface DocOutlineItem {
  id: string;
  level: number;
  title: string;
}

export interface DocMetadata {
  title?: string;
  author?: string;
  subject?: string;
  creator?: string;
  language?: string;
  date?: string;
  wordCount: number;
  charCount: number;
  lineCount: number;
  readingMinutes: number;
  sections?: number;
}

export interface ParsedDocument {
  format: DocumentViewerFormat;
  formatLabel: string;
  mode: 'html' | 'docx' | 'text';
  html: string;
  scopedCss?: string;
  rawText: string;
  rawSource?: string;
  isCode?: boolean;
  outline: DocOutlineItem[];
  metadata: DocMetadata;
}

const MAX_XML_ENTRY_BYTES = 25 * 1024 * 1024;
const MAX_MEDIA_TOTAL_BYTES = 50 * 1024 * 1024;
const MAX_EPUB_CHAPTERS = 300;
const MAX_ODT_REPEAT = 200;

const CODE_EXTENSIONS = new Set([
  'log',
  'rst',
  'tex',
  'latex',
  'adoc',
  'asciidoc',
  'org',
  'srt',
  'vtt',
  'bib',
  'ris',
  'ics',
  'vcf',
  'json',
  'yaml',
  'yml',
  'toml',
  'xml',
  'ini',
  'conf',
  'cfg',
  'env',
  'sql',
  'css',
  'scss',
  'js',
  'mjs',
  'cjs',
  'ts',
  'tsx',
  'jsx',
  'py',
  'rs',
  'go',
  'java',
  'kt',
  'c',
  'cc',
  'cpp',
  'h',
  'hpp',
  'sh',
  'bash',
  'zsh',
  'diff',
  'patch',
  'csv',
  'tsv',
]);

const RASTER_MIME_BY_EXT: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  bmp: 'image/bmp',
};

function getExtension(name: string): string {
  const idx = name.lastIndexOf('.');
  return idx >= 0 ? name.slice(idx + 1).trim().toLowerCase() : '';
}

function decodeUtf8(bytes: Uint8Array): string {
  return new TextDecoder('utf-8', { fatal: false }).decode(bytes).replace(/^\uFEFF/, '');
}

function uint8ToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function computeTextStats(text: string): {
  wordCount: number;
  charCount: number;
  lineCount: number;
  readingMinutes: number;
} {
  const trimmed = text.trim();
  const wordCount = trimmed ? trimmed.split(/\s+/).length : 0;
  const charCount = text.length;
  const lineCount = text ? text.split(/\r?\n/).length : 0;
  const readingMinutes = wordCount > 0 ? Math.max(1, Math.ceil(wordCount / 225)) : 0;
  return { wordCount, charCount, lineCount, readingMinutes };
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function extractPlainTextFromHtml(html: string): string {
  if (!html) return '';
  if (typeof DOMParser === 'undefined') {
    return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  }
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  return (doc.body.textContent ?? '').replace(/\n{3,}/g, '\n\n').trim();
}

function buildOutlineAndAssignIds(html: string, prefix = 'doc-sec'): {
  html: string;
  outline: DocOutlineItem[];
} {
  if (!html || typeof DOMParser === 'undefined') {
    return { html, outline: [] };
  }
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  const outline: DocOutlineItem[] = [];
  const headings = Array.from(doc.body.querySelectorAll('h1, h2, h3, h4, h5, h6'));
  headings.forEach((h, i) => {
    const title = (h.textContent ?? '').trim();
    if (!title) return;
    const id = h.id && /^[a-zA-Z0-9_-]+$/.test(h.id) ? h.id : `${prefix}-${i + 1}`;
    h.id = id;
    outline.push({
      id,
      level: Number(h.tagName.slice(1)) || 1,
      title: title.slice(0, 120),
    });
  });
  return { html: doc.body.innerHTML, outline };
}

function scopeDocxCss(rawCss: string): string {
  const sanitized = sanitizeCssText(rawCss);
  if (!sanitized) return '';
  // Keep only rules referencing the docx-preview scoped class or keyframes so host UI is untouched
  return sanitized
    .split('}')
    .map((block) => block.trim())
    .filter((block) => {
      if (!block) return false;
      const braceIdx = block.indexOf('{');
      if (braceIdx < 0) return false;
      const selector = block.slice(0, braceIdx).trim();
      return (
        selector.includes('.ogun-docx') ||
        selector.includes('ogun-docx-wrapper') ||
        selector.startsWith('@media')
      );
    })
    .map((block) => `${block}}`)
    .join('\n');
}

function normalizeZipPath(baseDir: string, relativeRef: string): string {
  const cleanRef = relativeRef.split('#')[0].split('?')[0];
  let decoded = cleanRef;
  try {
    decoded = decodeURIComponent(cleanRef);
  } catch {
    decoded = cleanRef;
  }
  const raw = decoded.startsWith('/') ? decoded.slice(1) : `${baseDir}${decoded}`;
  const parts: string[] = [];
  for (const seg of raw.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') {
      parts.pop();
    } else {
      parts.push(seg);
    }
  }
  return parts.join('/');
}

function dirOf(path: string): string {
  const idx = path.lastIndexOf('/');
  return idx >= 0 ? path.slice(0, idx + 1) : '';
}

function getZipEntryCaseInsensitive(zip: JSZip, targetPath: string): JSZip.JSZipObject | null {
  const direct = zip.file(targetPath);
  if (direct) return direct;
  const lower = targetPath.toLowerCase();
  for (const key of Object.keys(zip.files)) {
    if (key.toLowerCase() === lower && !zip.files[key].dir) {
      return zip.files[key];
    }
  }
  return null;
}

async function readZipTextSafe(entry: JSZip.JSZipObject): Promise<string> {
  const bytes = await entry.async('uint8array');
  if (bytes.byteLength > MAX_XML_ENTRY_BYTES) {
    throw new Error(
      i18n.t('docViewer.errors.xmlSizeLimit', {
        ns: 'tools-docs',
        mb: Math.round(MAX_XML_ENTRY_BYTES / (1024 * 1024)),
      }),
    );
  }
  return decodeUtf8(bytes);
}

function guessRasterMime(path: string, declared?: string): string | null {
  const lowDecl = (declared ?? '').trim().toLowerCase();
  if (
    lowDecl === 'image/png' ||
    lowDecl === 'image/jpeg' ||
    lowDecl === 'image/jpg' ||
    lowDecl === 'image/gif' ||
    lowDecl === 'image/webp' ||
    lowDecl === 'image/bmp'
  ) {
    return lowDecl === 'image/jpg' ? 'image/jpeg' : lowDecl;
  }
  const ext = getExtension(path);
  return RASTER_MIME_BY_EXT[ext] ?? null;
}

async function parseDocxCoreMetadata(zip: JSZip): Promise<Partial<DocMetadata>> {
  const coreEntry = getZipEntryCaseInsensitive(zip, 'docProps/core.xml');
  if (!coreEntry) return {};
  try {
    const xml = await readZipTextSafe(coreEntry);
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    const pick = (localName: string): string | undefined => {
      const nodes = doc.getElementsByTagName('*');
      for (let i = 0; i < nodes.length; i++) {
        if (nodes[i].localName === localName) {
          const t = nodes[i].textContent?.trim();
          if (t) return t;
        }
      }
      return undefined;
    };
    return {
      title: pick('title'),
      author: pick('creator'),
      subject: pick('subject'),
      language: pick('language'),
    };
  } catch {
    return {};
  }
}

async function parseDocx(file: LoadedFile, ext: string): Promise<ParsedDocument> {
  const formatLabel =
    ext === 'docm'
      ? i18n.t('docViewer.formats.docm', { ns: 'tools-docs' })
      : ext === 'dotx'
        ? i18n.t('docViewer.formats.dotx', { ns: 'tools-docs' })
        : i18n.t('docViewer.formats.docx', { ns: 'tools-docs' });

  let meta: Partial<DocMetadata> = {};
  try {
    const zip = await JSZip.loadAsync(file.bytes);
    meta = await parseDocxCoreMetadata(zip);
  } catch {
    meta = {};
  }

  try {
    const offscreenBody = document.createElement('div');
    const offscreenStyle = document.createElement('div');
    const buffer = file.bytes.buffer.slice(
      file.bytes.byteOffset,
      file.bytes.byteOffset + file.bytes.byteLength,
    );

    await renderAsync(buffer, offscreenBody, offscreenStyle, {
      className: 'ogun-docx',
      inWrapper: true,
      ignoreWidth: false,
      ignoreHeight: false,
      breakPages: true,
      ignoreFonts: true,
      useBase64URL: true,
    });

    const styleParts: string[] = [];
    for (const styleEl of [
      ...Array.from(offscreenStyle.querySelectorAll('style')),
      ...Array.from(offscreenBody.querySelectorAll('style')),
    ]) {
      if (styleEl.textContent) styleParts.push(styleEl.textContent);
      styleEl.remove();
    }

    const scopedCss = scopeDocxCss(styleParts.join('\n'));
    const sanitized = sanitizeOfficeHtml(offscreenBody.innerHTML, { allowInlineStyle: true });
    const { html, outline } = buildOutlineAndAssignIds(sanitized, 'docx-h');
    const rawText = extractPlainTextFromHtml(html);
    const stats = computeTextStats(rawText);

    return {
      format: 'docx',
      formatLabel,
      mode: 'docx',
      html,
      scopedCss,
      rawText,
      outline,
      metadata: {
        ...meta,
        ...stats,
      },
    };
  } catch {
    // Fallback to Rust DOCX-to-HTML engine for minimal or unusual OOXML files
    const out = await engines.doc.convertDocument(file.bytes, 'docx', 'html');
    const rawHtml = decodeUtf8(out.bytes);
    const sanitized = sanitizeOfficeHtml(rawHtml, { allowInlineStyle: true });
    const { html, outline } = buildOutlineAndAssignIds(sanitized, 'docx-h');
    const rawText = extractPlainTextFromHtml(html);
    return {
      format: 'docx',
      formatLabel,
      mode: 'html',
      html,
      rawText,
      outline,
      metadata: {
        ...meta,
        ...computeTextStats(rawText),
      },
    };
  }
}

interface OdtStyleProps {
  parent?: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  color?: string;
  align?: string;
  fontSize?: string;
}

function collectOdtStyles(xmlDocs: Document[]): {
  styles: Map<string, OdtStyleProps>;
  orderedListStyles: Set<string>;
} {
  const styles = new Map<string, OdtStyleProps>();
  const orderedListStyles = new Set<string>();

  for (const doc of xmlDocs) {
    const all = doc.getElementsByTagName('*');
    for (let i = 0; i < all.length; i++) {
      const el = all[i];
      if (el.localName === 'style') {
        const name = el.getAttribute('style:name') ?? el.getAttribute('name');
        if (!name) continue;
        const props: OdtStyleProps = {
          parent: el.getAttribute('style:parent-style-name') ?? undefined,
        };
        for (let c = 0; c < el.children.length; c++) {
          const ch = el.children[c];
          if (ch.localName === 'text-properties') {
            const fw = ch.getAttribute('fo:font-weight');
            if (fw === 'bold' || fw === '700' || fw === '600') props.bold = true;
            const fs = ch.getAttribute('fo:font-style');
            if (fs === 'italic' || fs === 'oblique') props.italic = true;
            const ul = ch.getAttribute('style:text-underline-style');
            if (ul && ul !== 'none') props.underline = true;
            const lt = ch.getAttribute('style:text-line-through-style');
            if (lt && lt !== 'none') props.strike = true;
            const col = ch.getAttribute('fo:color');
            if (col && /^#[0-9a-fA-F]{3,8}$/.test(col)) props.color = col;
            const fsz = ch.getAttribute('fo:font-size');
            if (fsz && /^[0-9.]+(pt|px|em|rem|%)$/.test(fsz)) props.fontSize = fsz;
          } else if (ch.localName === 'paragraph-properties') {
            const ta = ch.getAttribute('fo:text-align');
            if (ta && ['left', 'center', 'right', 'justify', 'start', 'end'].includes(ta)) {
              props.align = ta === 'start' ? 'left' : ta === 'end' ? 'right' : ta;
            }
          }
        }
        styles.set(name, props);
      } else if (el.localName === 'list-style') {
        const name = el.getAttribute('style:name') ?? el.getAttribute('name');
        if (!name) continue;
        const hasNumber = Array.from(el.children).some(
          (c) => c.localName === 'list-level-style-number',
        );
        if (hasNumber) orderedListStyles.add(name);
      }
    }
  }

  return { styles, orderedListStyles };
}

function resolveOdtStyle(
  styles: Map<string, OdtStyleProps>,
  name: string | null,
): OdtStyleProps {
  const merged: OdtStyleProps = {};
  const chain: OdtStyleProps[] = [];
  const seen = new Set<string>();
  let cur = name ?? undefined;
  while (cur && !seen.has(cur)) {
    seen.add(cur);
    const entry = styles.get(cur);
    if (!entry) break;
    chain.push(entry);
    cur = entry.parent;
  }
  for (let i = chain.length - 1; i >= 0; i--) {
    Object.assign(merged, chain[i]);
  }
  return merged;
}

function odtStyleToCss(props: OdtStyleProps): string {
  const parts: string[] = [];
  if (props.bold) parts.push('font-weight: 700');
  if (props.italic) parts.push('font-style: italic');
  const decos: string[] = [];
  if (props.underline) decos.push('underline');
  if (props.strike) decos.push('line-through');
  if (decos.length > 0) parts.push(`text-decoration: ${decos.join(' ')}`);
  if (props.color) parts.push(`color: ${props.color}`);
  if (props.align) parts.push(`text-align: ${props.align}`);
  if (props.fontSize) parts.push(`font-size: ${props.fontSize}`);
  return parts.join('; ');
}

function renderOdtInline(
  node: Node,
  styles: Map<string, OdtStyleProps>,
  imageMap: Map<string, string>,
): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return escapeHtml(node.nodeValue ?? '');
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return '';
  const el = node as Element;
  const tag = el.localName;

  if (tag === 's') {
    const count = Math.min(64, Math.max(1, Number(el.getAttribute('text:c') ?? '1') || 1));
    return '&nbsp;'.repeat(count);
  }
  if (tag === 'tab') return '&emsp;';
  if (tag === 'line-break') return '<br />';
  if (tag === 'note') {
    const body = Array.from(el.children).find((c) => c.localName === 'note-body');
    const txt = body?.textContent?.trim();
    return txt ? ` <sup title="${escapeHtml(txt)}">[*]</sup>` : '';
  }
  if (tag === 'a') {
    const href = el.getAttribute('xlink:href') ?? '';
    const inner = Array.from(el.childNodes)
      .map((c) => renderOdtInline(c, styles, imageMap))
      .join('');
    return `<a href="${escapeHtml(href)}">${inner}</a>`;
  }
  if (tag === 'frame') {
    const img = Array.from(el.children).find((c) => c.localName === 'image');
    if (img) {
      const href = img.getAttribute('xlink:href') ?? '';
      const src = imageMap.get(href) ?? imageMap.get(href.replace(/^\/+/, ''));
      if (src && isSafeDataImageUrl(src)) {
        return `<img src="${src}" alt="${escapeHtml(el.getAttribute('draw:name') ?? i18n.t('docViewer.documentImageAlt', { ns: 'tools-docs' }))}" />`;
      }
    }
    return Array.from(el.childNodes)
      .map((c) => renderOdtInline(c, styles, imageMap))
      .join('');
  }
  if (tag === 'span') {
    const styleName = el.getAttribute('text:style-name');
    const css = odtStyleToCss(resolveOdtStyle(styles, styleName));
    const inner = Array.from(el.childNodes)
      .map((c) => renderOdtInline(c, styles, imageMap))
      .join('');
    return css ? `<span style="${escapeHtml(css)}">${inner}</span>` : inner;
  }
  return Array.from(el.childNodes)
    .map((c) => renderOdtInline(c, styles, imageMap))
    .join('');
}

function renderOdtBlocks(
  container: Element,
  styles: Map<string, OdtStyleProps>,
  orderedListStyles: Set<string>,
  imageMap: Map<string, string>,
): string {
  const out: string[] = [];
  for (let i = 0; i < container.children.length; i++) {
    const el = container.children[i];
    const tag = el.localName;
    if (tag === 'h') {
      const level = Math.min(6, Math.max(1, Number(el.getAttribute('text:outline-level') ?? '1') || 1));
      const css = odtStyleToCss(resolveOdtStyle(styles, el.getAttribute('text:style-name')));
      const inner = Array.from(el.childNodes)
        .map((c) => renderOdtInline(c, styles, imageMap))
        .join('');
      out.push(`<h${level}${css ? ` style="${escapeHtml(css)}"` : ''}>${inner}</h${level}>`);
    } else if (tag === 'p') {
      const css = odtStyleToCss(resolveOdtStyle(styles, el.getAttribute('text:style-name')));
      const inner = Array.from(el.childNodes)
        .map((c) => renderOdtInline(c, styles, imageMap))
        .join('');
      out.push(`<p${css ? ` style="${escapeHtml(css)}"` : ''}>${inner || '&nbsp;'}</p>`);
    } else if (tag === 'list') {
      const styleName = el.getAttribute('text:style-name') ?? '';
      const listTag = orderedListStyles.has(styleName) ? 'ol' : 'ul';
      const items: string[] = [];
      for (let j = 0; j < el.children.length; j++) {
        const li = el.children[j];
        if (li.localName === 'list-item' || li.localName === 'list-header') {
          items.push(`<li>${renderOdtBlocks(li, styles, orderedListStyles, imageMap)}</li>`);
        }
      }
      out.push(`<${listTag}>${items.join('')}</${listTag}>`);
    } else if (tag === 'table') {
      const rowsHtml: string[] = [];
      for (let r = 0; r < el.children.length; r++) {
        const rowEl = el.children[r];
        if (rowEl.localName === 'table-header-rows') {
          rowsHtml.push(renderOdtBlocks(rowEl, styles, orderedListStyles, imageMap));
          continue;
        }
        if (rowEl.localName !== 'table-row') continue;
        const cellsHtml: string[] = [];
        for (let c = 0; c < rowEl.children.length; c++) {
          const cell = rowEl.children[c];
          if (cell.localName !== 'table-cell') continue;
          const repeat = Math.min(
            MAX_ODT_REPEAT,
            Math.max(1, Number(cell.getAttribute('table:number-columns-repeated') ?? '1') || 1),
          );
          const colSpan = Math.max(1, Number(cell.getAttribute('table:number-columns-spanned') ?? '1') || 1);
          const rowSpan = Math.max(1, Number(cell.getAttribute('table:number-rows-spanned') ?? '1') || 1);
          const attrs = `${colSpan > 1 ? ` colspan="${colSpan}"` : ''}${rowSpan > 1 ? ` rowspan="${rowSpan}"` : ''}`;
          const content = renderOdtBlocks(cell, styles, orderedListStyles, imageMap);
          if (repeat > 16 && !content.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, '').trim()) {
            continue;
          }
          for (let k = 0; k < repeat; k++) {
            cellsHtml.push(`<td${attrs}>${content}</td>`);
          }
        }
        rowsHtml.push(`<tr>${cellsHtml.join('')}</tr>`);
      }
      out.push(`<table><tbody>${rowsHtml.join('')}</tbody></table>`);
    } else if (tag === 'section' || tag === 'text-box') {
      out.push(renderOdtBlocks(el, styles, orderedListStyles, imageMap));
    }
  }
  return out.join('\n');
}

async function parseOdt(file: LoadedFile, ext: string): Promise<ParsedDocument> {
  const formatLabel =
    ext === 'fodt'
      ? i18n.t('docViewer.formats.fodt', { ns: 'tools-docs' })
      : ext === 'ott'
        ? i18n.t('docViewer.formats.ott', { ns: 'tools-docs' })
        : i18n.t('docViewer.formats.odt', { ns: 'tools-docs' });

  const parser = new DOMParser();
  const xmlDocs: Document[] = [];
  const imageMap = new Map<string, string>();
  let meta: Partial<DocMetadata> = {};
  let textRoot: Element | null = null;

  if (ext === 'fodt') {
    const doc = parser.parseFromString(decodeUtf8(file.bytes), 'application/xml');
    xmlDocs.push(doc);
    textRoot = Array.from(doc.getElementsByTagName('*')).find((e) => e.localName === 'text') ?? null;
  } else {
    const zip = await JSZip.loadAsync(file.bytes);
    const contentEntry = getZipEntryCaseInsensitive(zip, 'content.xml');
    if (!contentEntry) {
      throw new Error(i18n.t('docViewer.errors.odtMissingContent', { ns: 'tools-docs' }));
    }
    const contentDoc = parser.parseFromString(await readZipTextSafe(contentEntry), 'application/xml');
    xmlDocs.push(contentDoc);
    textRoot =
      Array.from(contentDoc.getElementsByTagName('*')).find((e) => e.localName === 'text') ?? null;

    const stylesEntry = getZipEntryCaseInsensitive(zip, 'styles.xml');
    if (stylesEntry) {
      xmlDocs.push(parser.parseFromString(await readZipTextSafe(stylesEntry), 'application/xml'));
    }

    const metaEntry = getZipEntryCaseInsensitive(zip, 'meta.xml');
    if (metaEntry) {
      try {
        const metaDoc = parser.parseFromString(await readZipTextSafe(metaEntry), 'application/xml');
        const pick = (name: string) =>
          Array.from(metaDoc.getElementsByTagName('*'))
            .find((n) => n.localName === name)
            ?.textContent?.trim() || undefined;
        meta = {
          title: pick('title'),
          author: pick('initial-creator') ?? pick('creator'),
          subject: pick('subject'),
          language: pick('language'),
        };
      } catch {
        meta = {};
      }
    }

    let mediaBytes = 0;
    for (const [path, entry] of Object.entries(zip.files)) {
      if (entry.dir || !path.startsWith('Pictures/')) continue;
      const mime = guessRasterMime(path);
      if (!mime) continue;
      const bytes = await entry.async('uint8array');
      mediaBytes += bytes.byteLength;
      if (mediaBytes > MAX_MEDIA_TOTAL_BYTES) break;
      const uri = `data:${mime};base64,${uint8ToBase64(bytes)}`;
      if (isSafeDataImageUrl(uri)) {
        imageMap.set(path, uri);
      }
    }
  }

  if (!textRoot) {
    throw new Error(i18n.t('docViewer.errors.odtNoBody', { ns: 'tools-docs' }));
  }

  const { styles, orderedListStyles } = collectOdtStyles(xmlDocs);
  const rawHtml = renderOdtBlocks(textRoot, styles, orderedListStyles, imageMap);
  const sanitized = sanitizeOfficeHtml(rawHtml, { allowInlineStyle: true });
  const { html, outline } = buildOutlineAndAssignIds(sanitized, 'odt-h');
  const rawText = extractPlainTextFromHtml(html);

  return {
    format: 'odt',
    formatLabel,
    mode: 'html',
    html,
    rawText,
    outline,
    metadata: {
      ...meta,
      ...computeTextStats(rawText),
    },
  };
}

function parseRtf(file: LoadedFile): ParsedDocument {
  const source = decodeUtf8(file.bytes);
  const converted = convertRtfToHtml(source);
  const sanitized = sanitizeOfficeHtml(converted, { allowInlineStyle: true });
  const { html, outline } = buildOutlineAndAssignIds(sanitized, 'rtf-h');
  const rawText = extractPlainTextFromHtml(html);
  return {
    format: 'rtf',
    formatLabel: i18n.t('docViewer.formats.rtf', { ns: 'tools-docs' }),
    mode: 'html',
    html,
    rawText,
    rawSource: source,
    outline,
    metadata: computeTextStats(rawText),
  };
}

export function parseYamlFrontmatter(raw: string): {
  body: string;
  meta: Record<string, string>;
} {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!match) return { body: raw, meta: {} };
  const meta: Record<string, string> = {};
  for (const line of match[1].split(/\r?\n/)) {
    const colon = line.indexOf(':');
    if (colon <= 0) continue;
    const key = line.slice(0, colon).trim().toLowerCase();
    const val = line.slice(colon + 1).trim().replace(/^["']|["']$/g, '');
    if (key && val) meta[key] = val;
  }
  return { body: raw.slice(match[0].length), meta };
}

function parseMarkdown(file: LoadedFile, ext: string): ParsedDocument {
  const source = decodeUtf8(file.bytes);
  const { body, meta } = parseYamlFrontmatter(source);
  const rendered = marked.parse(body, { gfm: true, breaks: false, async: false }) as string;
  const sanitized = sanitizeOfficeHtml(rendered, { allowInlineStyle: false });
  const { html, outline } = buildOutlineAndAssignIds(sanitized, 'md-h');
  const rawText = extractPlainTextFromHtml(html);
  return {
    format: 'markdown',
    formatLabel:
      ext === 'mdx'
        ? i18n.t('docViewer.formats.mdx', { ns: 'tools-docs' })
        : i18n.t('docViewer.formats.markdown', { ns: 'tools-docs', ext: ext || 'md' }),
    mode: 'html',
    html,
    rawText,
    rawSource: source,
    outline,
    metadata: {
      title: meta.title,
      author: meta.author,
      date: meta.date,
      ...computeTextStats(rawText),
    },
  };
}

async function parseEpub(file: LoadedFile): Promise<ParsedDocument> {
  const zip = await JSZip.loadAsync(file.bytes);
  const parser = new DOMParser();

  const containerEntry = getZipEntryCaseInsensitive(zip, 'META-INF/container.xml');
  if (!containerEntry) {
    throw new Error(i18n.t('docViewer.errors.epubMissingContainer', { ns: 'tools-docs' }));
  }
  const containerDoc = parser.parseFromString(await readZipTextSafe(containerEntry), 'application/xml');
  const rootfile = Array.from(containerDoc.getElementsByTagName('*')).find(
    (e) => e.localName === 'rootfile',
  );
  const opfPath = rootfile?.getAttribute('full-path')?.trim();
  if (!opfPath) {
    throw new Error(i18n.t('docViewer.errors.epubMissingOpfPath', { ns: 'tools-docs' }));
  }

  const opfEntry = getZipEntryCaseInsensitive(zip, opfPath);
  if (!opfEntry) {
    throw new Error(
      i18n.t('docViewer.errors.epubMissingOpf', { ns: 'tools-docs', path: opfPath }),
    );
  }
  const opfDoc = parser.parseFromString(await readZipTextSafe(opfEntry), 'application/xml');
  const opfDir = dirOf(opfPath);

  const pickMeta = (name: string): string | undefined =>
    Array.from(opfDoc.getElementsByTagName('*'))
      .find((e) => e.localName === name)
      ?.textContent?.trim() || undefined;

  const manifest = new Map<string, { href: string; mediaType: string }>();
  for (const el of Array.from(opfDoc.getElementsByTagName('*'))) {
    if (el.localName === 'item') {
      const id = el.getAttribute('id');
      const href = el.getAttribute('href');
      const mediaType = el.getAttribute('media-type') ?? '';
      if (id && href) {
        manifest.set(id, { href: normalizeZipPath(opfDir, href), mediaType });
      }
    }
  }

  const spineIds: string[] = [];
  for (const el of Array.from(opfDoc.getElementsByTagName('*'))) {
    if (el.localName === 'itemref') {
      const idref = el.getAttribute('idref');
      if (idref) spineIds.push(idref);
    }
  }
  if (spineIds.length === 0) {
    throw new Error(i18n.t('docViewer.errors.epubEmptySpine', { ns: 'tools-docs' }));
  }

  const mediaCache = new Map<string, string>();
  let totalMediaBytes = 0;

  const chaptersHtml: string[] = [];
  const outline: DocOutlineItem[] = [];

  for (let idx = 0; idx < Math.min(spineIds.length, MAX_EPUB_CHAPTERS); idx++) {
    const item = manifest.get(spineIds[idx]);
    if (!item) continue;
    const chEntry = getZipEntryCaseInsensitive(zip, item.href);
    if (!chEntry) continue;

    const chRaw = await readZipTextSafe(chEntry);
    const chDoc = parser.parseFromString(chRaw, 'text/html');
    const chDir = dirOf(item.href);

    // Inline relative raster images safely as data URLs
    for (const img of Array.from(chDoc.body.querySelectorAll('img'))) {
      const src = img.getAttribute('src') ?? '';
      if (!src || /^(?:https?:|data:|\/\/)/i.test(src)) continue;
      const imgPath = normalizeZipPath(chDir, src);
      let uri = mediaCache.get(imgPath);
      if (!uri) {
        const imgEntry = getZipEntryCaseInsensitive(zip, imgPath);
        if (imgEntry) {
          const mime = guessRasterMime(imgPath);
          if (mime && totalMediaBytes < MAX_MEDIA_TOTAL_BYTES) {
            const imgBytes = await imgEntry.async('uint8array');
            totalMediaBytes += imgBytes.byteLength;
            if (totalMediaBytes <= MAX_MEDIA_TOTAL_BYTES) {
              const candidate = `data:${mime};base64,${uint8ToBase64(imgBytes)}`;
              if (isSafeDataImageUrl(candidate)) {
                uri = candidate;
                mediaCache.set(imgPath, uri);
              }
            }
          }
        }
      }
      if (uri) {
        img.setAttribute('src', uri);
      } else {
        img.removeAttribute('src');
      }
    }

    const sectionId = `epub-ch-${idx + 1}`;
    const headingText =
      chDoc.body.querySelector('h1, h2, h3')?.textContent?.trim() ||
      chDoc.querySelector('title')?.textContent?.trim() ||
      i18n.t('docViewer.chapterFallback', { ns: 'tools-docs', number: idx + 1 });
    outline.push({
      id: sectionId,
      level: 1,
      title: headingText.slice(0, 120),
    });

    const sanitizedChapter = sanitizeOfficeHtml(chDoc.body.innerHTML, { allowInlineStyle: false });
    chaptersHtml.push(
      `<section id="${sectionId}" class="ogun-epub-chapter">${sanitizedChapter}</section>`,
    );
  }

  const combinedHtml = chaptersHtml.join('\n<hr />\n');
  const rawText = extractPlainTextFromHtml(combinedHtml);

  return {
    format: 'epub',
    formatLabel: i18n.t('docViewer.formats.epub', { ns: 'tools-docs' }),
    mode: 'html',
    html: combinedHtml,
    rawText,
    outline,
    metadata: {
      title: pickMeta('title'),
      author: pickMeta('creator'),
      language: pickMeta('language'),
      sections: chaptersHtml.length,
      ...computeTextStats(rawText),
    },
  };
}

function decodeQuotedPrintable(input: string): Uint8Array {
  const unfolded = input.replace(/=\r?\n/g, '');
  const bytes: number[] = [];
  for (let i = 0; i < unfolded.length; i++) {
    if (
      unfolded[i] === '=' &&
      i + 2 < unfolded.length &&
      /^[0-9a-fA-F]{2}$/.test(unfolded.slice(i + 1, i + 3))
    ) {
      bytes.push(parseInt(unfolded.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      bytes.push(unfolded.charCodeAt(i) & 0xff);
    }
  }
  return new Uint8Array(bytes);
}

function extractMhtmlPayload(raw: string): string {
  const boundaryMatch = raw.match(/boundary=(?:"([^"]+)"|([^;\s\r\n]+))/i);
  if (!boundaryMatch) return raw;
  const boundary = boundaryMatch[1] ?? boundaryMatch[2];
  const parts = raw.split(`--${boundary}`);

  let htmlBody = '';
  const assetMap = new Map<string, string>();

  for (const part of parts) {
    const trimmed = part.trim();
    if (!trimmed || trimmed === '--') continue;
    const sepMatch = trimmed.match(/\r?\n\r?\n/);
    if (!sepMatch || sepMatch.index === undefined) continue;
    const headerBlock = trimmed.slice(0, sepMatch.index);
    const bodyBlock = trimmed.slice(sepMatch.index + sepMatch[0].length);

    const ct = headerBlock.match(/^content-type:\s*([^;\r\n]+)/im)?.[1]?.trim().toLowerCase() ?? '';
    const enc = headerBlock.match(/^content-transfer-encoding:\s*([^\r\n]+)/im)?.[1]?.trim().toLowerCase() ?? '';
    const cid = headerBlock.match(/^content-id:\s*<?([^>\r\n]+)>?/im)?.[1]?.trim();
    const loc = headerBlock.match(/^content-location:\s*([^\r\n]+)/im)?.[1]?.trim();

    if (ct === 'text/html' && !htmlBody) {
      if (enc === 'base64') {
        const clean = bodyBlock.replace(/\s+/g, '');
        const bin = atob(clean);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        htmlBody = decodeUtf8(bytes);
      } else if (enc === 'quoted-printable') {
        htmlBody = decodeUtf8(decodeQuotedPrintable(bodyBlock));
      } else {
        htmlBody = bodyBlock;
      }
    } else if (guessRasterMime('', ct)) {
      const mime = guessRasterMime('', ct)!;
      let b64 = '';
      if (enc === 'base64') {
        b64 = bodyBlock.replace(/\s+/g, '');
      } else if (enc === 'quoted-printable') {
        b64 = uint8ToBase64(decodeQuotedPrintable(bodyBlock));
      }
      const dataUrl = `data:${mime};base64,${b64}`;
      if (b64 && isSafeDataImageUrl(dataUrl)) {
        if (cid) assetMap.set(`cid:${cid}`, dataUrl);
        if (loc) assetMap.set(loc, dataUrl);
      }
    }
  }

  if (!htmlBody) return raw;
  let result = htmlBody;
  for (const [key, dataUrl] of assetMap.entries()) {
    result = result.split(key).join(dataUrl);
  }
  return result;
}

function parseHtmlDocument(file: LoadedFile, ext: string): ParsedDocument {
  const isMhtml = ext === 'mhtml' || ext === 'mht';
  const rawSource = decodeUtf8(file.bytes);
  const htmlCandidate = isMhtml ? extractMhtmlPayload(rawSource) : rawSource;

  let title: string | undefined;
  let bodyContent = htmlCandidate;
  if (typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(htmlCandidate, 'text/html');
    title = doc.querySelector('title')?.textContent?.trim() || undefined;
    bodyContent = doc.body.innerHTML || htmlCandidate;
  }

  const sanitized = sanitizeOfficeHtml(bodyContent, { allowInlineStyle: true });
  const { html, outline } = buildOutlineAndAssignIds(sanitized, 'html-h');
  const rawText = extractPlainTextFromHtml(html);

  return {
    format: isMhtml ? 'mhtml' : 'html',
    formatLabel: isMhtml
      ? i18n.t('docViewer.formats.mhtml', { ns: 'tools-docs' })
      : i18n.t('docViewer.formats.html', { ns: 'tools-docs', ext: ext || 'html' }),
    mode: 'html',
    html,
    rawText,
    rawSource,
    outline,
    metadata: {
      title,
      ...computeTextStats(rawText),
    },
  };
}

function parsePlainOrCode(file: LoadedFile, ext: string): ParsedDocument {
  const rawText = decodeUtf8(file.bytes);
  const isCode = CODE_EXTENSIONS.has(ext);
  const label = ext
    ? isCode
      ? i18n.t('docViewer.formats.codeExt', { ns: 'tools-docs', ext })
      : i18n.t('docViewer.formats.plainExt', { ns: 'tools-docs', ext })
    : i18n.t('docViewer.formats.plain', { ns: 'tools-docs' });
  return {
    format: 'text',
    formatLabel: label,
    mode: 'text',
    html: '',
    rawText,
    rawSource: rawText,
    isCode,
    outline: [],
    metadata: computeTextStats(rawText),
  };
}

/**
 * Parses a local document file (DOCX, ODT, FODT, RTF, Markdown, EPUB, HTML, MHTML, or text/code)
 * entirely offline with strict DOMPurify + raster-image-only sanitization.
 */
export async function parseDocumentFile(file: LoadedFile): Promise<ParsedDocument> {
  const ext = getExtension(file.name);
  const mime = (file.type || '').toLowerCase();

  if (
    ext === 'docx' ||
    ext === 'docm' ||
    ext === 'dotx' ||
    mime.includes('wordprocessingml.document')
  ) {
    return parseDocx(file, ext || 'docx');
  }
  if (
    ext === 'odt' ||
    ext === 'ott' ||
    ext === 'fodt' ||
    mime === 'application/vnd.oasis.opendocument.text'
  ) {
    return parseOdt(file, ext || 'odt');
  }
  if (ext === 'rtf' || mime === 'application/rtf' || mime === 'text/rtf') {
    return parseRtf(file);
  }
  if (
    ext === 'md' ||
    ext === 'markdown' ||
    ext === 'mkd' ||
    ext === 'mdown' ||
    ext === 'mdx' ||
    mime === 'text/markdown'
  ) {
    return parseMarkdown(file, ext || 'md');
  }
  if (ext === 'epub' || mime === 'application/epub+zip') {
    return parseEpub(file);
  }
  if (
    ext === 'html' ||
    ext === 'htm' ||
    ext === 'xhtml' ||
    ext === 'mhtml' ||
    ext === 'mht' ||
    mime === 'text/html' ||
    mime === 'application/xhtml+xml'
  ) {
    return parseHtmlDocument(file, ext || 'html');
  }
  return parsePlainOrCode(file, ext);
}
