import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import JSZip from 'jszip';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider, type LoadedFile } from '../components/ui';
import { engines } from '../engines';
import {
  clearSearchHighlights,
  highlightSearchInContainer,
  isSafeDataImageUrl,
  sanitizeCssText,
  sanitizeInlineStyle,
  sanitizeOfficeHtml,
} from '../engines/officeSanitize';
import type { WorkbookView } from '../engines/types';
import { clearPendingHandoff, setPendingHandoff } from '../platform';
import { classifyFile, detectFilesPayload } from '../platform/smartDetect';
import DocViewerTool from '../tools/doc-viewer';
import { parseDocumentFile } from '../tools/doc-viewer/docViewerEngine';
import SheetViewerTool from '../tools/sheet-viewer';
import {
  colIndexToLetters,
  computeColumnStats,
  filterAndSortRows,
  parseDifText,
  parseSpreadsheetFile,
  parseSylkText,
  serializeRowsToCsv,
} from '../tools/sheet-viewer/sheetViewerEngine';
import SlidesViewerTool from '../tools/slides-viewer';
import {
  computeSlideFitScale,
  exportDeckPlainText,
  parsePresentationFile,
  searchDeckSlides,
} from '../tools/slides-viewer/slidesViewerEngine';

const SAFE_PNG_B64 =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';

function wrap(node: React.ReactNode) {
  return render(
    <ThemeProvider>
      <MemoryRouter>{node}</MemoryRouter>
    </ThemeProvider>,
  );
}

function makeLoaded(bytes: Uint8Array, name: string, type = 'application/octet-stream'): LoadedFile {
  return { name, size: bytes.byteLength, type, bytes };
}

function textLoaded(text: string, name: string, type = 'text/plain'): LoadedFile {
  return makeLoaded(new TextEncoder().encode(text), name, type);
}

function makeRawFile(bytes: Uint8Array, name: string, type = 'application/octet-stream'): File {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const f = new File([copy.buffer], name, { type });
  Object.defineProperty(f, 'arrayBuffer', {
    value: async () => copy.buffer.slice(0),
  });
  return f;
}

