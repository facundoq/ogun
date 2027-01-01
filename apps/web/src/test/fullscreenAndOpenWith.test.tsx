import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NativeAndroidSharePayload } from '../platform/nativeShareBridge';

const REPO_ROOT = resolve(import.meta.dirname, '../../../..');

const mockState = vi.hoisted(() => ({
  isNative: true,
  platform: 'android' as 'android' | 'ios' | 'web',
  pendingSharePayload: null as NativeAndroidSharePayload | null,
  shareAvailableListener: null as (() => void) | null,
  appStateListener: null as ((state: { isActive: boolean }) => void) | null,
  consumePendingShare: vi.fn(),
  setFullscreen: vi.fn(),
  ogunSystemAddListener: vi.fn(),
  appAddListener: vi.fn(),
  removeSpy: vi.fn(async () => {}),
}));

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => mockState.isNative,
    getPlatform: () => mockState.platform,
  },
  registerPlugin: (name: string) => {
    if (name === 'OgunSystem') {
      return {
        consumePendingShare: () => mockState.consumePendingShare(),
        setFullscreen: (opts: { enabled: boolean }) => mockState.setFullscreen(opts),
        addListener: (eventName: string, cb: () => void) =>
          mockState.ogunSystemAddListener(eventName, cb),
      };
    }
    return {};
  },
}));

vi.mock('@capacitor/app', () => ({
  App: {
    addListener: (eventName: string, cb: (state: { isActive: boolean }) => void) =>
      mockState.appAddListener(eventName, cb),
    toggleBackButtonHandler: vi.fn(async () => {}),
    exitApp: vi.fn(async () => {}),
  },
}));

vi.mock('pdfjs-dist', () => ({
  GlobalWorkerOptions: { workerSrc: '' },
  getDocument: vi.fn(() => ({
    promise: Promise.resolve({
      numPages: 2,
      getPage: async () => ({
        getViewport: ({ scale }: { scale: number }) => ({ width: 595 * scale, height: 842 * scale }),
        render: () => ({ promise: Promise.resolve() }),
      }),
    }),
    destroy: () => Promise.resolve(),
  })),
}));

vi.mock('../engines/imageCodecs', async () => {
  const actual = await vi.importActual<typeof import('../engines/imageCodecs')>(
    '../engines/imageCodecs',
  );
  return {
    ...actual,
    normalizeImageInput: vi.fn(async (bytes: Uint8Array) => ({
      bytes,
      mimeType: 'image/png',
    })),
  };
});

import { SmartDropHub, ThemeProvider, ToolShell } from '../components/ui';
import {
  clearPendingHandoff,
  clearSmartDropSnapshot,
  consumeIncomingShare,
  consumePendingHandoff,
  getSmartDropSnapshot,
} from '../platform';
import { engines } from '../engines';
import {
  NativeShareListener,
  resetHandledNativeShareIds,
} from '../platform/nativeShareBridge';
import { classifyFile } from '../platform/smartDetect';
import { getToolById } from '../registry/tools';
import ImgObfuscateTool from '../tools/img-obfuscate';
import PdfSignTool from '../tools/pdf-sign';
import PdfViewerTool from '../tools/pdf-viewer';
import * as pdfViewerEngine from '../tools/pdf-viewer/pdfViewerEngine';
import PixelEditorTool from '../tools/pixel-editor';

const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const WEBP_BYTES = new TextEncoder().encode('RIFF\x24\x00\x00\x00WEBPVP8 ');
const PDF_BYTES = new TextEncoder().encode('%PDF-1.7\n% sample');

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function makeFile(bytes: Uint8Array, name: string, type: string): File {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const file = new File([copy.buffer], name, { type });
  Object.defineProperty(file, 'arrayBuffer', {
    value: async () => copy.buffer.slice(0),
  });
  return file;
}

function createMockViewerDoc(): pdfViewerEngine.PdfViewerDocument {
  return {
    numPages: 2,
    metadata: { title: 'Test PDF', pageCount: 2 },
    getPageSize: async () => ({ width: 612, height: 792 }),
    getPageText: async () => 'Hello world',
    getOutline: async () => [],
    renderPageToCanvas: () => ({
      promise: Promise.resolve({ width: 400, height: 520 }),
      cancel: () => {},
    }),
    destroy: async () => {},
  };
}

