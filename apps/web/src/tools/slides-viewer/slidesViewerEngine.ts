import JSZip from 'jszip';
import { marked } from 'marked';
import {
  parse as parsePptx,
  type BaseElement,
  type Element as PptxElement,
  type Fill as PptxFill,
  type Slide as PptxSlide,
} from 'pptxtojson';
import type { LoadedFile } from '../../components/ui/FileDropzone';
import { i18n } from '../../i18n';
import {
  isSafeDataImageUrl,
  sanitizeOfficeHtml,
} from '../../engines/officeSanitize';
import { parseYamlFrontmatter } from '../doc-viewer/docViewerEngine';

export type PresentationFormat = 'pptx' | 'odp' | 'markdown' | 'html';

export interface SlideBackground {
  color?: string;
  gradient?: string;
  imageSrc?: string;
}

export interface SlideTableCell {
  text: string;
  colSpan?: number;
  rowSpan?: number;
  fillColor?: string;
  fontColor?: string;
  bold?: boolean;
  vAlign?: string;
}

export interface SlideChartSeries {
  label: string;
  values: { x: string; y: number }[];
  color?: string;
}

export type SlideElement =
  | {
      kind: 'text';
      id: string;
      left: number;
      top: number;
      width: number;
      height: number;
      rotate: number;
      flipH?: boolean;
      flipV?: boolean;
      fillColor?: string;
      fillGradient?: string;
      borderColor?: string;
      borderWidth?: number;
      borderType?: 'solid' | 'dashed' | 'dotted';
      borderRadius?: number;
      vAlign?: string;
      html: string;
    }
  | {
      kind: 'image';
      id: string;
      left: number;
      top: number;
      width: number;
      height: number;
      rotate: number;
      flipH?: boolean;
      flipV?: boolean;
      src: string;
      opacity?: number;
    }
  | {
      kind: 'table';
      id: string;
      left: number;
      top: number;
      width: number;
      height: number;
      rows: SlideTableCell[][];
      colWidths?: number[];
    }
  | {
      kind: 'chart';
      id: string;
      left: number;
      top: number;
      width: number;
      height: number;
      chartType: 'bar' | 'line' | 'pie';
      series: SlideChartSeries[];
    }
  | {
      kind: 'htmlBlock';
      id: string;
      html: string;
    };

export interface PresentationSlide {
  index: number;
  title: string;
  background: SlideBackground;
  elements: SlideElement[];
  note: string;
  plainText: string;
}

export interface PresentationDeck {
  format: PresentationFormat;
  formatLabel: string;
  widthPt: number;
  heightPt: number;
  metadata: {
    title?: string;
    author?: string;
    subject?: string;
    slideCount: number;
  };
  slides: PresentationSlide[];
}

export interface SlideSearchHit {
  slideIndex: number;
  inNote: boolean;
  count: number;
  snippet: string;
}

const MAX_XML_BYTES = 25 * 1024 * 1024;
const MAX_MEDIA_BYTES = 50 * 1024 * 1024;
const DEFAULT_COLORS = ['#2563eb', '#f97316', '#10b981', '#8b5cf6', '#eab308', '#ec4899'];

function getExt(name: string): string {
  const idx = name.lastIndexOf('.');
  return idx >= 0 ? name.slice(idx + 1).trim().toLowerCase() : '';
}