async function buildSampleOdtBytes(): Promise<Uint8Array> {
  const zip = new JSZip();
  zip.file(
    'meta.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
    <office:document-meta xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"
      xmlns:dc="http://purl.org/dc/elements/1.1/">
      <office:meta><dc:title>ODT Spec</dc:title><dc:creator>Ada</dc:creator></office:meta>
    </office:document-meta>`,
  );
  zip.file(
    'styles.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
    <office:document-styles xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"
      xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0"
      xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0">
      <office:automatic-styles>
        <style:style style:name="T1" style:family="text">
          <style:text-properties fo:font-weight="bold" fo:color="#cc0000"/>
        </style:style>
      </office:automatic-styles>
    </office:document-styles>`,
  );
  zip.file(
    'content.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
    <office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"
      xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"
      xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0">
      <office:body><office:text>
        <text:h text:outline-level="1">Introduction</text:h>
        <text:p>Hello <text:span text:style-name="T1">World</text:span></text:p>
        <text:list><text:list-item><text:p>First bullet</text:p></text:list-item></text:list>
        <table:table><table:table-row><table:table-cell><text:p>Cell A1</text:p></table:table-cell></table:table-row></table:table>
      </office:text></office:body>
    </office:document-content>`,
  );
  return zip.generateAsync({ type: 'uint8array' });
}

async function buildSampleEpubBytes(): Promise<Uint8Array> {
  const zip = new JSZip();
  zip.file('mimetype', 'application/epub+zip');
  zip.file(
    'META-INF/container.xml',
    `<?xml version="1.0"?>
    <container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
      <rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
    </container>`,
  );
  zip.file(
    'OEBPS/content.opf',
    `<?xml version="1.0"?>
    <package xmlns="http://www.idpf.org/2007/opf" version="3.0">
      <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
        <dc:title>Offline Book</dc:title>
        <dc:creator>Grace Hopper</dc:creator>
        <dc:language>en</dc:language>
      </metadata>
      <manifest>
        <item id="ch1" href="ch1.xhtml" media-type="application/xhtml+xml"/>
        <item id="ch2" href="ch2.xhtml" media-type="application/xhtml+xml"/>
      </manifest>
      <spine>
        <itemref idref="ch1"/>
        <itemref idref="ch2"/>
      </spine>
    </package>`,
  );
  zip.file(
    'OEBPS/ch1.xhtml',
    `<html><head><title>Ch 1</title></head><body><h1>Chapter One</h1><p>Local reading <script>alert(1)</script><img src="https://evil.example/track.png" alt="tracker"/></p></body></html>`,
  );
  zip.file(
    'OEBPS/ch2.xhtml',
    `<html><head><title>Ch 2</title></head><body><h1>Chapter Two</h1><p>Privacy matters.</p></body></html>`,
  );
  return zip.generateAsync({ type: 'uint8array' });
}

async function buildSampleOdpBytes(): Promise<Uint8Array> {
  const zip = new JSZip();
  zip.file(
    'meta.xml',
    `<?xml version="1.0"?>
    <office:document-meta xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"
      xmlns:dc="http://purl.org/dc/elements/1.1/">
      <office:meta><dc:title>ODP Talk</dc:title><dc:creator>Linus</dc:creator></office:meta>
    </office:document-meta>`,
  );
  zip.file(
    'styles.xml',
    `<?xml version="1.0"?>
    <office:document-styles xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"
      xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0"
      xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0">
      <office:automatic-styles>
        <style:page-layout style:name="PM1">
          <style:page-layout-properties fo:page-width="28cm" fo:page-height="15.75cm"/>
        </style:page-layout>
      </office:automatic-styles>
    </office:document-styles>`,
  );
  zip.file(
    'content.xml',
    `<?xml version="1.0"?>
    <office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"
      xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0"
      xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0"
      xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"
      xmlns:presentation="urn:oasis:names:tc:opendocument:xmlns:presentation:1.0">
      <office:body><office:presentation>
        <draw:page draw:name="Welcome">
          <draw:frame svg:x="2cm" svg:y="2cm" svg:width="20cm" svg:height="5cm">
            <draw:text-box><text:p>Hello ODP Deck</text:p></draw:text-box>
          </draw:frame>
          <presentation:notes><draw:frame><draw:text-box><text:p>Remember to pause here</text:p></draw:text-box></draw:frame></presentation:notes>
        </draw:page>
        <draw:page draw:name="Agenda">
          <draw:frame svg:x="2cm" svg:y="2cm" svg:width="20cm" svg:height="6cm">
            <draw:text-box><text:list><text:list-item><text:p>Item One</text:p></text:list-item></text:list></draw:text-box>
          </draw:frame>
        </draw:page>
      </office:presentation></office:body>
    </office:document-content>`,
  );
  return zip.generateAsync({ type: 'uint8array' });
}

async function buildSamplePptxBytes(): Promise<Uint8Array> {
  const zip = new JSZip();
  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
    <Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
      <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
      <Default Extension="xml" ContentType="application/xml"/>
      <Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>
      <Override PartName="/ppt/slides/slide1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>
      <Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>
      <Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>
      <Override PartName="/ppt/notesSlides/notesSlide1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.notesSlide+xml"/>
    </Types>`,
  );
  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
    <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
      <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>
      <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
    </Relationships>`,
  );
  zip.file(
    'docProps/core.xml',
    `<?xml version="1.0"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Sample PPTX</dc:title><dc:creator>Ogun</dc:creator></cp:coreProperties>`,
  );
  zip.file(
    'ppt/presentation.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
    <p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
      <p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>
      <p:sldIdLst><p:sldId id="256" r:id="rId2"/></p:sldIdLst>
      <p:sldSz cx="9144000" cy="5143500" type="screen16x9"/>
      <p:notesSz cx="6858000" cy="9144000"/>
    </p:presentation>`,
  );
  zip.file(
    'ppt/_rels/presentation.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
    <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
      <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>
      <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide1.xml"/>
    </Relationships>`,
  );
  zip.file(
    'ppt/slideMasters/slideMaster1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
    <p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
      <p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>
      <p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>
    </p:sldMaster>`,
  );
  zip.file(
    'ppt/slideMasters/_rels/slideMaster1.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
    <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
      <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
    </Relationships>`,
  );
  zip.file(
    'ppt/slideLayouts/slideLayout1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
    <p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
      <p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>
    </p:sldLayout>`,
  );
  zip.file(
    'ppt/slideLayouts/_rels/slideLayout1.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
    <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
      <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/>
    </Relationships>`,
  );
  zip.file(
    'ppt/slides/slide1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
    <p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
      <p:cSld><p:spTree>
        <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>
        <p:sp>
          <p:nvSpPr><p:cNvPr id="2" name="Title"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
          <p:spPr><a:xfrm><a:off x="457200" y="457200"/><a:ext cx="6858000" cy="914400"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>
          <p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:t>Offline PPTX Title</a:t></a:r></a:p></p:txBody>
        </p:sp>
      </p:spTree></p:cSld>
    </p:sld>`,
  );
  zip.file(
    'ppt/slides/_rels/slide1.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
    <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
      <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
      <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide" Target="../notesSlides/notesSlide1.xml"/>
    </Relationships>`,
  );
  zip.file(
    'ppt/notesSlides/notesSlide1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
    <p:notes xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
      <p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>
        <p:sp><p:nvSpPr><p:cNvPr id="2" name="Notes"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
          <p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:t>Key talking point here</a:t></a:r></a:p></p:txBody>
        </p:sp>
      </p:spTree></p:cSld>
    </p:notes>`,
  );
  return zip.generateAsync({ type: 'uint8array' });
}

