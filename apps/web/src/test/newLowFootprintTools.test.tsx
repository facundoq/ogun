import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const ocrMock = vi.hoisted(() => ({
  recognize: vi.fn(async () => ({ data: { text: 'Scanned OCR invoice text' } })),
  terminate: vi.fn(async () => {}),
}));

vi.mock('tesseract.js', () => ({
  createWorker: vi.fn(async () => ({
    recognize: ocrMock.recognize,
    terminate: ocrMock.terminate,
  })),
}));

vi.mock('../engines/imageCodecs', async () => {
  const actual = await vi.importActual<typeof import('../engines/imageCodecs')>(
    '../engines/imageCodecs',
  );
  return {
    ...actual,
    normalizeImageInput: vi.fn(async (bytes: Uint8Array, _name?: string, mimeType?: string) => ({
      bytes,
      mimeType: mimeType || 'image/png',
    })),
  };
});

import { ThemeProvider } from '../components/ui';
import { engines } from '../engines';
import {
  buildGlassCss,
  buildGradientCss,
  buildRadiusCss,
  buildShadowCss,
  buildTailwindSnippet,
} from '../engines/cssGen';
import {
  amortizationScheduleToCsv,
  calculateLoanAmortization,
} from '../engines/loan';
import {
  extractMarkdownHeadings,
  sanitizeMarkdownHtml,
} from '../engines/markdownSanitize';
import { mediaEngine } from '../engines/media';
import type { BinaryInspectReport, CertInfo, PdfMetadataReport } from '../engines/types';
import {
  analyzeUrl,
  decodeHtmlEntities,
  encodeHtmlEntities,
  rebuildUrlWithParams,
} from '../engines/urlInspector';
import * as platform from '../platform';
import { clearPendingHandoff, consumePendingHandoff } from '../platform';
import { TOOL_REGISTRY } from '../registry/tools';
import CalcLoanTool from '../tools/calc-loan';
import { CryptoCertTool, CryptoTotpTool } from '../tools/crypto-advanced';
import DesignCssGenTool from '../tools/design-css-gen';
import { DevHexTool, DevJsonTypesTool } from '../tools/dev-advanced';
import { DocExplorerTool, DocMarkdownTool } from '../tools/doc-advanced';
import { ImgCollageTool, ImgCompareTool, ImgStegoTool } from '../tools/img-advanced';
import { AudioEditTool, VideoEditTool, VideoFramesTool } from '../tools/media-advanced';
import NetUrlTool from '../tools/net-url';
import {
  PdfLayoutTool,
  PdfMetadataTool,
  PdfOrganizeTool,
  PdfTextOcrTool,
  PdfToImagesTool,
} from '../tools/pdf-advanced';
import * as pdfViewerEngine from '../tools/pdf-viewer/pdfViewerEngine';

function wrap(node: React.ReactNode) {
  return render(
    <ThemeProvider>
      <MemoryRouter>{node}</MemoryRouter>
    </ThemeProvider>,
  );
}

function makeFile(name: string, bytes: Uint8Array, type: string): File {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const file = new File([copy.buffer], name, { type });
  Object.defineProperty(file, 'arrayBuffer', {
    value: async () => copy.buffer.slice(0),
  });
  return file;
}

function createMockPdfDoc(pageTexts: string[]) {
  return {
    numPages: pageTexts.length,
    metadata: { title: 'Test PDF', pageCount: pageTexts.length },
    getPageSize: vi.fn(async () => ({ width: 612, height: 792 })),
    renderPageToCanvas: vi.fn(() => ({
      promise: Promise.resolve({ width: 120, height: 160 }),
      cancel: vi.fn(),
    })),
    getPageText: vi.fn(async (p: number) => pageTexts[p - 1] ?? ''),
    getOutline: vi.fn(async () => []),
    destroy: vi.fn(async () => {}),
  };
}

function installCanvasAndMediaStubs(opts?: { imgBRed?: number }) {
  const origGetContext = HTMLCanvasElement.prototype.getContext;
  const origToBlob = HTMLCanvasElement.prototype.toBlob;
  const origImage = globalThis.Image;
  const origCreateObjectURL = URL.createObjectURL;
  const origRevokeObjectURL = URL.revokeObjectURL;

  let drawCount = 0;
  let urlSeq = 0;
  const createdUrls: string[] = [];
  const revokedUrls: string[] = [];

  URL.createObjectURL = vi.fn(() => {
    const u = `blob:mock-url-${++urlSeq}`;
    createdUrls.push(u);
    return u;
  });
  URL.revokeObjectURL = vi.fn((u: string) => {
    revokedUrls.push(u);
  });

  HTMLCanvasElement.prototype.getContext = vi.fn(function (this: HTMLCanvasElement) {
    let getImageDataCalls = 0;
    return {
      fillStyle: '#000000',
      clearRect: vi.fn(),
      fillRect: vi.fn(),
      drawImage: vi.fn(() => {
        drawCount++;
      }),
      getImageData: vi.fn((_x: number, _y: number, w: number, h: number) => {
        const data = new Uint8ClampedArray(w * h * 4);
        const isSecond = getImageDataCalls++ > 0;
        for (let i = 0; i < w * h; i++) {
          data[i * 4] = isSecond ? (opts?.imgBRed ?? 255) : 0;
          data[i * 4 + 1] = 0;
          data[i * 4 + 2] = 0;
          data[i * 4 + 3] = 255;
        }
        return { data, width: w, height: h };
      }),
      createImageData: vi.fn((w: number, h: number) => ({
        data: new Uint8ClampedArray(w * h * 4),
        width: w,
        height: h,
      })),
      putImageData: vi.fn(),
    } as unknown as CanvasRenderingContext2D;
  }) as unknown as typeof HTMLCanvasElement.prototype.getContext;

  HTMLCanvasElement.prototype.toBlob = vi.fn(function (
    this: HTMLCanvasElement,
    cb: BlobCallback,
    type?: string,
  ) {
    const bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, drawCount & 0xff]);
    const blob = new Blob([bytes], { type: type || 'image/png' });
    Object.defineProperty(blob, 'arrayBuffer', {
      value: async () => bytes.buffer.slice(0),
    });
    cb(blob);
  });

  class MockImage {
    naturalWidth = 2;
    naturalHeight = 2;
    width = 2;
    height = 2;
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    set src(_val: string) {
      queueMicrotask(() => this.onload?.());
    }
  }
  globalThis.Image = MockImage as unknown as typeof Image;

  return {
    createdUrls,
    revokedUrls,
    restore() {
      HTMLCanvasElement.prototype.getContext = origGetContext;
      HTMLCanvasElement.prototype.toBlob = origToBlob;
      globalThis.Image = origImage;
      URL.createObjectURL = origCreateObjectURL;
      URL.revokeObjectURL = origRevokeObjectURL;
    },
  };
}