function decodeUtf8(bytes: Uint8Array): string {
  return new TextDecoder('utf-8', { fatal: false }).decode(bytes).replace(/^\uFEFF/, '');
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function uint8ToBase64(bytes: Uint8Array): string {
  const chunk = 0x8000;
  let bin = '';
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

function stripTags(html: string): string {
  if (!html) return '';
  if (typeof DOMParser === 'undefined') {
    return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  }
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  return (doc.body.textContent ?? '').replace(/\s+/g, ' ').trim();
}

function safeColor(color?: string): string | undefined {
  if (!color) return undefined;
  const t = color.trim();
  if (!t || t === 'transparent' || t === 'none') return undefined;
  if (/^(?:#[0-9a-fA-F]{3,8}|rgba?\([^)]+\)|hsla?\([^)]+\)|[a-zA-Z]{3,20})$/.test(t)) {
    return t;
  }
  return undefined;
}

function convertFill(fill?: PptxFill): SlideBackground {
  if (!fill) return {};
  if (fill.type === 'color') {
    return { color: safeColor(fill.value) };
  }
  if (fill.type === 'gradient' && fill.value?.colors?.length) {
    const stops = fill.value.colors
      .map((c) => {
        const col = safeColor(c.color);
        return col ? `${col} ${c.pos}` : null;
      })
      .filter((s): s is string => Boolean(s));
    if (stops.length >= 2) {
      const rot = Number.isFinite(fill.value.rot) ? fill.value.rot : 90;
      return {
        gradient:
          fill.value.path === 'circle'
            ? `radial-gradient(circle, ${stops.join(', ')})`
            : `linear-gradient(${rot}deg, ${stops.join(', ')})`,
      };
    }
  }
  if (fill.type === 'image' && fill.value?.base64 && isSafeDataImageUrl(fill.value.base64)) {
    return { imageSrc: fill.value.base64 };
  }
  return {};
}

function mapPptxElement(
  el: BaseElement,
  offsetX: number,
  offsetY: number,
  out: SlideElement[],
): void {
  const left = (Number(el.left) || 0) + offsetX;
  const top = (Number(el.top) || 0) + offsetY;
  const width = Math.max(1, Number(el.width) || 1);
  const height = Math.max(1, Number(el.height) || 1);

  if (el.type === 'text' || el.type === 'shape') {
    const bg = convertFill(el.fill);
    const hasContent = Boolean(el.content && el.content.trim());
    const hasBox = Boolean(bg.color || bg.gradient || (el.borderWidth && el.borderWidth > 0 && el.borderColor));
    if (!hasContent && !hasBox) return;

    const sanitized = hasContent
      ? sanitizeOfficeHtml(el.content, { allowInlineStyle: true })
      : '';
    const isRound =
      el.type === 'shape' &&
      (el.shapType === 'roundRect' || el.shapType === 'ellipse' || el.shapType === 'oval');
    out.push({
      kind: 'text',
      id: el.id || `el-${out.length}`,
      left,
      top,
      width,
      height,
      rotate: Number(el.rotate) || 0,
      flipH: Boolean(el.isFlipH),
      flipV: Boolean(el.isFlipV),
      fillColor: bg.color,
      fillGradient: bg.gradient,
      borderColor: safeColor(el.borderColor),
      borderWidth: el.borderWidth || undefined,
      borderType: el.borderType,
      borderRadius:
        el.type === 'shape' && (el.shapType === 'ellipse' || el.shapType === 'oval')
          ? 9999
          : isRound
            ? 8
            : 0,
      vAlign: el.vAlign,
      html: sanitized,
    });
  } else if (el.type === 'image') {
    const src = el.base64 ?? '';
    if (!src || !isSafeDataImageUrl(src)) return;
    out.push({
      kind: 'image',
      id: el.id || `img-${out.length}`,
      left,
      top,
      width,
      height,
      rotate: Number(el.rotate) || 0,
      flipH: Boolean(el.isFlipH),
      flipV: Boolean(el.isFlipV),
      src,
      opacity: typeof el.opacity === 'number' ? el.opacity : undefined,
    });
  } else if (el.type === 'table') {
    const rows: SlideTableCell[][] = (el.data ?? []).map((row) =>
      row.map((cell) => ({
        text: cell.text ?? '',
        colSpan: cell.colSpan,
        rowSpan: cell.rowSpan,
        fillColor: safeColor(cell.fillColor),
        fontColor: safeColor(cell.fontColor),
        bold: Boolean(cell.fontBold),
        vAlign: cell.vAlign,
      })),
    );
    out.push({
      kind: 'table',
      id: el.id || `tbl-${out.length}`,
      left,
      top,
      width,
      height,
      rows,
      colWidths: el.colWidths,
    });
  } else if (el.type === 'chart') {
    if ('data' in el && Array.isArray(el.data) && el.chartType !== 'scatterChart' && el.chartType !== 'bubbleChart') {
      const ct = el.chartType.toLowerCase();
      const chartKind: 'bar' | 'line' | 'pie' =
        ct.includes('pie') || ct.includes('doughnut')
          ? 'pie'
          : ct.includes('line') || ct.includes('area')
            ? 'line'
            : 'bar';
      const series: SlideChartSeries[] = el.data.map((item, idx) => ({
        label: item.key || i18n.t('slidesViewer.seriesFallback', { ns: 'tools-docs', number: idx + 1 }),
        values: (item.values ?? []).map((v) => ({ x: String(v.x ?? ''), y: Number(v.y) || 0 })),
        color: safeColor(el.colors?.[idx]) ?? DEFAULT_COLORS[idx % DEFAULT_COLORS.length],
      }));
      if (series.length > 0) {
        out.push({
          kind: 'chart',
          id: el.id || `chart-${out.length}`,
          left,
          top,
          width,
          height,
          chartType: chartKind,
          series,
        });
      }
    }
  } else if (el.type === 'diagram') {
    for (const child of el.elements ?? []) {
      mapPptxElement(child, left, top, out);
    }
  } else if (el.type === 'math') {
    if (el.picBase64 && isSafeDataImageUrl(el.picBase64)) {
      out.push({
        kind: 'image',
        id: el.id || `math-${out.length}`,
        left,
        top,
        width,
        height,
        rotate: 0,
        src: el.picBase64,
      });
    } else if (el.text || el.latex) {
      out.push({
        kind: 'text',
        id: el.id || `math-${out.length}`,
        left,
        top,
        width,
        height,
        rotate: 0,
        html: `<p><code>${escapeHtml(el.text || el.latex)}</code></p>`,
      });
    }
  }
}

function flattenPptxElements(
  elements: PptxElement[] | undefined,
  offsetX: number,
  offsetY: number,
  out: SlideElement[],
): void {
  if (!elements) return;
  for (const el of elements) {
    if (el.type === 'group') {
      flattenPptxElements(el.elements, offsetX + (Number(el.left) || 0), offsetY + (Number(el.top) || 0), out);
    } else {
      mapPptxElement(el, offsetX, offsetY, out);
    }
  }
}

function getZipCaseInsensitive(zip: JSZip, target: string): JSZip.JSZipObject | null {
  const direct = zip.file(target);
  if (direct) return direct;
  const low = target.toLowerCase();
  for (const k of Object.keys(zip.files)) {
    if (!zip.files[k].dir && k.toLowerCase() === low) return zip.files[k];
  }
  return null;
}

function normalizePath(baseDir: string, ref: string): string {
  const raw = ref.startsWith('/') ? ref.slice(1) : `${baseDir}${ref}`;
  const parts: string[] = [];
  for (const seg of raw.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') parts.pop();
    else parts.push(seg);
  }
  return parts.join('/');
}

async function extractPptxExtras(bytes: Uint8Array): Promise<{
  title?: string;
  author?: string;
  subject?: string;
  notesBySlide: Map<number, string>;
}> {
  const notesBySlide = new Map<number, string>();
  let title: string | undefined;
  let author: string | undefined;
  let subject: string | undefined;

  try {
    const zip = await JSZip.loadAsync(bytes);
    const parser = new DOMParser();

    const coreEntry = getZipCaseInsensitive(zip, 'docProps/core.xml');
    if (coreEntry) {
      const xml = decodeUtf8(await coreEntry.async('uint8array'));
      if (xml.length <= MAX_XML_BYTES) {
        const doc = parser.parseFromString(xml, 'application/xml');
        const pick = (name: string) =>
          Array.from(doc.getElementsByTagName('*'))
            .find((e) => e.localName === name)
            ?.textContent?.trim() || undefined;
        title = pick('title');
        author = pick('creator');
        subject = pick('subject');
      }
    }

    for (const key of Object.keys(zip.files)) {
      const m = key.match(/^ppt\/slides\/_rels\/slide(\d+)\.xml\.rels$/i);
      if (!m) continue;
      const slideIdx = Number(m[1]);
      const relsXml = decodeUtf8(await zip.files[key].async('uint8array'));
      const relsDoc = parser.parseFromString(relsXml, 'application/xml');
      for (const rel of Array.from(relsDoc.getElementsByTagName('*'))) {
        if (rel.localName !== 'Relationship') continue;
        const type = rel.getAttribute('Type') ?? '';
        const target = rel.getAttribute('Target') ?? '';
        if (!type.toLowerCase().includes('notesslide') || !target) continue;
        const notePath = normalizePath('ppt/slides/', target);
        const noteEntry = getZipCaseInsensitive(zip, notePath);
        if (!noteEntry) continue;
        const noteXml = decodeUtf8(await noteEntry.async('uint8array'));
        const noteDoc = parser.parseFromString(noteXml, 'application/xml');
        const paras: string[] = [];
        for (const p of Array.from(noteDoc.getElementsByTagName('*'))) {
          if (p.localName !== 'p') continue;
          const tNodes = Array.from(p.getElementsByTagName('*'))
            .filter((n) => n.localName === 't')
            .map((n) => n.textContent ?? '')
            .join('');
          const trimmed = tNodes.trim();
          if (trimmed && !/^\d+$/.test(trimmed)) paras.push(trimmed);
        }
        if (paras.length > 0) {
          notesBySlide.set(slideIdx, paras.join('\n'));
        }
      }
    }
  } catch {
    // Extras are best-effort
  }

  return { title, author, subject, notesBySlide };
}

function summarizeSlideText(elements: SlideElement[]): string {
  const parts: string[] = [];
  for (const el of elements) {
    if (el.kind === 'text' || el.kind === 'htmlBlock') {
      const t = stripTags(el.html);
      if (t) parts.push(t);
    } else if (el.kind === 'table') {
      for (const row of el.rows) {
        for (const cell of row) {
          if (cell.text.trim()) parts.push(cell.text.trim());
        }
      }
    }
  }
  return parts.join('\n');
}

function deriveSlideTitle(elements: SlideElement[], plainText: string, index: number): string {
  for (const el of elements) {
    if (el.kind === 'htmlBlock') {
      const doc = new DOMParser().parseFromString(`<body>${el.html}</body>`, 'text/html');
      const h = doc.body.querySelector('h1, h2, h3')?.textContent?.trim();
      if (h) return h.slice(0, 80);
    }
  }
  const firstLine = plainText.split(/\r?\n/).find((l) => l.trim().length > 0)?.trim();
  return firstLine
    ? firstLine.slice(0, 80)
    : i18n.t('slidesViewer.slideFallback', { ns: 'tools-docs', number: index });
}

async function parsePptxFile(file: LoadedFile, ext: string): Promise<PresentationDeck> {
  const copy = new Uint8Array(file.bytes.byteLength);
  copy.set(file.bytes);
  const buffer = copy.buffer;
  const [parsed, extras] = await Promise.all([
    parsePptx(buffer, { imageMode: 'base64' }),
    extractPptxExtras(file.bytes),
  ]);

  const widthPt = Math.max(100, Number(parsed.size?.width) || 960);
  const heightPt = Math.max(100, Number(parsed.size?.height) || 540);

  const slides: PresentationSlide[] = (parsed.slides ?? []).map((s: PptxSlide, idx: number) => {
    const slideNum = idx + 1;
    const elements: SlideElement[] = [];
    flattenPptxElements(s.layoutElements, 0, 0, elements);
    flattenPptxElements(s.elements, 0, 0, elements);

    const note = (s.note?.trim() || extras.notesBySlide.get(slideNum) || '').trim();
    const plainText = summarizeSlideText(elements);
    return {
      index: slideNum,
      title: deriveSlideTitle(elements, plainText, slideNum),
      background: convertFill(s.fill),
      elements,
      note,
      plainText,
    };
  });

  const formatLabel =
    ext === 'ppsx'
      ? i18n.t('slidesViewer.formats.ppsx', { ns: 'tools-docs' })
      : ext === 'potx'
        ? i18n.t('slidesViewer.formats.potx', { ns: 'tools-docs' })
        : ext === 'pptm'
          ? i18n.t('slidesViewer.formats.pptm', { ns: 'tools-docs' })
          : i18n.t('slidesViewer.formats.pptx', { ns: 'tools-docs' });

  return {
    format: 'pptx',
    formatLabel,
    widthPt,
    heightPt,
    metadata: {
      title: extras.title,
      author: extras.author,
      subject: extras.subject,
      slideCount: slides.length,
    },
    slides,
  };
}

function unitToPx(raw: string | null | undefined, fallback = 0): number {
  if (!raw) return fallback;
  const m = raw.trim().match(/^(-?[0-9.]+)\s*(cm|mm|in|pt|pc|px)?$/i);
  if (!m) return fallback;
  const val = Number(m[1]);
  if (!Number.isFinite(val)) return fallback;
  switch ((m[2] ?? 'px').toLowerCase()) {
    case 'cm':
      return val * 37.795;
    case 'mm':
      return val * 3.7795;
    case 'in':
      return val * 96;
    case 'pt':
      return val * (96 / 72);
    case 'pc':
      return val * 16;
    default:
      return val;
  }
}

async function parseOdpFile(file: LoadedFile, ext: string): Promise<PresentationDeck> {
  const parser = new DOMParser();
  const imageMap = new Map<string, string>();
  let contentDoc: Document;
  let stylesDoc: Document | null = null;
  let title: string | undefined;
  let author: string | undefined;

  if (ext === 'fodp') {
    contentDoc = parser.parseFromString(decodeUtf8(file.bytes), 'application/xml');
    stylesDoc = contentDoc;
  } else {
    const zip = await JSZip.loadAsync(file.bytes);
    const contentEntry = getZipCaseInsensitive(zip, 'content.xml');
    if (!contentEntry) {
      throw new Error(i18n.t('slidesViewer.errors.odpMissingContent', { ns: 'tools-docs' }));
    }
    const contentBytes = await contentEntry.async('uint8array');
    if (contentBytes.byteLength > MAX_XML_BYTES) {
      throw new Error(i18n.t('slidesViewer.errors.odpXmlLimit', { ns: 'tools-docs' }));
    }
    contentDoc = parser.parseFromString(decodeUtf8(contentBytes), 'application/xml');

    const stylesEntry = getZipCaseInsensitive(zip, 'styles.xml');
    if (stylesEntry) {
      stylesDoc = parser.parseFromString(
        decodeUtf8(await stylesEntry.async('uint8array')),
        'application/xml',
      );
    }

    const metaEntry = getZipCaseInsensitive(zip, 'meta.xml');
    if (metaEntry) {
      const metaDoc = parser.parseFromString(
        decodeUtf8(await metaEntry.async('uint8array')),
        'application/xml',
      );
      const pick = (name: string) =>
        Array.from(metaDoc.getElementsByTagName('*'))
          .find((e) => e.localName === name)
          ?.textContent?.trim() || undefined;
      title = pick('title');
      author = pick('initial-creator') ?? pick('creator');
    }

    let totalMedia = 0;
    for (const [path, entry] of Object.entries(zip.files)) {
      if (entry.dir || !path.startsWith('Pictures/')) continue;
      const e = getExt(path);
      const mime =
        e === 'png'
          ? 'image/png'
          : e === 'jpg' || e === 'jpeg'
            ? 'image/jpeg'
            : e === 'gif'
              ? 'image/gif'
              : e === 'webp'
                ? 'image/webp'
                : e === 'bmp'
                  ? 'image/bmp'
                  : null;
      if (!mime) continue;
      const imgBytes = await entry.async('uint8array');
      totalMedia += imgBytes.byteLength;
      if (totalMedia > MAX_MEDIA_BYTES) break;
      const uri = `data:${mime};base64,${uint8ToBase64(imgBytes)}`;
      if (isSafeDataImageUrl(uri)) imageMap.set(path, uri);
    }
  }

  let widthPt = 960;
  let heightPt = 540;
  if (stylesDoc) {
    const props = Array.from(stylesDoc.getElementsByTagName('*')).find(
      (e) => e.localName === 'page-layout-properties',
    );
    if (props) {
      widthPt = Math.max(200, unitToPx(props.getAttribute('fo:page-width'), 960));
      heightPt = Math.max(150, unitToPx(props.getAttribute('fo:page-height'), 540));
    }
  }

  const pageNodes = Array.from(contentDoc.getElementsByTagName('*')).filter(
    (e) => e.localName === 'page',
  );

  const renderOdpTextBox = (box: Element): string => {
    const blocks: string[] = [];
    for (const child of Array.from(box.children)) {
      if (child.localName === 'p') {
        blocks.push(`<p>${escapeHtml(child.textContent ?? '')}</p>`);
      } else if (child.localName === 'list') {
        const lis = Array.from(child.children)
          .filter((li) => li.localName === 'list-item')
          .map((li) => `<li>${escapeHtml((li.textContent ?? '').trim())}</li>`)
          .join('');
        blocks.push(`<ul>${lis}</ul>`);
      }
    }
    return sanitizeOfficeHtml(blocks.join('\n'), { allowInlineStyle: false });
  };

  const slides: PresentationSlide[] = pageNodes.map((page, idx) => {
    const slideNum = idx + 1;
    const elements: SlideElement[] = [];
    const notesParts: string[] = [];

    for (const child of Array.from(page.children)) {
      if (child.localName === 'notes') {
        const txt = (child.textContent ?? '').trim();
        if (txt) notesParts.push(txt);
        continue;
      }
      if (child.localName !== 'frame') continue;
      const left = unitToPx(child.getAttribute('svg:x'), 40);
      const top = unitToPx(child.getAttribute('svg:y'), 40);
      const width = Math.max(24, unitToPx(child.getAttribute('svg:width'), 320));
      const height = Math.max(20, unitToPx(child.getAttribute('svg:height'), 100));

      const textBox = Array.from(child.children).find((c) => c.localName === 'text-box');
      const imgEl = Array.from(child.children).find((c) => c.localName === 'image');
      const tableEl = Array.from(child.children).find((c) => c.localName === 'table');

      if (textBox) {
        const html = renderOdpTextBox(textBox);
        if (html.trim()) {
          elements.push({
            kind: 'text',
            id: `odp-t-${slideNum}-${elements.length}`,
            left,
            top,
            width,
            height,
            rotate: 0,
            html,
          });
        }
      } else if (imgEl) {
        const href = imgEl.getAttribute('xlink:href') ?? '';
        const src = imageMap.get(href) ?? imageMap.get(href.replace(/^\/+/, ''));
        if (src && isSafeDataImageUrl(src)) {
          elements.push({
            kind: 'image',
            id: `odp-i-${slideNum}-${elements.length}`,
            left,
            top,
            width,
            height,
            rotate: 0,
            src,
          });
        }
      } else if (tableEl) {
        const rows: SlideTableCell[][] = Array.from(tableEl.children)
          .filter((r) => r.localName === 'table-row')
          .map((r) =>
            Array.from(r.children)
              .filter((c) => c.localName === 'table-cell')
              .map((c) => ({
                text: (c.textContent ?? '').trim(),
                colSpan: Number(c.getAttribute('table:number-columns-spanned') ?? '1') || 1,
                rowSpan: Number(c.getAttribute('table:number-rows-spanned') ?? '1') || 1,
              })),
          );
        if (rows.length > 0) {
          elements.push({
            kind: 'table',
            id: `odp-tbl-${slideNum}-${elements.length}`,
            left,
            top,
            width,
            height,
            rows,
          });
        }
      }
    }

    const plainText = summarizeSlideText(elements);
    return {
      index: slideNum,
      title: page.getAttribute('draw:name')?.trim() || deriveSlideTitle(elements, plainText, slideNum),
      background: { color: '#ffffff' },
      elements,
      note: notesParts.join('\n'),
      plainText,
    };
  });

  const formatLabel =
    ext === 'fodp'
      ? i18n.t('slidesViewer.formats.fodp', { ns: 'tools-docs' })
      : ext === 'otp'
        ? i18n.t('slidesViewer.formats.otp', { ns: 'tools-docs' })
        : i18n.t('slidesViewer.formats.odp', { ns: 'tools-docs' });

  return {
    format: 'odp',
    formatLabel,
    widthPt,
    heightPt,
    metadata: {
      title,
      author,
      slideCount: slides.length,
    },
    slides,
  };
}

function splitMarkdownSlides(markdown: string): string[] {
  const chunks: string[] = [];
  let buf: string[] = [];
  let inFence = false;

  for (const line of markdown.split(/\r?\n/)) {
    if (/^\s*(`{3,}|~{3,})/.test(line)) {
      inFence = !inFence;
      buf.push(line);
      continue;
    }
    if (!inFence && /^\s*---\s*$/.test(line)) {
      chunks.push(buf.join('\n').trim());
      buf = [];
      continue;
    }
    buf.push(line);
  }
  if (buf.length > 0) {
    chunks.push(buf.join('\n').trim());
  }
  return chunks.filter(Boolean);
}

function parseMarkdownDeck(file: LoadedFile): PresentationDeck {
  const raw = decodeUtf8(file.bytes);
  const { body, meta } = parseYamlFrontmatter(raw);
  const rawSlides = splitMarkdownSlides(body);
  const segments = rawSlides.length > 0 ? rawSlides : [body.trim()];

  const slides: PresentationSlide[] = segments.map((seg, idx) => {
    const notes: string[] = [];
    const cleaned = seg
      .replace(/<!--\s*(?:notes?|speaker notes?)\s*:?\s*([\s\S]*?)-->/gi, (_m, n: string) => {
        if (n.trim()) notes.push(n.trim());
        return '';
      })
      .replace(/^\s*Note:\s*(.+)$/gim, (_m, n: string) => {
        if (n.trim()) notes.push(n.trim());
        return '';
      });

    const rendered = marked.parse(cleaned, { gfm: true, breaks: false, async: false }) as string;
    const html = sanitizeOfficeHtml(rendered, { allowInlineStyle: false });
    const elements: SlideElement[] = [{ kind: 'htmlBlock', id: `md-s-${idx + 1}`, html }];
    const plainText = stripTags(html);
    return {
      index: idx + 1,
      title: deriveSlideTitle(elements, plainText, idx + 1),
      background: { color: '#ffffff' },
      elements,
      note: notes.join('\n'),
      plainText,
    };
  });

  return {
    format: 'markdown',
    formatLabel: i18n.t('slidesViewer.formats.markdown', { ns: 'tools-docs' }),
    widthPt: 960,
    heightPt: 540,
    metadata: {
      title: meta.title,
      author: meta.author,
      slideCount: slides.length,
    },
    slides,
  };
}

function parseHtmlDeck(file: LoadedFile): PresentationDeck {
  const raw = decodeUtf8(file.bytes);
  const doc = new DOMParser().parseFromString(raw, 'text/html');
  const title = doc.querySelector('title')?.textContent?.trim() || undefined;
  const sections = Array.from(doc.body.querySelectorAll('section'));
  const sources = sections.length > 0 ? sections.map((s) => s.innerHTML) : [doc.body.innerHTML];

  const slides: PresentationSlide[] = sources.map((src, idx) => {
    const html = sanitizeOfficeHtml(src, { allowInlineStyle: true });
    const elements: SlideElement[] = [{ kind: 'htmlBlock', id: `html-s-${idx + 1}`, html }];
    const plainText = stripTags(html);
    return {
      index: idx + 1,
      title: deriveSlideTitle(elements, plainText, idx + 1),
      background: { color: '#ffffff' },
      elements,
      note: '',
      plainText,
    };
  });

  return {
    format: 'html',
    formatLabel: i18n.t('slidesViewer.formats.html', { ns: 'tools-docs' }),
    widthPt: 960,
    heightPt: 540,
    metadata: {
      title,
      slideCount: slides.length,
    },
    slides,
  };
}

/**
 * Parses a local presentation deck (PPTX, PPSX, POTX, PPTM, ODP, OTP, FODP, Markdown `---` decks,
 * or HTML `<section>` decks) entirely offline with strict HTML/image sanitization.
 */
export async function parsePresentationFile(file: LoadedFile): Promise<PresentationDeck> {
  const ext = getExt(file.name);
  const mime = (file.type || '').toLowerCase();

  if (
    ext === 'pptx' ||
    ext === 'ppsx' ||
    ext === 'potx' ||
    ext === 'pptm' ||
    mime.includes('presentationml')
  ) {
    return parsePptxFile(file, ext || 'pptx');
  }
  if (
    ext === 'odp' ||
    ext === 'otp' ||
    ext === 'fodp' ||
    mime === 'application/vnd.oasis.opendocument.presentation'
  ) {
    return parseOdpFile(file, ext || 'odp');
  }
  if (ext === 'md' || ext === 'markdown' || mime === 'text/markdown') {
    return parseMarkdownDeck(file);
  }
  return parseHtmlDeck(file);
}

/**
 * Searches slide text and speaker notes across the full presentation deck.
 */
export function searchDeckSlides(deck: PresentationDeck, query: string): SlideSearchHit[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];

  const hits: SlideSearchHit[] = [];
  for (const slide of deck.slides) {
    const bodyLow = slide.plainText.toLowerCase();
    const noteLow = slide.note.toLowerCase();
    let count = 0;
    let firstIdx = -1;
    let inNote = false;

    let pos = bodyLow.indexOf(needle);
    while (pos >= 0) {
      if (firstIdx < 0) firstIdx = pos;
      count += 1;
      pos = bodyLow.indexOf(needle, pos + needle.length);
    }

    let notePos = noteLow.indexOf(needle);
    while (notePos >= 0) {
      if (firstIdx < 0) {
        firstIdx = notePos;
        inNote = true;
      }
      count += 1;
      notePos = noteLow.indexOf(needle, notePos + needle.length);
    }

    if (count > 0) {
      const source = inNote ? slide.note : slide.plainText;
      const start = Math.max(0, firstIdx - 28);
      const end = Math.min(source.length, firstIdx + needle.length + 40);
      hits.push({
        slideIndex: slide.index,
        inNote,
        count,
        snippet: source.slice(start, end).replace(/\s+/g, ' '),
      });
    }
  }
  return hits;
}

/**
 * Computes a clamped zoom scale that fits a slide cleanly within its reading stage.
 */
export function computeSlideFitScale(
  slideW: number,
  slideH: number,
  stageW: number,
  stageH: number,
  mode: 'page' | 'width',
): number {
  if (slideW <= 0 || slideH <= 0 || stageW <= 0 || stageH <= 0) return 1;
  const padX = 24;
  const padY = 24;
  const availW = Math.max(80, stageW - padX);
  const availH = Math.max(80, stageH - padY);
  const wRatio = availW / slideW;
  const raw = mode === 'width' ? wRatio : Math.min(wRatio, availH / slideH);
  return Math.max(0.15, Math.min(2.5, Math.floor(raw * 100) / 100));
}

/**
 * Exports all slides' extracted text and speaker notes as plain text.
 */
export function exportDeckPlainText(deck: PresentationDeck): string {
  return deck.slides
    .map((s) => {
      const lines = [
        i18n.t('slidesViewer.exportSlideHeader', {
          ns: 'tools-docs',
          index: s.index,
          title: s.title,
        }),
      ];
      if (s.plainText) lines.push(s.plainText);
      if (s.note) {
        lines.push('', i18n.t('slidesViewer.exportSpeakerNotes', { ns: 'tools-docs' }), s.note);
      }
      return lines.join('\n');
    })
    .join('\n\n');
}