describe('Offline Document, Spreadsheet & Presentation Viewers', () => {
  afterEach(() => {
    cleanup();
    clearPendingHandoff();
    vi.restoreAllMocks();
  });

  describe('officeSanitize defense-in-depth security', () => {
    it('allows only inline raster data URLs and strips remote, SVG, and script vectors', () => {
      expect(isSafeDataImageUrl(SAFE_PNG_B64)).toBe(true);
      expect(isSafeDataImageUrl('https://evil.example/pixel.png')).toBe(false);
      expect(isSafeDataImageUrl('//evil.example/pixel.png')).toBe(false);
      expect(isSafeDataImageUrl('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=')).toBe(false);
      expect(isSafeDataImageUrl('javascript:alert(1)')).toBe(false);

      const dirtyCss = `
        @import url("https://evil.example/a.css");
        @font-face { font-family: X; src: url("https://evil.example/f.woff2"); }
        .ok { color: red; background-image: url("https://evil.example/bg.png"); }
        .safe { background-image: url("${SAFE_PNG_B64}"); width: expression(alert(1)); }
      `;
      const cleanCss = sanitizeCssText(dirtyCss);
      expect(cleanCss).not.toContain('@import');
      expect(cleanCss).not.toContain('evil.example');
      expect(cleanCss).not.toContain('expression(');
      expect(cleanCss).toContain(SAFE_PNG_B64);

      expect(sanitizeInlineStyle('color: #111; background-image: url(https://evil.example/x); font-weight: 700'))
        .toBe('color: #111; font-weight: 700');

      const dirtyHtml = `
        <p onclick="alert(1)" style="color: navy; behavior: url(evil.htc);">Safe</p>
        <script>window.pwned = true</script>
        <iframe src="https://evil.example"></iframe>
        <a href="javascript:alert(1)">bad</a>
        <a href="https://ogun.download">good</a>
        <img src="https://evil.example/beacon.png" alt="tracker" />
        <img src="data:image/svg+xml;base64,PHN2Zz4=" alt="svg" />
        <img src="${SAFE_PNG_B64}" alt="safe-png" />
      `;
      const clean = sanitizeOfficeHtml(dirtyHtml, { allowInlineStyle: true });
      expect(clean).not.toContain('<script');
      expect(clean).not.toContain('<iframe');
      expect(clean).not.toContain('onclick');
      expect(clean).not.toContain('javascript:');
      expect(clean).not.toContain('evil.example');
      expect(clean).not.toContain('data:image/svg+xml');
      expect(clean).toContain('[Image omitted: tracker]');
      expect(clean).toContain('rel="noopener noreferrer"');
      expect(clean).toContain(SAFE_PNG_B64);
    });

    it('highlights and clears search hits cleanly without innerHTML mutation', () => {
      const box = document.createElement('div');
      const p = document.createElement('p');
      p.textContent = 'Find alpha and another ALPHA here';
      box.appendChild(p);
      const count = highlightSearchInContainer(box, 'alpha', 1);
      expect(count).toBe(2);
      expect(box.querySelectorAll('mark.ogun-find-hit')).toHaveLength(2);
      expect(box.querySelectorAll('mark.ogun-find-hit-active')).toHaveLength(1);
      clearSearchHighlights(box);
      expect(box.querySelectorAll('mark')).toHaveLength(0);
      expect(box.textContent).toBe('Find alpha and another ALPHA here');
    });
  });

  describe('Document Viewer engine & UI', () => {
    it('parses ODT, EPUB, RTF, Markdown with frontmatter, HTML, MHTML, and plain text', async () => {
      const odt = await parseDocumentFile(makeLoaded(await buildSampleOdtBytes(), 'spec.odt'));
      expect(odt.format).toBe('odt');
      expect(odt.metadata.title).toBe('ODT Spec');
      expect(odt.metadata.author).toBe('Ada');
      expect(odt.outline.map((h) => h.title)).toContain('Introduction');
      expect(odt.rawText).toContain('Cell A1');

      const epub = await parseDocumentFile(makeLoaded(await buildSampleEpubBytes(), 'book.epub'));
      expect(epub.format).toBe('epub');
      expect(epub.metadata.title).toBe('Offline Book');
      expect(epub.metadata.sections).toBe(2);
      expect(epub.html).not.toContain('<script');
      expect(epub.html).not.toContain('evil.example');

      const rtf = await parseDocumentFile(
        textLoaded('{\\rtf1\\ansi{\\b Bold RTF}\\par Second line}', 'note.rtf', 'application/rtf'),
      );
      expect(rtf.format).toBe('rtf');
      expect(rtf.rawText).toContain('Bold RTF');

      const md = await parseDocumentFile(
        textLoaded('---\ntitle: My Guide\nauthor: Turing\n---\n# Heading One\n\nBody text.', 'guide.md'),
      );
      expect(md.format).toBe('markdown');
      expect(md.metadata.title).toBe('My Guide');
      expect(md.outline[0].title).toBe('Heading One');

      const mhtml = [
        'MIME-Version: 1.0',
        'Content-Type: multipart/related; boundary="BOUND"',
        '',
        '--BOUND',
        'Content-Type: text/html',
        '',
        '<html><title>Saved Page</title><body><h1>Hello MHTML</h1><img src="cid:img1" alt="pic"/></body></html>',
        '--BOUND',
        'Content-Type: image/png',
        'Content-Transfer-Encoding: base64',
        'Content-ID: <img1>',
        '',
        SAFE_PNG_B64.split(',')[1],
        '--BOUND--',
      ].join('\r\n');
      const parsedMhtml = await parseDocumentFile(textLoaded(mhtml, 'page.mhtml'));
      expect(parsedMhtml.format).toBe('mhtml');
      expect(parsedMhtml.html).toContain(SAFE_PNG_B64);

      const code = await parseDocumentFile(textLoaded('const x = 1;\nconst y = 2;', 'main.ts'));
      expect(code.mode).toBe('text');
      expect(code.isCode).toBe(true);
      expect(code.metadata.lineCount).toBe(2);
    });

    it('renders Document Viewer UI with outline, find, source toggle, zoom, and config info', async () => {
      wrap(<DocViewerTool />);
      const mdBytes = new TextEncoder().encode(
        '# Alpha Section\n\nLocal needle text.\n\n## Beta Section\n\nMore needle words.',
      );
      const input = document.querySelector('input[type="file"]') as HTMLInputElement;
      fireEvent.change(input, {
        target: { files: [makeRawFile(mdBytes, 'notes.md', 'text/markdown')] },
      });

      await waitFor(() => {
        expect(screen.getByTestId('doc-viewer-content')).toHaveTextContent('Alpha Section');
      });

      // Outline drawer
      fireEvent.click(screen.getByRole('button', { name: 'Outline' }));
      expect(screen.getByRole('navigation', { name: 'Document outline' })).toHaveTextContent('Beta Section');

      // Find bar
      fireEvent.click(screen.getByRole('button', { name: 'Find' }));
      fireEvent.change(screen.getByLabelText('Search inside document'), {
        target: { value: 'needle' },
      });
      await waitFor(() => {
        expect(screen.getByText('1 / 2')).toBeInTheDocument();
      });

      // Config -> Source toggle -> Info -> Open with Tool ActionBar
      fireEvent.click(screen.getByTestId('doc-viewer-config-toggle'));
      const cfg = screen.getByTestId('doc-viewer-config-panel');
      fireEvent.click(within(cfg).getByRole('button', { name: 'Source' }));
      expect(screen.getByTestId('doc-viewer-content')).toHaveTextContent('# Alpha Section');

      fireEvent.click(screen.getByTestId('doc-viewer-info-toggle'));
      const info = screen.getByTestId('doc-viewer-info-panel');
      expect(info).toHaveTextContent('Markdown (.md)');
      expect(within(info).getByRole('button', { name: /Open Document/i })).toBeInTheDocument();
    });
  });

  describe('Spreadsheet Viewer engine & UI', () => {
    it('supports column letters, DIF, SYLK, HTML tables, sort/filter, stats, and CSV serialization', async () => {
      expect(colIndexToLetters(0)).toBe('A');
      expect(colIndexToLetters(25)).toBe('Z');
      expect(colIndexToLetters(26)).toBe('AA');

      const dif = [
        'TABLE',
        '0,1',
        '"TEST"',
        'DATA',
        '0,0',
        '""',
        '-1,0',
        'BOT',
        '1,0',
        '"Item"',
        '1,0',
        '"Qty"',
        '-1,0',
        'BOT',
        '1,0',
        '"Apples"',
        '0,12',
        'V',
        '-1,0',
        'EOD',
      ].join('\n');
      const difWb = parseDifText(dif);
      expect(difWb.sheets[0].rows[1][0].display).toBe('Apples');
      expect(difWb.sheets[0].rows[1][1].numeric).toBe(12);

      const sylk = [
        'ID;PWXL',
        'C;Y1;X1;K"Name"',
        'C;Y1;X2;K"Total"',
        'C;Y2;X1;K"Widget"',
        'C;Y2;X2;K42;E=20+22',
        'E',
      ].join('\n');
      const sylkWb = parseSylkText(sylk);
      expect(sylkWb.sheets[0].rows[1][1].numeric).toBe(42);
      expect(sylkWb.sheets[0].rows[1][1].formula).toBe('=20+22');

      const htmlWb = await parseSpreadsheetFile(
        textLoaded('<table><caption>Sales</caption><tr><th colspan="2">Q1</th></tr><tr><td>A</td><td>10</td></tr></table>', 'sales.html', 'text/html'),
      );
      expect(htmlWb.sheets[0].name).toBe('Sales');
      expect(htmlWb.sheets[0].mergedRegions).toHaveLength(1);

      const sheet = {
        name: 'S1',
        rowCount: 3,
        colCount: 2,
        rows: [
          [{ display: 'Item', kind: 'text' as const }, { display: 'Price', kind: 'text' as const }],
          [{ display: 'B', kind: 'text' as const }, { display: '20', kind: 'number' as const, numeric: 20 }],
          [{ display: 'A', kind: 'text' as const }, { display: '10', kind: 'number' as const, numeric: 10 }],
        ],
        mergedRegions: [],
        truncated: false,
      };
      const sorted = filterAndSortRows(sheet, {
        useFirstRowAsHeader: true,
        sortCol: 1,
        sortDir: 'asc',
        searchQuery: '',
        filterMode: 'highlight',
      });
      expect(sorted.rows[0].cells[0].display).toBe('A');
      const stats = computeColumnStats(sorted.rows, 1);
      expect(stats.sum).toBe(30);
      expect(stats.avg).toBe(15);
      expect(serializeRowsToCsv(sheet.rows, 2)).toContain('Item,Price');
    });

    it('renders multi-sheet Spreadsheet Viewer with formula bar, tabs, sort, filter, and stats', async () => {
      const mockWb: WorkbookView = {
        format: 'xlsx',
        formatLabel: 'Excel Workbook (.xlsx)',
        totalSheets: 2,
        sheetNames: ['Revenue', 'Notes'],
        truncated: false,
        sheets: [
          {
            name: 'Revenue',
            rowCount: 3,
            colCount: 2,
            mergedRegions: [],
            truncated: false,
            rows: [
              [{ display: 'Item', kind: 'text' }, { display: 'Amount', kind: 'text' }],
              [{ display: 'Alpha', kind: 'text' }, { display: '10', kind: 'number', numeric: 10 }],
              [{ display: 'Beta', kind: 'text' }, { display: '25', kind: 'number', numeric: 25, formula: '=10+15' }],
            ],
          },
          {
            name: 'Notes',
            rowCount: 2,
            colCount: 1,
            mergedRegions: [],
            truncated: false,
            rows: [
              [{ display: 'Note', kind: 'text' }],
              [{ display: 'Q4 closed', kind: 'text' }],
            ],
          },
        ],
      };
      vi.spyOn(engines.doc, 'inspectWorkbook').mockResolvedValue(mockWb);

      setPendingHandoff({
        targetToolId: 'sheet-viewer',
        files: [makeLoaded(new Uint8Array([0x50, 0x4b, 0x03, 0x04]), 'finances.xlsx')],
      });
      wrap(<SheetViewerTool />);

      await waitFor(() => {
        expect(screen.getByTestId('sheet-viewer-grid')).toHaveTextContent('Alpha');
      });

      // Click formula cell -> verify Formula Bar displays =10+15
      fireEvent.click(screen.getByText('25'));
      expect(screen.getByTestId('sheet-viewer-formula-bar')).toHaveTextContent('=10+15');
      expect(screen.getByTestId('sheet-viewer-stats')).toHaveTextContent('Sum 35');

      // Filter mode
      fireEvent.click(screen.getByRole('button', { name: 'Find' }));
      fireEvent.change(screen.getByLabelText('Search or filter sheet'), { target: { value: 'Beta' } });
      fireEvent.click(screen.getByRole('button', { name: 'filter' }));
      expect(screen.getByTestId('sheet-viewer-grid')).not.toHaveTextContent('Alpha');
      expect(screen.getByTestId('sheet-viewer-grid')).toHaveTextContent('Beta');

      // Switch tab to Notes
      fireEvent.click(screen.getByRole('tab', { name: /Notes/i }));
      expect(screen.getByTestId('sheet-viewer-grid')).toHaveTextContent('Q4 closed');
    });
  });

  describe('Presentation Viewer engine & UI', () => {
    it('parses PPTX, ODP, Markdown --- decks, and HTML <section> decks with notes and search', async () => {
      expect(computeSlideFitScale(960, 540, 504, 300, 'page')).toBe(0.5);

      const pptx = await parsePresentationFile(
        makeLoaded(await buildSamplePptxBytes(), 'demo.pptx'),
      );
      expect(pptx.format).toBe('pptx');
      expect(pptx.slides).toHaveLength(1);
      expect(pptx.metadata.title).toBe('Sample PPTX');
      expect(pptx.slides[0].plainText).toContain('Offline PPTX Title');
      expect(pptx.slides[0].note).toContain('Key talking point here');

      const odp = await parsePresentationFile(
        makeLoaded(await buildSampleOdpBytes(), 'talk.odp'),
      );
      expect(odp.format).toBe('odp');
      expect(odp.slides).toHaveLength(2);
      expect(odp.metadata.title).toBe('ODP Talk');
      expect(odp.slides[0].plainText).toContain('Hello ODP Deck');
      expect(odp.slides[0].note).toContain('Remember to pause here');

      const mdDeck = await parsePresentationFile(
        textLoaded(
          '---\ntitle: Deck\n---\n# Slide One\nIntro\n<!-- notes: Greet audience -->\n\n---\n\n# Slide Two\nNeedle keyword\n',
          'deck.md',
        ),
      );
      expect(mdDeck.slides).toHaveLength(2);
      expect(mdDeck.slides[0].note).toBe('Greet audience');
      const hits = searchDeckSlides(mdDeck, 'needle');
      expect(hits).toHaveLength(1);
      expect(hits[0].slideIndex).toBe(2);
      expect(exportDeckPlainText(mdDeck)).toContain('[Speaker Notes]');

      const htmlDeck = await parsePresentationFile(
        textLoaded('<title>HTML Deck</title><section><h1>S1</h1></section><section><h1>S2</h1></section>', 'deck.html'),
      );
      expect(htmlDeck.slides).toHaveLength(2);
    });

    it('renders Presentation Viewer UI with navigation, drawer, overview grid, notes, and search', async () => {
      const mdDeck = '# First Slide\nHello\n<!-- notes: Presenter cue -->\n\n---\n\n# Second Slide\nSummary needle';
      setPendingHandoff({
        targetToolId: 'slides-viewer',
        files: [makeLoaded(new TextEncoder().encode(mdDeck), 'talk.md', 'text/markdown')],
      });
      wrap(<SlidesViewerTool />);

      await waitFor(() => {
        expect(screen.getByTestId('slides-viewer-counter')).toHaveTextContent('/ 2');
      });

      // Speaker notes drawer
      fireEvent.click(screen.getByRole('button', { name: 'Speaker Notes' }));
      expect(screen.getByTestId('slides-viewer-notes')).toHaveTextContent('Presenter cue');

      // Keyboard navigation
      fireEvent.keyDown(window, { key: 'ArrowRight' });
      expect(screen.getByLabelText('Current slide')).toHaveValue(2);

      // Slides thumbnail drawer
      fireEvent.click(screen.getByRole('button', { name: 'Slides' }));
      expect(screen.getByRole('navigation', { name: 'Slide thumbnails' })).toHaveTextContent('First Slide');

      // Overview Grid via Config
      fireEvent.click(screen.getByTestId('slides-viewer-config-toggle'));
      fireEvent.click(screen.getByRole('button', { name: 'Overview' }));
      expect(screen.getByTestId('slides-viewer-grid')).toHaveTextContent('Second Slide');

      // Info drawer
      fireEvent.click(screen.getByTestId('slides-viewer-info-toggle'));
      expect(screen.getByTestId('slides-viewer-info-panel')).toHaveTextContent('Markdown Slide Deck (.md)');
    });
  });

  describe('Smart detection routing for Office, OpenDocument & e-Book formats', () => {
    it('classifies and ranks the 3 dedicated viewer tools accurately', () => {
      const dummy = (name: string) => makeLoaded(new Uint8Array([1, 2, 3, 4]), name);
      expect(classifyFile(dummy('report.docx'))).toBe('docx');
      expect(classifyFile(dummy('notes.odt'))).toBe('richdoc');
      expect(classifyFile(dummy('book.epub'))).toBe('richdoc');
      expect(classifyFile(dummy('memo.rtf'))).toBe('richdoc');
      expect(classifyFile(dummy('budget.xlsx'))).toBe('spreadsheet');
      expect(classifyFile(dummy('legacy.xls'))).toBe('spreadsheet');
      expect(classifyFile(dummy('binary.xlsb'))).toBe('spreadsheet');
      expect(classifyFile(dummy('calc.ods'))).toBe('spreadsheet');
      expect(classifyFile(dummy('slides.pptx'))).toBe('presentation');
      expect(classifyFile(dummy('impress.odp'))).toBe('presentation');

      expect(detectFilesPayload([dummy('report.docx')]).suggestions[0].toolId).toBe('doc-viewer');
      expect(detectFilesPayload([dummy('notes.odt')]).suggestions[0].toolId).toBe('doc-viewer');
      expect(detectFilesPayload([dummy('book.epub')]).suggestions[0].toolId).toBe('doc-viewer');
      expect(detectFilesPayload([dummy('budget.xlsx')]).suggestions[0].toolId).toBe('sheet-viewer');
      expect(detectFilesPayload([dummy('binary.xlsb')]).suggestions[0].toolId).toBe('sheet-viewer');
      expect(detectFilesPayload([dummy('slides.pptx')]).suggestions[0].toolId).toBe('slides-viewer');
      expect(detectFilesPayload([dummy('impress.odp')]).suggestions[0].toolId).toBe('slides-viewer');
    });
  });
});