describe('20 Low-Footprint New Tools — Pure Engines & Route Registration', () => {
  it('registers all 98 tools in App.tsx lazy route map', () => {
    const appSrc = readFileSync(resolve(__dirname, '../App.tsx'), 'utf8');
    expect(TOOL_REGISTRY).toHaveLength(98);
    for (const tool of TOOL_REGISTRY) {
      expect(appSrc, `Missing TOOL_COMPONENTS entry for ${tool.id}`).toContain(`'${tool.id}':`);
    }
  });

  it('computes accurate loan amortization and extra-payment savings', () => {
    const res = calculateLoanAmortization({
      principal: 300000,
      annualRatePct: 6,
      years: 30,
      extraMonthlyPayment: 300,
      paymentsPerYear: 12,
    });
    expect(res.periodicPayment).toBeCloseTo(1798.65, 1);
    expect(res.interestSaved).toBeGreaterThan(50000);
    expect(res.periodsSaved).toBeGreaterThan(60);
    expect(res.schedule.at(-1)?.remainingBalance).toBe(0);

    const csv = amortizationScheduleToCsv(res);
    expect(
      csv.startsWith('period,payment,principal,interest,extra,remaining_balance,cumulative_interest'),
    ).toBe(true);
    expect(csv.split('\n').length).toBe(res.schedule.length + 1);
  });

  it('parses URLs, flags Punycode & mixed-script homographs, rebuilds params, and escapes HTML', () => {
    const normal = analyzeUrl('https://ogun.download/pdf?a=1&b=2#top');
    expect(normal.isPunycode).toBe(false);
    expect(normal.hasMixedScripts).toBe(false);
    expect(normal.params).toEqual([
      { key: 'a', value: '1' },
      { key: 'b', value: '2' },
    ]);
    expect(rebuildUrlWithParams(normal.href, [{ key: 'z', value: '9' }])).toBe(
      'https://ogun.download/pdf?z=9#top',
    );

    const puny = analyzeUrl('https://xn--80ak6aa92e.com/');
    expect(puny.isPunycode).toBe(true);
    expect(puny.warnings.some((w) => w.includes('Punycode'))).toBe(true);

    const mixed = analyzeUrl('https://example.com/аdmin');
    expect(mixed.hasMixedScripts).toBe(true);

    const escaped = encodeHtmlEntities('<script>"a" & \'b\'</script>');
    expect(escaped).toBe('&lt;script&gt;&quot;a&quot; &amp; &#39;b&#39;&lt;/script&gt;');
    expect(decodeHtmlEntities(escaped)).toBe('<script>"a" & \'b\'</script>');
  });

  it('generates valid CSS and Tailwind snippets for gradients, shadows, radius, and glass', () => {
    const grad = buildGradientCss({
      kind: 'linear',
      angle: 90,
      stops: [
        { color: '#000000', position: 0 },
        { color: '#ffffff', position: 100 },
      ],
    });
    expect(grad).toBe('linear-gradient(90deg, #000000 0%, #ffffff 100%)');
    expect(
      buildShadowCss({
        offsetX: 0,
        offsetY: 4,
        blur: 12,
        spread: 0,
        color: '#000000',
        opacity: 0.2,
        inset: false,
      }),
    ).toBe('0px 4px 12px 0px rgba(0, 0, 0, 0.20)');
    expect(buildRadiusCss({ topLeft: 12, topRight: 12, bottomRight: 12, bottomLeft: 12 })).toBe(
      '12px',
    );
    expect(buildRadiusCss({ topLeft: 12, topRight: 4, bottomRight: 12, bottomLeft: 4 })).toBe(
      '12px 4px 12px 4px',
    );
    expect(
      buildGlassCss({
        tintHex: '#ffffff',
        tintOpacity: 0.2,
        blurPx: 12,
        borderOpacity: 0.3,
        radiusPx: 16,
      }),
    ).toContain('backdrop-filter: blur(12px);');
    expect(buildTailwindSnippet('radius', '16px')).toBe('rounded-[16px]');
  });

  it('strips XSS payloads from Markdown HTML preview and ignores fenced headings', () => {
    const dirty =
      '<h1>Title</h1><script>alert(1)</script><img src=x onerror="alert(2)"><a href="javascript:alert(3)">click</a>';
    const clean = sanitizeMarkdownHtml(dirty);
    expect(clean).toContain('<h1>Title</h1>');
    expect(clean).not.toContain('<script');
    expect(clean).not.toContain('onerror');
    expect(clean).not.toContain('javascript:');

    const headings = extractMarkdownHeadings('# One\n```\n# Not a heading\n```\n## Two');
    expect(headings).toEqual([
      { level: 1, text: 'One' },
      { level: 2, text: 'Two' },
    ]);
  });
});