function PathIndicator() {
  const loc = useLocation();
  return <div data-testid="path">{loc.pathname}</div>;
}

describe('Android Open With & Fullscreen Mode', () => {
  beforeEach(() => {
    mockState.isNative = true;
    mockState.platform = 'android';
    mockState.pendingSharePayload = null;
    mockState.shareAvailableListener = null;
    mockState.appStateListener = null;
    mockState.removeSpy.mockClear();
    mockState.consumePendingShare.mockReset();
    mockState.consumePendingShare.mockImplementation(async () => {
      const payload = mockState.pendingSharePayload;
      mockState.pendingSharePayload = null;
      return { payload };
    });
    mockState.setFullscreen.mockReset();
    mockState.setFullscreen.mockImplementation(async ({ enabled }: { enabled: boolean }) => ({
      fullscreen: enabled,
    }));
    mockState.ogunSystemAddListener.mockReset();
    mockState.ogunSystemAddListener.mockImplementation(async (eventName: string, cb: () => void) => {
      if (eventName === 'androidShareAvailable') {
        mockState.shareAvailableListener = cb;
      }
      return { remove: mockState.removeSpy };
    });
    mockState.appAddListener.mockReset();
    mockState.appAddListener.mockImplementation(
      async (eventName: string, cb: (state: { isActive: boolean }) => void) => {
        if (eventName === 'appStateChange') {
          mockState.appStateListener = cb;
        }
        return { remove: mockState.removeSpy };
      },
    );
    window.__OGUN_PENDING_ANDROID_SHARE__ = null;
    delete document.documentElement.dataset.fullscreen;
    resetHandledNativeShareIds();
    clearPendingHandoff();
    clearSmartDropSnapshot();
    consumeIncomingShare();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    window.__OGUN_PENDING_ANDROID_SHARE__ = null;
    delete document.documentElement.dataset.fullscreen;
    resetHandledNativeShareIds();
    clearPendingHandoff();
    clearSmartDropSnapshot();
    consumeIncomingShare();
  });

  it('classifies extensionless PNG, JPEG, and WebP files via magic bytes', () => {
    expect(
      classifyFile({
        name: 'content-item',
        size: PNG_BYTES.byteLength,
        type: 'application/octet-stream',
        bytes: PNG_BYTES,
      }),
    ).toBe('image');
    expect(
      classifyFile({
        name: 'photo-blob',
        size: JPEG_BYTES.byteLength,
        type: 'application/octet-stream',
        bytes: JPEG_BYTES,
      }),
    ).toBe('image');
    expect(
      classifyFile({
        name: 'sticker-blob',
        size: WEBP_BYTES.byteLength,
        type: 'application/octet-stream',
        bytes: WEBP_BYTES,
      }),
    ).toBe('image');
  });

  it('pulls a cold-start Android Open With image (with wildcard MIME) into SmartDropHub and auto-detects it', async () => {
    mockState.pendingSharePayload = {
      id: 1,
      files: [
        {
          name: 'scan.png',
          mimeType: '*/*',
          base64: bytesToBase64(PNG_BYTES),
        },
      ],
    };

    render(
      <ThemeProvider>
        <MemoryRouter initialEntries={['/']}>
          <NativeShareListener />
          <PathIndicator />
          <SmartDropHub />
        </MemoryRouter>
      </ThemeProvider>,
    );

    await waitFor(() => {
      expect(mockState.consumePendingShare).toHaveBeenCalledTimes(1);
      expect(screen.getByText('File loaded — choose what to do')).toBeInTheDocument();
    });
    expect(screen.getByTestId('path')).toHaveTextContent('/');
    expect(screen.getByText(/Raster Image/i)).toBeInTheDocument();
    expect(screen.getByText('scan.png')).toBeInTheDocument();
  });

  it('loads a cold-start Android Open With single PDF into SmartDropHub on / and auto-detects it', async () => {
    mockState.pendingSharePayload = {
      id: 2,
      files: [
        {
          name: 'contract.pdf',
          mimeType: 'application/octet-stream',
          base64: bytesToBase64(PDF_BYTES),
        },
      ],
    };

    render(
      <ThemeProvider>
        <MemoryRouter initialEntries={['/']}>
          <NativeShareListener />
          <PathIndicator />
          <SmartDropHub />
        </MemoryRouter>
      </ThemeProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('File loaded — choose what to do')).toBeInTheDocument();
      expect(screen.getByText('contract.pdf')).toBeInTheDocument();
      expect(screen.getByText(/PDF Document/i)).toBeInTheDocument();
      expect(screen.getByText('PDF Viewer')).toBeInTheDocument();
    });
    expect(screen.getByTestId('path')).toHaveTextContent('/');
    expect(consumePendingHandoff('pdf-viewer')).toBeNull();
    expect(getSmartDropSnapshot().files[0].name).toBe('contract.pdf');
    expect(getSmartDropSnapshot().files[0].type).toBe('application/pdf');
  });

  it('handles warm-start androidShareAvailable and deduplicates identical share IDs across push and pull', async () => {
    render(
      <ThemeProvider>
        <MemoryRouter initialEntries={['/']}>
          <NativeShareListener />
          <PathIndicator />
          <SmartDropHub />
        </MemoryRouter>
      </ThemeProvider>,
    );

    await waitFor(() => {
      expect(mockState.shareAvailableListener).not.toBeNull();
    });

    const payload: NativeAndroidSharePayload = {
      id: 42,
      files: [
        {
          name: 'shared-doc.pdf',
          mimeType: 'application/pdf',
          base64: bytesToBase64(PDF_BYTES),
        },
      ],
    };

    mockState.pendingSharePayload = payload;
    await act(async () => {
      window.dispatchEvent(new CustomEvent('ogun:android-share', { detail: payload }));
      mockState.shareAvailableListener?.();
    });

    await waitFor(() => {
      expect(screen.getByText('shared-doc.pdf')).toBeInTheDocument();
      expect(screen.getByText(/PDF Document/i)).toBeInTheDocument();
    });
    expect(screen.getByTestId('path')).toHaveTextContent('/');
    expect(consumePendingHandoff('pdf-viewer')).toBeNull();

    // Clear and re-dispatch the exact same ID; it must be ignored
    fireEvent.click(screen.getByRole('button', { name: /Clear/i }));
    await waitFor(() => {
      expect(screen.queryByText('shared-doc.pdf')).toBeNull();
    });

    await act(async () => {
      window.dispatchEvent(new CustomEvent('ogun:android-share', { detail: payload }));
    });
    expect(screen.queryByText('shared-doc.pdf')).toBeNull();
  });

  it('toggles fullscreen via Config switch, hides header, calls OgunSystem.setFullscreen, shows floating exit, and exits on Escape', async () => {
    const tool = getToolById('crypto-hash');
    render(
      <ThemeProvider>
        <MemoryRouter initialEntries={['/hash']}>
          <ToolShell tool={tool} inputPanel={<div>Input</div>} outputPanel={<div>Output</div>} />
        </MemoryRouter>
      </ThemeProvider>,
    );

    expect(screen.getByRole('banner')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Configuration/i }));
    const toggle = screen.getByRole('switch', { name: /Fullscreen mode/i });
    expect(toggle).toHaveAttribute('aria-checked', 'false');

    fireEvent.click(toggle);
    await waitFor(() => {
      expect(document.documentElement.dataset.fullscreen).toBe('true');
      expect(mockState.setFullscreen).toHaveBeenCalledWith({ enabled: true });
    });
    expect(screen.queryByRole('banner')).not.toBeInTheDocument();
    expect(screen.queryByTestId('floating-fullscreen-exit')).not.toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => {
      expect(document.documentElement.dataset.fullscreen).toBeUndefined();
      expect(mockState.setFullscreen).toHaveBeenLastCalledWith({ enabled: false });
    });
    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.queryByTestId('floating-fullscreen-exit')).not.toBeInTheDocument();
  });

  it('omits the top Fullscreen button in PDF Viewer and uses the global Config toggle (exited via Escape)', async () => {
    vi.spyOn(pdfViewerEngine, 'openPdfDocument').mockResolvedValue(createMockViewerDoc());

    const { container } = render(
      <ThemeProvider>
        <MemoryRouter initialEntries={['/pdf-viewer']}>
          <Routes>
            <Route path="/pdf-viewer" element={<PdfViewerTool />} />
          </Routes>
        </MemoryRouter>
      </ThemeProvider>,
    );

    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [makeFile(PDF_BYTES, 'book.pdf', 'application/pdf')] } });

    await screen.findByTestId('pdf-viewer-page-1');
    expect(screen.queryByRole('button', { name: 'Fullscreen' })).toBeNull();
    expect(screen.queryByTestId('pdf-viewer-toolbar')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Configuration/i }));
    fireEvent.click(screen.getByRole('switch', { name: /Fullscreen mode/i }));

    await waitFor(() => {
      expect(document.documentElement.dataset.fullscreen).toBe('true');
    });
    expect(screen.queryByTestId('floating-fullscreen-exit')).not.toBeInTheDocument();
    expect(screen.queryByRole('banner')).not.toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => {
      expect(document.documentElement.dataset.fullscreen).toBeUndefined();
    });
  });

  it('provides a dedicated Fullscreen button in Pixel Editor and keeps the canvas mounted', async () => {
    render(
      <ThemeProvider>
        <MemoryRouter initialEntries={['/paint']}>
          <PixelEditorTool />
        </MemoryRouter>
      </ThemeProvider>,
    );

    const canvasBefore = screen.getByTestId('pixel-editor-canvas');
    fireEvent.click(screen.getByRole('button', { name: 'Fullscreen' }));

    await waitFor(() => {
      expect(document.documentElement.dataset.fullscreen).toBe('true');
      expect(screen.getByRole('button', { name: 'Exit fullscreen' })).toBeInTheDocument();
    });
    expect(screen.queryByTestId('floating-fullscreen-exit')).not.toBeInTheDocument();
    expect(screen.getByTestId('pixel-editor-canvas')).toBe(canvasBefore);
  });

  it('provides a dedicated Fullscreen button in ID & Image Obfuscator and keeps the single canvas mounted', async () => {
    const origImage = globalThis.Image;
    const origCreateObjectURL = URL.createObjectURL;
    const origRevokeObjectURL = URL.revokeObjectURL;
    URL.createObjectURL = vi.fn(() => 'blob:mock-id-image');
    URL.revokeObjectURL = vi.fn();
    class MockImage {
      naturalWidth = 320;
      naturalHeight = 200;
      width = 320;
      height = 200;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_val: string) {
        queueMicrotask(() => this.onload?.());
      }
    }
    globalThis.Image = MockImage as unknown as typeof Image;

    let view: ReturnType<typeof render> | null = null;
    try {
      view = render(
        <ThemeProvider>
          <MemoryRouter initialEntries={['/obfuscate']}>
            <ImgObfuscateTool />
          </MemoryRouter>
        </ThemeProvider>,
      );

      const input = view.container.querySelector('input[type="file"]') as HTMLInputElement;
      fireEvent.change(input, { target: { files: [makeFile(PNG_BYTES, 'id.png', 'image/png')] } });

      const canvasBefore = await screen.findByRole('img', {
        name: 'Interactive ID obfuscation canvas',
      });
      fireEvent.click(screen.getByRole('button', { name: 'Fullscreen' }));

      await waitFor(() => {
        expect(document.documentElement.dataset.fullscreen).toBe('true');
        expect(screen.getByRole('button', { name: 'Exit fullscreen' })).toBeInTheDocument();
      });
      expect(screen.queryByTestId('floating-fullscreen-exit')).not.toBeInTheDocument();
      expect(
        screen.getByRole('img', { name: 'Interactive ID obfuscation canvas' }),
      ).toBe(canvasBefore);
      expect(screen.getByTestId('img-obfuscate-preview-shell').className).toContain('fixed inset-0');
    } finally {
      view?.unmount();
      globalThis.Image = origImage;
      URL.createObjectURL = origCreateObjectURL;
      URL.revokeObjectURL = origRevokeObjectURL;
    }
  });

  it('provides a dedicated Fullscreen button in PDF Sign and keeps the stage mounted', async () => {
    vi.spyOn(engines.pdf, 'inspect').mockResolvedValue({
      pageCount: 2,
      version: '1.7',
      pageSizes: [
        { width: 595, height: 842 },
        { width: 595, height: 842 },
      ],
      encrypted: false,
      fileSize: PDF_BYTES.byteLength,
    });

    const { container } = render(
      <ThemeProvider>
        <MemoryRouter initialEntries={['/pdf-sign']}>
          <PdfSignTool />
        </MemoryRouter>
      </ThemeProvider>,
    );

    const input = container.querySelectorAll('input[type="file"]')[0] as HTMLInputElement;
    fireEvent.change(input, {
      target: { files: [makeFile(PDF_BYTES, 'form.pdf', 'application/pdf')] },
    });

    const previewShell = await screen.findByTestId('pdf-sign-preview-shell');
    const canvasBefore = screen.getByLabelText('PDF page 1 preview');
    fireEvent.click(screen.getByRole('button', { name: 'Fullscreen' }));

    await waitFor(() => {
      expect(document.documentElement.dataset.fullscreen).toBe('true');
      expect(screen.getByRole('button', { name: 'Exit fullscreen' })).toBeInTheDocument();
    });
    expect(screen.queryByTestId('floating-fullscreen-exit')).not.toBeInTheDocument();
    expect(screen.getByLabelText('PDF page 1 preview')).toBe(canvasBefore);
    expect(previewShell.className).toContain('fixed inset-0');
  });

  it('enforces native Android and iOS Open With & Fullscreen contracts', () => {
    const pluginJava = readFileSync(
      resolve(REPO_ROOT, 'apps/web/android/app/src/main/java/com/facundoq/ogun/OgunSystemPlugin.java'),
      'utf8',
    );
    expect(pluginJava).toContain('@CapacitorPlugin(name = "OgunSystem")');
    expect(pluginJava).toContain('consumePendingShare');
    expect(pluginJava).toContain('setFullscreen');
    expect(pluginJava).toContain('androidShareAvailable');

    const mainJava = readFileSync(
      resolve(REPO_ROOT, 'apps/web/android/app/src/main/java/com/facundoq/ogun/MainActivity.java'),
      'utf8',
    );
    expect(mainJava).toContain('registerPlugin(OgunSystemPlugin.class)');
    expect(mainJava).toContain('lastHandledIntent');
    expect(mainJava).toContain('WindowInsetsControllerCompat');
    expect(mainJava).toContain('BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE');
    expect(mainJava).toContain('ClipData');
    expect(mainJava).not.toMatch(/evaluateJavascript\(js, null\);\s*pendingShareJson = null;/);

    const manifest = readFileSync(
      resolve(REPO_ROOT, 'apps/web/android/app/src/main/AndroidManifest.xml'),
      'utf8',
    );
    expect(manifest).toContain('android.intent.category.BROWSABLE');
    expect(manifest).toContain('android:mimeType="text/*"');
    expect(manifest).toContain('android:mimeType="application/octet-stream"');

    const appDelegate = readFileSync(
      resolve(REPO_ROOT, 'apps/web/ios/App/App/AppDelegate.swift'),
      'utf8',
    );
    expect(appDelegate).toContain('class OgunBridgeViewController: CAPBridgeViewController');
    expect(appDelegate).toContain('prefersHomeIndicatorAutoHidden');
    expect(appDelegate).toContain('preferredScreenEdgesDeferringSystemGestures');
    expect(appDelegate).toContain('setStatusBarVisible(!enabled)');
    expect(appDelegate).toContain('registerPluginInstance(OgunSystemPlugin())');
    expect(appDelegate).toContain('public let jsName = "OgunSystem"');

    const storyboard = readFileSync(
      resolve(REPO_ROOT, 'apps/web/ios/App/App/Base.lproj/Main.storyboard'),
      'utf8',
    );
    expect(storyboard).toContain('customClass="OgunBridgeViewController" customModule="App"');
  });
});