describe('20 Low-Footprint New Tools — Interactive UI Tests', () => {
  let activeStubs: ReturnType<typeof installCanvasAndMediaStubs> | null = null;

  beforeEach(() => {
    ocrMock.recognize.mockClear();
    ocrMock.terminate.mockClear();
    activeStubs = null;
  });

  afterEach(() => {
    cleanup();
    activeStubs?.restore();
    activeStubs = null;
    clearPendingHandoff();
    vi.restoreAllMocks();
  });

  it('1. CalcLoanTool updates stats on frequency/principal change and exports CSV', async () => {
    const saveSpy = vi.spyOn(platform, 'saveFile').mockResolvedValue();
    wrap(<CalcLoanTool />);

    const principalInput = screen.getByLabelText(/Loan Amount/i) as HTMLInputElement;
    fireEvent.change(principalInput, { target: { value: '400000' } });
    fireEvent.click(screen.getByRole('radio', { name: 'Biweekly' }));

    expect(screen.getByText('Base Payment:')).toBeInTheDocument();
    expect(screen.getByText('Interest Saved:')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Export Amortization CSV/i }));
    await waitFor(() => {
      expect(saveSpy).toHaveBeenCalledTimes(1);
    });
    const [csvBytes, csvName, csvMime] = saveSpy.mock.calls[0];
    expect(ArrayBuffer.isView(csvBytes)).toBe(true);
    expect(new TextDecoder().decode(csvBytes)).toMatch(/^period,payment,principal,/);
    expect(csvName).toBe('loan-amortization.csv');
    expect(csvMime).toBe('text/csv');
  });

  it('2. DesignCssGenTool switches modes, manages stops, and resets presets', () => {
    wrap(<DesignCssGenTool />);

    // Gradient: add then remove stop
    fireEvent.click(screen.getByRole('button', { name: /Stop$/i }));
    expect(screen.getByRole('button', { name: 'Remove stop 3' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Remove stop 3' }));
    expect(screen.queryByRole('button', { name: 'Remove stop 3' })).toBeNull();

    // Box Shadow
    fireEvent.click(screen.getByRole('radio', { name: 'Box Shadow' }));
    fireEvent.click(screen.getByLabelText('Inset shadow'));
    expect((screen.getByLabelText('CSS Code') as HTMLTextAreaElement).value).toContain('inset');

    // Border Radius
    fireEvent.click(screen.getByRole('radio', { name: 'Border Radius' }));
    expect((screen.getByLabelText('Tailwind Class Snippet') as HTMLTextAreaElement).value).toContain(
      'rounded-',
    );

    // Glassmorphism + Reset Preset resets gradient/shadow/glass fields
    fireEvent.click(screen.getByRole('radio', { name: 'Glassmorphism' }));
    expect(screen.getByText('Frosted Glass Preview')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reset Preset' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Box Shadow' }));
    expect((screen.getByLabelText('CSS Code') as HTMLTextAreaElement).value).not.toContain('inset');
  });

  it('3. NetUrlTool handles URL/Punycode, HTML entities, User-Agent (ok + error), and HTTP status', async () => {
    const uaSpy = vi
      .spyOn(engines.util, 'parseUserAgent')
      .mockResolvedValueOnce({
        raw: 'TestUA',
        browser: 'Firefox 130',
        os: 'Linux',
        deviceType: 'Desktop',
      })
      .mockRejectedValueOnce(new Error('UA engine failed'));

    wrap(<NetUrlTool />);

    // Punycode warning + query params
    const urlInput = screen.getByLabelText('URL to Inspect');
    fireEvent.change(urlInput, { target: { value: 'https://xn--80ak6aa92e.com/?a=1' } });
    expect(screen.getByText(/Contains Punycode \(xn--\)/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Add Parameter/i }));
    expect(screen.getByLabelText('Query key 2')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Remove param 2' }));
    expect(screen.queryByLabelText('Query key 2')).toBeNull();

    // HTML Entities
    fireEvent.click(screen.getByRole('radio', { name: 'HTML Entities' }));
    expect((screen.getByLabelText('Escaped HTML Entities') as HTMLTextAreaElement).value).toContain(
      '&lt;div',
    );
    fireEvent.click(screen.getByRole('radio', { name: 'Unescape Entities' }));
    expect(screen.getByLabelText('Decoded Text')).toBeInTheDocument();

    // User-Agent success and error handling
    fireEvent.click(screen.getByRole('radio', { name: 'User-Agent' }));
    await waitFor(() => {
      expect(screen.getByText('Firefox 130')).toBeInTheDocument();
    });
    expect(uaSpy).toHaveBeenCalledTimes(1);

    fireEvent.change(screen.getByLabelText('User-Agent String'), { target: { value: 'BadUA' } });
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('UA engine failed');
    });

    // HTTP Status search
    fireEvent.click(screen.getByRole('radio', { name: 'HTTP Status' }));
    fireEvent.change(screen.getByLabelText('Search Status Codes'), { target: { value: '404' } });
    expect(screen.getByText('Not Found')).toBeInTheDocument();
  });

  it('4. CryptoTotpTool generates live codes, parses otpauth:// URIs, and hands off QR URI', async () => {
    const genSpy = vi.spyOn(engines.crypto, 'generateTotp').mockResolvedValue({
      code: '482193',
      period: 30,
      remainingSeconds: 18,
      counter: 123456,
      uri: 'otpauth://totp/Acme:alice%40example.com?secret=JBSWY3DPEHPK3PXP&algorithm=SHA256&digits=8',
    });
    const parseSpy = vi.spyOn(engines.crypto, 'parseOtpauthUri').mockResolvedValue({
      kind: 'totp',
      issuer: 'Acme',
      account: 'alice@example.com',
      secret: 'JBSWY3DPEHPK3PXP',
      algorithm: 'sha256',
      digits: 8,
      period: 30,
      counter: null,
    });

    wrap(<CryptoTotpTool />);

    await waitFor(() => {
      expect(screen.getByText('482193')).toBeInTheDocument();
    });
    expect(genSpy).toHaveBeenCalled();

    const secretInput = screen.getByLabelText(/Base32 Secret/i);
    fireEvent.change(secretInput, {
      target: {
        value: 'otpauth://totp/Acme:alice@example.com?secret=JBSWY3DPEHPK3PXP&algorithm=SHA256&digits=8',
      },
    });
    await waitFor(() => {
      expect(parseSpy).toHaveBeenCalled();
      expect((screen.getByLabelText('Issuer') as HTMLInputElement).value).toBe('Acme');
      expect((screen.getByLabelText('Account') as HTMLInputElement).value).toBe('alice@example.com');
    });
    expect(screen.getByRole('radio', { name: 'SHA-256' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radio', { name: '8 Digits' })).toHaveAttribute('aria-checked', 'true');

    fireEvent.click(await screen.findByRole('button', { name: 'Open URI as QR' }));
    const handoff = consumePendingHandoff('barcode-generate');
    expect(handoff?.text).toContain('otpauth://totp/Acme');
  });

  it('5. CryptoCertTool inspects PEM text, shows errors, and resets cleanly', async () => {
    const sampleCert: CertInfo = {
      index: 0,
      version: 3,
      serialHex: '0A:1B',
      subject: 'CN=ogun.download',
      issuer: 'CN=Ogun Test CA',
      notBefore: '2026-01-01T00:00:00Z',
      notAfter: '2027-01-01T00:00:00Z',
      notBeforeUnix: 1767225600,
      notAfterUnix: 1798761600,
      isExpired: false,
      isSelfSigned: false,
      isCa: true,
      sanDns: ['ogun.download', 'www.ogun.download'],
      sanIps: [],
      sanEmails: [],
      signatureAlgorithm: 'sha256WithRSAEncryption',
      publicKeyAlgorithm: 'rsaEncryption',
      sha256Fingerprint: 'AA:BB:CC',
      sha1Fingerprint: '11:22:33',
      encoding: 'PEM',
    };
    const inspectSpy = vi
      .spyOn(engines.crypto, 'inspectCertificates')
      .mockResolvedValueOnce([sampleCert])
      .mockRejectedValueOnce(new Error('Invalid DER/PEM certificate'));

    const { container } = wrap(<CryptoCertTool />);

    fireEvent.change(screen.getByLabelText(/Or paste PEM/i), {
      target: { value: '-----BEGIN CERTIFICATE-----\nAAAA\n-----END CERTIFICATE-----' },
    });
    await waitFor(() => {
      expect(screen.getByText('CN=ogun.download')).toBeInTheDocument();
      expect(screen.getByText('ogun.download, www.ogun.download')).toBeInTheDocument();
      expect(screen.getByText('CA')).toBeInTheDocument();
      expect(screen.getByText('AA:BB:CC')).toBeInTheDocument();
    });
    expect(inspectSpy).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Inspect Another' }));
    expect(screen.queryByText('CN=ogun.download')).toBeNull();

    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(fileInput, {
      target: { files: [makeFile('broken.pem', new Uint8Array([1, 2, 3]), 'application/x-x509-ca-cert')] },
    });
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Invalid DER/PEM certificate');
    });
  });

  it('6. DevHexTool displays magic bytes, entropy, filtered strings, and hex pagination', async () => {
    const report: BinaryInspectReport = {
      byteLength: 700,
      entropyBits: 4.25,
      entropyLabel: 'Moderate (Mixed Data)',
      detectedFormat: {
        format: 'PNG',
        mime: 'image/png',
        extension: 'png',
        description: 'Portable Network Graphics',
      },
      printableRatio: 0.42,
      nullByteCount: 12,
      strings: ['IHDR_MARKER', 'OGUN_PAYLOAD'],
    };
    vi.spyOn(engines.util, 'inspectBinary').mockResolvedValue(report);

    const { container } = wrap(<DevHexTool />);
    const bin = new Uint8Array(700);
    bin[0] = 0x89;
    bin[1] = 0x50;
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(fileInput, {
      target: { files: [makeFile('sample.bin', bin, 'application/octet-stream')] },
    });

    await waitFor(() => {
      expect(screen.getByText('PNG (.png)')).toBeInTheDocument();
      expect(screen.getByText('4.25 / 8.00')).toBeInTheDocument();
      expect(screen.getByText(/Page 1 \/ 2/)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Next hex page' }));
    expect(screen.getByText(/Page 2 \/ 2/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Previous hex page' }));
    expect(screen.getByText(/Page 1 \/ 2/)).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText('Filter extracted strings...'), {
      target: { value: 'OGUN' },
    });
    expect(screen.getByText('OGUN_PAYLOAD')).toBeInTheDocument();
    expect(screen.queryByText('IHDR_MARKER')).toBeNull();
  });

  it('7. DevJsonTypesTool converts JSON to Rust types and displays errors', async () => {
    const spy = vi
      .spyOn(engines.doc, 'jsonToTypes')
      .mockResolvedValueOnce('export interface User { id: number; }')
      .mockResolvedValueOnce('pub struct Account { pub id: i64 }')
      .mockRejectedValueOnce(new Error('Syntax error in JSON'));

    wrap(<DevJsonTypesTool />);
    await waitFor(() => {
      expect(
        (screen.getByLabelText('Generated typescript') as HTMLTextAreaElement).value,
      ).toContain('export interface User');
    });

    fireEvent.click(screen.getByRole('radio', { name: 'Rust' }));
    fireEvent.change(screen.getByLabelText('Root Type Name'), { target: { value: 'Account' } });
    await waitFor(() => {
      expect(spy).toHaveBeenLastCalledWith(expect.any(String), 'rust', 'Account');
      expect((screen.getByLabelText('Generated rust') as HTMLTextAreaElement).value).toContain(
        'pub struct Account',
      );
    });

    fireEvent.change(screen.getByLabelText('JSON Input'), { target: { value: '{broken' } });
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Syntax error in JSON');
    });
  });

  it('8. DocMarkdownTool sanitizes XSS preview HTML, inserts snippets, and exports PDF', async () => {
    const convertSpy = vi
      .spyOn(engines.doc, 'convertDocument')
      .mockImplementation(async (_bytes, _from, to) => {
        if (to === 'pdf') {
          return {
            bytes: new Uint8Array([0x25, 0x50, 0x44, 0x46]),
            mimeType: 'application/pdf',
            suggestedExt: 'pdf',
            stats: {},
          };
        }
        return {
          bytes: new TextEncoder().encode(
            '<h1>Safe</h1><script>alert(1)</script><img src=x onerror="alert(2)">',
          ),
          mimeType: 'text/html',
          suggestedExt: 'html',
          stats: {},
        };
      });
    const saveSpy = vi.spyOn(platform, 'saveFile').mockResolvedValue();

    wrap(<DocMarkdownTool />);
    await waitFor(() => {
      const preview = screen.getByLabelText('Sanitized Markdown preview');
      expect(preview.innerHTML).toContain('<h1>Safe</h1>');
      expect(preview.innerHTML).not.toContain('<script');
      expect(preview.innerHTML).not.toContain('onerror');
    });

    fireEvent.click(screen.getByRole('button', { name: 'H2' }));
    fireEvent.click(screen.getByRole('button', { name: 'Export PDF' }));
    await waitFor(() => {
      expect(convertSpy.mock.calls.some((c) => c[1] === 'markdown' && c[2] === 'pdf')).toBe(true);
      expect(saveSpy).toHaveBeenCalledTimes(1);
    });
    const [pdfBytes, pdfName, pdfMime] = saveSpy.mock.calls[0];
    expect(ArrayBuffer.isView(pdfBytes)).toBe(true);
    expect(pdfName).toBe('document.pdf');
    expect(pdfMime).toBe('application/pdf');
  });

  it('9. DocExplorerTool filters/sorts table, renders tree, runs JSONPath, flattens CSV, and converts CSV upload', async () => {
    vi.spyOn(engines.doc, 'queryJsonpath').mockResolvedValue({
      matchesJson: '["Ada"]',
      matchCount: 1,
    });
    vi.spyOn(engines.doc, 'flattenJsonToCsv').mockResolvedValue('id,name\n1,Ada');
    vi.spyOn(engines.doc, 'convertStructuredData').mockResolvedValue({
      bytes: new TextEncoder().encode('[{"id":9,"name":"Zoe"}]'),
      mimeType: 'application/json',
      suggestedExt: 'json',
      stats: {},
    });

    const { container } = wrap(<DocExplorerTool />);
    expect(screen.getByText('Ada')).toBeInTheDocument();
    expect(screen.getByText('Grace')).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText('Filter rows...'), { target: { value: 'Grace' } });
    expect(screen.getByText('Grace')).toBeInTheDocument();
    expect(screen.queryByText('Ada')).toBeNull();
    fireEvent.change(screen.getByPlaceholderText('Filter rows...'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /name/i }));

    fireEvent.click(screen.getByRole('radio', { name: 'JSON Tree' }));
    expect(screen.getByText('root')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('radio', { name: 'JSONPath' }));
    await waitFor(() => {
      expect(screen.getByText('1')).toBeInTheDocument();
      expect((screen.getByLabelText('JSONPath Results') as HTMLTextAreaElement).value).toBe(
        '["Ada"]',
      );
    });

    fireEvent.click(screen.getByRole('radio', { name: 'Flatten CSV' }));
    await waitFor(() => {
      expect(
        (screen.getByLabelText('Flattened Dot-Notation CSV') as HTMLTextAreaElement).value,
      ).toBe('id,name\n1,Ada');
    });

    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(fileInput, {
      target: { files: [makeFile('people.csv', new TextEncoder().encode('id,name\n9,Zoe'), 'text/csv')] },
    });
    await waitFor(() => {
      expect((screen.getByLabelText('Active JSON Representation') as HTMLTextAreaElement).value).toContain(
        'Zoe',
      );
    });

    fireEvent.change(screen.getByLabelText('Active JSON Representation'), {
      target: { value: '{not json' },
    });
    expect(screen.getByRole('alert')).toHaveTextContent(/Invalid JSON/i);
  });

  it('10. ImgCompareTool compares slider/overlay/pixelmatch diff and clears stale stats on remove', async () => {
    activeStubs = installCanvasAndMediaStubs({ imgBRed: 255 });
    const { container } = wrap(<ImgCompareTool />);
    const inputs = container.querySelectorAll('input[type="file"]');
    fireEvent.change(inputs[0], {
      target: { files: [makeFile('a.png', new Uint8Array([1, 2, 3]), 'image/png')] },
    });
    fireEvent.change(inputs[1], {
      target: { files: [makeFile('b.png', new Uint8Array([4, 5, 6]), 'image/png')] },
    });

    await waitFor(() => {
      expect(screen.getByAltText('Image A')).toBeInTheDocument();
      expect(screen.getByAltText('Image B')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('radio', { name: 'Opacity Overlay' }));
    expect(screen.getByAltText('Image B overlay')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('radio', { name: 'Pixel Diff' }));
    await waitFor(() => {
      expect(screen.getByText('Changed Pixels:')).toBeInTheDocument();
      expect(screen.getByAltText('Pixel diff heatmap')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument();
    });

    // Clearing Image A removes stale diff stats and heatmap
    fireEvent.click(screen.getAllByRole('button', { name: 'Remove file' })[0]);
    await waitFor(() => {
      expect(screen.queryByText('Changed Pixels:')).toBeNull();
      expect(screen.queryByAltText('Pixel diff heatmap')).toBeNull();
    });
    expect(activeStubs.revokedUrls.length).toBeGreaterThan(0);
  });

  it('11. ImgCollageTool builds a vertical stitch collage and clears preview on Clear all', async () => {
    activeStubs = installCanvasAndMediaStubs();
    const { container } = wrap(<ImgCollageTool />);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, {
      target: {
        files: [
          makeFile('1.png', new Uint8Array([1, 2]), 'image/png'),
          makeFile('2.png', new Uint8Array([3, 4]), 'image/png'),
        ],
      },
    });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Build Collage' })).not.toBeDisabled();
    });

    fireEvent.click(screen.getByRole('radio', { name: 'Vertical Stitch' }));
    fireEvent.click(screen.getByRole('button', { name: 'Build Collage' }));
    await waitFor(() => {
      expect(screen.getByAltText('Generated collage')).toBeInTheDocument();
      expect(screen.getByText('Dimensions:')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Clear all' }));
    expect(screen.queryByAltText('Generated collage')).toBeNull();
    expect(activeStubs.revokedUrls.length).toBeGreaterThan(0);
  });

  it('12. ImgStegoTool embeds with encryption, reveals with passphrase, and clears state on remove', async () => {
    activeStubs = installCanvasAndMediaStubs();
    vi.spyOn(engines.img, 'stegoCapacity').mockResolvedValue(1024);
    const encSpy = vi.spyOn(engines.crypto, 'encryptBytes').mockResolvedValue({
      bytes: new Uint8Array([9, 8, 7]),
      mimeType: 'application/octet-stream',
      suggestedExt: 'enc',
      stats: {},
    });
    const embedSpy = vi.spyOn(engines.img, 'embedStego').mockResolvedValue({
      bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
      mimeType: 'image/png',
      suggestedExt: 'png',
      stats: { payloadBytes: 3, encrypted: 1 },
    });
    vi.spyOn(engines.img, 'extractStego').mockResolvedValue({
      payload: new Uint8Array([9, 8, 7]),
      encrypted: true,
      capacityBytes: 1024,
    });
    vi.spyOn(engines.crypto, 'decryptBytes').mockResolvedValue({
      bytes: new TextEncoder().encode('top secret note'),
      mimeType: 'application/octet-stream',
      suggestedExt: 'bin',
      stats: {},
    });

    const { container } = wrap(<ImgStegoTool />);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, {
      target: { files: [makeFile('carrier.png', new Uint8Array([1, 2, 3]), 'image/png')] },
    });

    await waitFor(() => {
      expect(screen.getByText(/1,024 bytes/)).toBeInTheDocument();
    });
    fireEvent.change(screen.getByLabelText('Secret Message'), { target: { value: 'hello' } });
    fireEvent.change(screen.getByLabelText(/Optional AES-256-GCM Passphrase/i), {
      target: { value: 'pw123' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Embed into PNG' }));
    await waitFor(() => {
      expect(encSpy).toHaveBeenCalled();
      expect(embedSpy).toHaveBeenCalled();
      expect(screen.getByText('AES-256-GCM')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('radio', { name: 'Reveal Secret' }));
    fireEvent.change(screen.getByLabelText(/Optional AES-256-GCM Passphrase/i), {
      target: { value: '' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Extract Hidden Message' }));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/passphrase/i);
    });

    fireEvent.change(screen.getByLabelText(/Optional AES-256-GCM Passphrase/i), {
      target: { value: 'pw123' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Extract Hidden Message' }));
    await waitFor(() => {
      expect((screen.getByLabelText('Revealed Secret Message') as HTMLTextAreaElement).value).toBe(
        'top secret note',
      );
    });

    fireEvent.click(screen.getByRole('button', { name: 'Remove file' }));
    expect(screen.queryByLabelText('Revealed Secret Message')).toBeNull();
  });

  it('13. PdfToImagesTool renders selected pages and builds downloadable ZIP + per-page saves', async () => {
    activeStubs = installCanvasAndMediaStubs();
    const mockDoc = createMockPdfDoc(['P1', 'P2', 'P3']);
    vi.spyOn(engines.pdf, 'inspect').mockResolvedValue({
      version: '1.7',
      pageCount: 3,
      encrypted: false,
      fileSize: 2,
    });
    vi.spyOn(pdfViewerEngine, 'openPdfDocument').mockResolvedValue(mockDoc);
    const zipSpy = vi.spyOn(engines.archive, 'create').mockResolvedValue({
      bytes: new Uint8Array([0x50, 0x4b, 0x03, 0x04]),
      mimeType: 'application/zip',
      suggestedExt: 'zip',
      stats: {},
    });
    const saveSpy = vi.spyOn(platform, 'saveFile').mockResolvedValue();

    const { container } = wrap(<PdfToImagesTool />);
    fireEvent.change(container.querySelector('input[type="file"]') as HTMLInputElement, {
      target: { files: [makeFile('deck.pdf', new Uint8Array([1, 2]), 'application/pdf')] },
    });
    await waitFor(() => expect(screen.getByText('3 pages detected.')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('radio', { name: '300 DPI' }));
    fireEvent.click(screen.getByRole('radio', { name: 'JPEG' }));
    fireEvent.change(screen.getByLabelText(/Pages \(optional/i), { target: { value: '1-2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Render Pages to Images' }));

    await waitFor(() => {
      expect(screen.getByAltText('Page 1')).toBeInTheDocument();
      expect(screen.getByAltText('Page 2')).toBeInTheDocument();
      expect(zipSpy).toHaveBeenCalledTimes(1);
    });
    expect(screen.queryByAltText('Page 3')).toBeNull();
    expect(mockDoc.destroy).toHaveBeenCalled();

    fireEvent.click(screen.getAllByRole('button', { name: 'Save' })[0]);
    await waitFor(() => {
      expect(saveSpy).toHaveBeenCalledWith(
        expect.any(Uint8Array),
        'deck-page-001.jpg',
        'image/jpeg',
      );
    });
  });

  it('14. PdfOrganizeTool reorders/rotates/duplicates/deletes/adds blank and renders only 1 Open with tool menu', async () => {
    activeStubs = installCanvasAndMediaStubs();
    vi.spyOn(engines.pdf, 'inspect').mockResolvedValue({
      version: '1.7',
      pageCount: 3,
      encrypted: false,
      fileSize: 2,
    });
    vi.spyOn(pdfViewerEngine, 'openPdfDocument').mockResolvedValue(createMockPdfDoc(['1', '2', '3']));
    const orgSpy = vi.spyOn(engines.pdf, 'organize').mockResolvedValue({
      bytes: new Uint8Array([0x25, 0x50, 0x44, 0x46]),
      mimeType: 'application/pdf',
      suggestedExt: 'pdf',
      stats: { outputPages: 4 },
    });

    const { container } = wrap(<PdfOrganizeTool />);
    fireEvent.change(container.querySelector('input[type="file"]') as HTMLInputElement, {
      target: { files: [makeFile('book.pdf', new Uint8Array([1, 2]), 'application/pdf')] },
    });
    await waitFor(() => expect(screen.getByText('#1 · Src P1')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: /Reverse All/i }));
    expect(screen.getByText('#1 · Src P3')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Add Blank A4/i }));
    fireEvent.click(screen.getAllByRole('button', { name: 'Rotate 90 degrees' })[0]);
    fireEvent.click(screen.getAllByRole('button', { name: 'Duplicate page' })[0]);
    fireEvent.click(screen.getAllByRole('button', { name: 'Delete page' })[1]);

    fireEvent.click(screen.getByRole('button', { name: 'Build Organized PDF' }));
    await waitFor(() => {
      expect(orgSpy).toHaveBeenCalledWith(expect.any(Uint8Array), [
        { page: 3, rotateDeg: 90 },
        { page: 2, rotateDeg: 0 },
        { page: 1, rotateDeg: 0 },
        { page: null, rotateDeg: 0 },
      ]);
      expect(screen.getByText('Output Pages:')).toBeInTheDocument();
    });

    expect(screen.getAllByRole('button', { name: /Open with tool/i })).toHaveLength(1);
  });

  it('15. PdfTextOcrTool extracts native text and builds searchable OCR PDF with Tesseract', async () => {
    activeStubs = installCanvasAndMediaStubs();
    const mockDoc = createMockPdfDoc(['Hello page 1', 'World page 2']);
    vi.spyOn(pdfViewerEngine, 'openPdfDocument').mockResolvedValue(mockDoc);
    const embedSpy = vi.spyOn(engines.pdf, 'embedOcr').mockResolvedValue({
      bytes: new Uint8Array([0x25, 0x50, 0x44, 0x46]),
      mimeType: 'application/pdf',
      suggestedExt: 'pdf',
      stats: {},
    });

    const { container } = wrap(<PdfTextOcrTool />);
    fireEvent.change(container.querySelector('input[type="file"]') as HTMLInputElement, {
      target: { files: [makeFile('scan.pdf', new Uint8Array([1, 2]), 'application/pdf')] },
    });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Extract Text' })).not.toBeDisabled();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Extract Text' }));
    await waitFor(() => {
      expect(
        (screen.getByLabelText('Extracted / Recognized Text') as HTMLTextAreaElement).value,
      ).toContain('Hello page 1');
    });

    fireEvent.click(screen.getByRole('radio', { name: 'OCR Searchable PDF' }));
    fireEvent.click(screen.getByRole('radio', { name: 'SPA' }));
    fireEvent.click(screen.getByRole('button', { name: /Run OCR & Build Searchable PDF/i }));
    await waitFor(() => {
      expect(embedSpy).toHaveBeenCalledWith(expect.any(Uint8Array), [
        'Scanned OCR invoice text',
        'Scanned OCR invoice text',
      ]);
      expect(ocrMock.terminate).toHaveBeenCalled();
      expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument();
    });
  });

  it('16. PdfMetadataTool inspects privacy badges, saves edits, and updates badges after strip', async () => {
    const dirtyMeta: PdfMetadataReport = {
      title: 'Secret Draft',
      author: 'Alice',
      subject: null,
      keywords: null,
      creator: 'Writer',
      producer: 'Prod',
      creationDate: null,
      modDate: null,
      hasXmpMetadata: true,
      hasJavascript: true,
      embeddedFileCount: 1,
      annotationCount: 2,
      pageCount: 5,
      encrypted: false,
    };
    const cleanMeta: PdfMetadataReport = {
      ...dirtyMeta,
      title: null,
      author: null,
      creator: null,
      producer: null,
      hasXmpMetadata: false,
    };
    vi.spyOn(engines.pdf, 'inspectMetadata')
      .mockResolvedValueOnce(dirtyMeta)
      .mockResolvedValueOnce({ ...dirtyMeta, title: 'Public Final' })
      .mockResolvedValueOnce(cleanMeta);
    const updateSpy = vi.spyOn(engines.pdf, 'updateMetadata').mockResolvedValue({
      bytes: new Uint8Array([1, 2, 3]),
      mimeType: 'application/pdf',
      suggestedExt: 'pdf',
      stats: {},
    });
    const stripSpy = vi.spyOn(engines.pdf, 'stripMetadata').mockResolvedValue({
      bytes: new Uint8Array([4, 5, 6]),
      mimeType: 'application/pdf',
      suggestedExt: 'pdf',
      stats: {},
    });

    const { container } = wrap(<PdfMetadataTool />);
    fireEvent.change(container.querySelector('input[type="file"]') as HTMLInputElement, {
      target: { files: [makeFile('meta.pdf', new Uint8Array([1, 2]), 'application/pdf')] },
    });
    await waitFor(() => {
      expect(screen.getByText('Present')).toBeInTheDocument();
      expect(screen.getByText('Detected!')).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Public Final' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Updated Metadata' }));
    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith(
        expect.any(Uint8Array),
        expect.objectContaining({ title: 'Public Final', stripXmp: true }),
      );
    });

    fireEvent.click(screen.getByRole('button', { name: /Strip All Metadata/i }));
    await waitFor(() => {
      expect(stripSpy).toHaveBeenCalled();
      expect((screen.getByLabelText('Title') as HTMLInputElement).value).toBe('');
      expect(screen.getByText('None')).toBeInTheDocument();
      expect(screen.queryByText('Present')).toBeNull();
    });
  });

  it('17. PdfLayoutTool runs 4-Up and Crop Margins and renders only 1 Open with tool menu', async () => {
    const nupSpy = vi.spyOn(engines.pdf, 'nup').mockResolvedValue({
      bytes: new Uint8Array([1, 2, 3]),
      mimeType: 'application/pdf',
      suggestedExt: 'pdf',
      stats: { outputSheets: 2 },
    });
    const cropSpy = vi.spyOn(engines.pdf, 'crop').mockResolvedValue({
      bytes: new Uint8Array([4, 5, 6]),
      mimeType: 'application/pdf',
      suggestedExt: 'pdf',
      stats: { pageCount: 4 },
    });

    const { container } = wrap(<PdfLayoutTool />);
    fireEvent.change(container.querySelector('input[type="file"]') as HTMLInputElement, {
      target: { files: [makeFile('slides.pdf', new Uint8Array([1, 2]), 'application/pdf')] },
    });

    fireEvent.click(screen.getByRole('radio', { name: '4-Up (2×2)' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Create 2x2 PDF' })).not.toBeDisabled();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create 2x2 PDF' }));
    await waitFor(() => {
      expect(nupSpy).toHaveBeenCalledWith(expect.any(Uint8Array), 2, 2, true);
      expect(screen.getByText('Output Sheets:')).toBeInTheDocument();
    });
    expect(screen.getAllByRole('button', { name: /Open with tool/i })).toHaveLength(1);

    fireEvent.click(screen.getByRole('radio', { name: 'Crop Margins' }));
    fireEvent.click(screen.getByRole('button', { name: 'Crop PDF Margins' }));
    await waitFor(() => {
      expect(cropSpy).toHaveBeenCalledWith(expect.any(Uint8Array), {
        topPct: 5,
        rightPct: 5,
        bottomPct: 5,
        leftPct: 5,
      });
    });
  });

  it('18. AudioEditTool merges 2 clips as WAV with loudness normalization', async () => {
    const editSpy = vi.spyOn(mediaEngine, 'editAudio').mockResolvedValue({
      bytes: new Uint8Array([0x52, 0x49, 0x46, 0x46]),
      mimeType: 'audio/wav',
      suggestedExt: 'wav',
      stats: { clipCount: 2 },
    });

    const { container } = wrap(<AudioEditTool />);
    fireEvent.change(container.querySelector('input[type="file"]') as HTMLInputElement, {
      target: {
        files: [
          makeFile('clip1.mp3', new Uint8Array([1, 2]), 'audio/mpeg'),
          makeFile('clip2.mp3', new Uint8Array([3, 4]), 'audio/mpeg'),
        ],
      },
    });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Merge & Export \(2 Clips\)/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('radio', { name: 'WAV' }));
    fireEvent.click(screen.getByLabelText(/Normalize loudness/i));
    fireEvent.click(screen.getByRole('button', { name: /Merge & Export \(2 Clips\)/i }));

    await waitFor(() => {
      expect(editSpy).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({ name: 'clip1.mp3' }),
          expect.objectContaining({ name: 'clip2.mp3' }),
        ]),
        expect.objectContaining({ outputFormat: 'wav', normalizeLoudness: true }),
        expect.any(Object),
      );
      expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument();
    });
  });

  it('19. VideoFramesTool extracts burst ZIP + contact sheet and clears stale sheet on remove', async () => {
    activeStubs = installCanvasAndMediaStubs();
    const extractSpy = vi.spyOn(mediaEngine, 'extractVideoFrames').mockResolvedValue([
      { filename: 'frame-0001.png', bytes: new Uint8Array([1, 2]), mimeType: 'image/png' },
      { filename: 'frame-0002.png', bytes: new Uint8Array([3, 4]), mimeType: 'image/png' },
    ]);
    vi.spyOn(engines.archive, 'create').mockResolvedValue({
      bytes: new Uint8Array([0x50, 0x4b, 0x03, 0x04]),
      mimeType: 'application/zip',
      suggestedExt: 'zip',
      stats: {},
    });
    const saveSpy = vi.spyOn(platform, 'saveFile').mockResolvedValue();

    const { container } = wrap(<VideoFramesTool />);
    fireEvent.change(container.querySelector('input[type="file"]') as HTMLInputElement, {
      target: { files: [makeFile('demo.mp4', new Uint8Array([1, 2, 3]), 'video/mp4')] },
    });
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /Extract Burst ZIP \+ Contact Sheet/i }),
      ).not.toBeDisabled();
    });

    fireEvent.click(screen.getByRole('button', { name: /Extract Burst ZIP \+ Contact Sheet/i }));
    await waitFor(() => {
      expect(extractSpy).toHaveBeenCalled();
      expect(screen.getByAltText('Video contact sheet')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Download Contact Sheet PNG' })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Download Contact Sheet PNG' }));
    await waitFor(() => {
      expect(saveSpy).toHaveBeenCalledWith(
        expect.any(Uint8Array),
        'contact-sheet.png',
        'image/png',
      );
    });

    fireEvent.click(screen.getByRole('button', { name: 'Remove file' }));
    expect(screen.queryByAltText('Video contact sheet')).toBeNull();
  });

  it('20. VideoEditTool applies rotate, reverse, mute, and WebM options', async () => {
    const editSpy = vi.spyOn(mediaEngine, 'editVideo').mockResolvedValue({
      bytes: new Uint8Array([0x1a, 0x45, 0xdf, 0xa3]),
      mimeType: 'video/webm',
      suggestedExt: 'webm',
      stats: { clipCount: 1 },
    });

    const { container } = wrap(<VideoEditTool />);
    fireEvent.change(container.querySelector('input[type="file"]') as HTMLInputElement, {
      target: { files: [makeFile('raw.mp4', new Uint8Array([1, 2, 3]), 'video/mp4')] },
    });
    await waitFor(() => {
      expect(screen.getByText('raw.mp4')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('radio', { name: 'WebM' }));
    fireEvent.click(screen.getByRole('radio', { name: '90° CW' }));
    fireEvent.click(screen.getByLabelText(/Reverse video & audio/i));
    fireEvent.click(screen.getByLabelText(/Mute \/ remove audio/i));
    fireEvent.click(screen.getByRole('button', { name: 'Apply Video Edit' }));

    await waitFor(() => {
      expect(editSpy).toHaveBeenCalledWith(
        [expect.objectContaining({ name: 'raw.mp4' })],
        expect.objectContaining({
          outputFormat: 'webm',
          rotate: '90cw',
          reverse: true,
          removeAudio: true,
        }),
        expect.any(Object),
      );
      expect(within(document.body).getByRole('button', { name: 'Save' })).toBeInTheDocument();
    });
  });
});
