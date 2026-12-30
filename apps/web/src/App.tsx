import { Fragment, lazy, Suspense, useEffect, useRef, useState, type ComponentType } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import {
  AppUpdateOverlay,
  OgunLoader,
  SaveFeedbackToast,
  ThemeProvider,
  useOnlineStatus,
  useTheme,
} from './components/ui';
import HomePage from './pages/HomePage';
import { isNativePlatform } from './platform';
import { AndroidBackButtonHandler } from './platform/androidBackButton';
import { HAS_BUNDLED_OFFLINE_ASSETS, preloadAllInBackground } from './platform/modelCache';
import { NativeShareListener } from './platform/nativeShareBridge';
import {
  computeNextChainStack,
  normalizeToolPathname,
  ToolActiveProvider,
  ToolChainProvider,
  type ChainStackEntry,
  type ToolChainBackTarget,
} from './platform/toolChain';
import { TOOL_REGISTRY, type ToolDescriptor } from './registry/tools';

const OfflinePacksPage = lazy(() => import('./pages/OfflinePacksPage'));
const PrivacyPolicyPage = lazy(() => import('./pages/PrivacyPolicyPage'));
const ShareTargetPage = lazy(() => import('./pages/ShareTargetPage'));
const WorkflowsPage = lazy(() => import('./pages/WorkflowsPage'));

const TOOL_COMPONENTS: Record<string, ComponentType> = {
  // Crypto & Security (7)
  'crypto-hash': lazy(() => import('./tools/crypto-hash')),
  'crypto-id': lazy(() =>
    import('./tools/crypto-id').then((m) => ({ default: m.CryptoIdTool })),
  ),
  'crypto-password': lazy(() =>
    import('./tools/crypto-id').then((m) => ({ default: m.CryptoPasswordTool })),
  ),
  'crypto-jwt': lazy(() => import('./tools/crypto-jwt')),
  'crypto-encode': lazy(() => import('./tools/crypto-encode')),
  'crypto-encrypt': lazy(() => import('./tools/crypto-encrypt')),
  'crypto-keygen': lazy(() => import('./tools/crypto-keygen')),
  'crypto-totp': lazy(() =>
    import('./tools/crypto-advanced').then((m) => ({ default: m.CryptoTotpTool })),
  ),
  'crypto-cert': lazy(() =>
    import('./tools/crypto-advanced').then((m) => ({ default: m.CryptoCertTool })),
  ),

  // Text & Code (12)
  'text-formatter': lazy(() =>
    import('./tools/text-formatter').then((m) => ({ default: m.TextFormatterTool })),
  ),
  'text-counter': lazy(() =>
    import('./tools/text-counter-case').then((m) => ({ default: m.TextCounterTool })),
  ),
  'text-case': lazy(() =>
    import('./tools/text-counter-case').then((m) => ({ default: m.TextCaseTool })),
  ),
  'text-diff': lazy(() => import('./tools/text-diff')),
  'text-regex': lazy(() => import('./tools/text-regex')),
  'text-cron': lazy(() => import('./tools/text-cron')),
  'text-lines': lazy(() =>
    import('./tools/text-utilities').then((m) => ({ default: m.TextLinesTool })),
  ),
  'text-replace': lazy(() =>
    import('./tools/text-utilities').then((m) => ({ default: m.TextReplaceTool })),
  ),
  'text-slug': lazy(() =>
    import('./tools/text-utilities').then((m) => ({ default: m.TextSlugTool })),
  ),
  'text-accents': lazy(() =>
    import('./tools/text-utilities').then((m) => ({ default: m.TextAccentsTool })),
  ),
  'text-lorem': lazy(() =>
    import('./tools/text-utilities').then((m) => ({ default: m.TextLoremTool })),
  ),
  'text-md-table': lazy(() =>
    import('./tools/text-utilities').then((m) => ({ default: m.TextMdTableTool })),
  ),

  // Math, Network & Dev (7)
  'calc-scientific': lazy(() =>
    import('./tools/calc-math-units').then((m) => ({ default: m.CalcScientificTool })),
  ),
  'calc-stats': lazy(() => import('./tools/calc-stats')),
  'calc-compound': lazy(() => import('./tools/calc-compound')),
  'calc-loan': lazy(() => import('./tools/calc-loan')),
  'calc-programmer': lazy(() =>
    import('./tools/calc-math-units').then((m) => ({ default: m.CalcProgrammerTool })),
  ),
  'calc-chmod': lazy(() => import('./tools/calc-chmod')),
  'calc-subnet': lazy(() =>
    import('./tools/calc-network').then((m) => ({ default: m.CalcSubnetTool })),
  ),
  'net-url': lazy(() => import('./tools/net-url')),
  'barcode-generate': lazy(() =>
    import('./tools/barcode-studio').then((m) => ({ default: m.BarcodeGenerateTool })),
  ),
  'barcode-scan': lazy(() =>
    import('./tools/barcode-studio').then((m) => ({ default: m.BarcodeScanTool })),
  ),
  'dev-hex': lazy(() =>
    import('./tools/dev-advanced').then((m) => ({ default: m.DevHexTool })),
  ),
  'dev-json-types': lazy(() =>
    import('./tools/dev-advanced').then((m) => ({ default: m.DevJsonTypesTool })),
  ),

  // Time & Everyday (6)
  'calc-units': lazy(() =>
    import('./tools/calc-math-units').then((m) => ({ default: m.CalcUnitsTool })),
  ),
  'calc-date': lazy(() =>
    import('./tools/calc-datetime').then((m) => ({ default: m.CalcDateTool })),
  ),
  'calc-timestamp': lazy(() =>
    import('./tools/calc-datetime').then((m) => ({ default: m.CalcTimestampTool })),
  ),
  'calc-clock': lazy(() =>
    import('./tools/calc-datetime').then((m) => ({ default: m.CalcClockTool })),
  ),
  'calc-bill': lazy(() =>
    import('./tools/calc-design-everyday').then((m) => ({ default: m.CalcBillTool })),
  ),
  'calc-pomodoro': lazy(() =>
    import('./tools/calc-design-everyday').then((m) => ({ default: m.CalcPomodoroTool })),
  ),

  // Design & Color (6)
  'design-contrast': lazy(() =>
    import('./tools/calc-design-everyday').then((m) => ({ default: m.DesignContrastTool })),
  ),
  'design-aspect': lazy(() =>
    import('./tools/calc-design-everyday').then((m) => ({ default: m.DesignAspectTool })),
  ),
  'design-color': lazy(() =>
    import('./tools/img-studio').then((m) => ({ default: m.DesignColorTool })),
  ),
  'design-palette': lazy(() =>
    import('./tools/img-studio').then((m) => ({ default: m.DesignPaletteTool })),
  ),
  'design-favicon': lazy(() =>
    import('./tools/img-studio').then((m) => ({ default: m.DesignFaviconTool })),
  ),
  'design-svgo': lazy(() =>
    import('./tools/text-formatter').then((m) => ({ default: m.DesignSvgoTool })),
  ),
  'design-css-gen': lazy(() => import('./tools/design-css-gen')),

  // Docs & Data (4)
  'doc-data-converter': lazy(() => import('./tools/doc-data-converter')),
  'doc-bibtex': lazy(() => import('./tools/doc-bibtex')),
  'doc-citations': lazy(() => import('./tools/doc-citations')),
  'doc-converter': lazy(() => import('./tools/doc-converter')),
  'doc-markdown': lazy(() =>
    import('./tools/doc-advanced').then((m) => ({ default: m.DocMarkdownTool })),
  ),
  'doc-explorer': lazy(() =>
    import('./tools/doc-advanced').then((m) => ({ default: m.DocExplorerTool })),
  ),
  'doc-viewer': lazy(() => import('./tools/doc-viewer')),
  'sheet-viewer': lazy(() => import('./tools/sheet-viewer')),
  'slides-viewer': lazy(() => import('./tools/slides-viewer')),

  // Images (7)
  'img-paint': lazy(() => import('./tools/pixel-editor')),
  'img-convert': lazy(() =>
    import('./tools/img-studio').then((m) => ({ default: m.ImgConvertTool })),
  ),
  'img-edit': lazy(() =>
    import('./tools/img-studio').then((m) => ({ default: m.ImgEditTool })),
  ),
  'img-exif': lazy(() =>
    import('./tools/img-studio').then((m) => ({ default: m.ImgExifTool })),
  ),
  'img-obfuscate': lazy(() => import('./tools/img-obfuscate')),
  'ai-ocr': lazy(() => import('./tools/ai-ocr')),
  'ai-bg-remove': lazy(() => import('./tools/ai-bg-remove')),
  'img-compare': lazy(() =>
    import('./tools/img-advanced').then((m) => ({ default: m.ImgCompareTool })),
  ),
  'img-collage': lazy(() =>
    import('./tools/img-advanced').then((m) => ({ default: m.ImgCollageTool })),
  ),
  'img-stego': lazy(() =>
    import('./tools/img-advanced').then((m) => ({ default: m.ImgStegoTool })),
  ),

  // GIF (8)
  'gif-inspector': lazy(() => import('./tools/gif-inspector')),
  'gif-reverse': lazy(() =>
    import('./tools/gif-reverse-speed').then((m) => ({ default: m.GifReverseTool })),
  ),
  'gif-speed': lazy(() =>
    import('./tools/gif-reverse-speed').then((m) => ({ default: m.GifSpeedTool })),
  ),
  'gif-edit': lazy(() =>
    import('./tools/gif-studio').then((m) => ({ default: m.GifEditTool })),
  ),
  'gif-optimize': lazy(() =>
    import('./tools/gif-studio').then((m) => ({ default: m.GifOptimizeTool })),
  ),
  'gif-frames': lazy(() =>
    import('./tools/gif-studio').then((m) => ({ default: m.GifFramesTool })),
  ),
  'gif-spritesheet': lazy(() =>
    import('./tools/gif-studio').then((m) => ({ default: m.GifSpritesheetTool })),
  ),
  'gif-create': lazy(() =>
    import('./tools/gif-studio').then((m) => ({ default: m.GifCreateTool })),
  ),

  // PDF (11)
  'pdf-viewer': lazy(() => import('./tools/pdf-viewer')),
  'pdf-merge': lazy(() =>
    import('./tools/pdf-studio').then((m) => ({ default: m.PdfMergeTool })),
  ),
  'pdf-split': lazy(() =>
    import('./tools/pdf-studio').then((m) => ({ default: m.PdfSplitTool })),
  ),
  'pdf-rotate': lazy(() =>
    import('./tools/pdf-studio').then((m) => ({ default: m.PdfRotateTool })),
  ),
  'pdf-compress': lazy(() =>
    import('./tools/pdf-studio').then((m) => ({ default: m.PdfCompressTool })),
  ),
  'pdf-stamp': lazy(() =>
    import('./tools/pdf-studio').then((m) => ({ default: m.PdfStampTool })),
  ),
  'pdf-images': lazy(() =>
    import('./tools/pdf-studio').then((m) => ({ default: m.PdfImagesTool })),
  ),
  'pdf-to-images': lazy(() =>
    import('./tools/pdf-advanced').then((m) => ({ default: m.PdfToImagesTool })),
  ),
  'pdf-organize': lazy(() =>
    import('./tools/pdf-advanced').then((m) => ({ default: m.PdfOrganizeTool })),
  ),
  'pdf-text': lazy(() =>
    import('./tools/pdf-advanced').then((m) => ({ default: m.PdfTextOcrTool })),
  ),
  'pdf-metadata': lazy(() =>
    import('./tools/pdf-advanced').then((m) => ({ default: m.PdfMetadataTool })),
  ),
  'pdf-layout': lazy(() =>
    import('./tools/pdf-advanced').then((m) => ({ default: m.PdfLayoutTool })),
  ),
  'pdf-from-images': lazy(() =>
    import('./tools/pdf-studio').then((m) => ({ default: m.PdfFromImagesTool })),
  ),
  'pdf-unlock': lazy(() =>
    import('./tools/pdf-studio').then((m) => ({ default: m.PdfUnlockTool })),
  ),
  'pdf-sign': lazy(() => import('./tools/pdf-sign')),
  'pdf-diff': lazy(() => import('./tools/pdf-diff')),

  // Archives (2)
  'archive-extract': lazy(() =>
    import('./tools/archive-studio').then((m) => ({ default: m.ArchiveExtractTool })),
  ),
  'archive-create': lazy(() =>
    import('./tools/archive-studio').then((m) => ({ default: m.ArchiveCreateTool })),
  ),

  // Video & Audio (4)
  'video-convert': lazy(() =>
    import('./tools/video-audio-studio').then((m) => ({ default: m.VideoConvertTool })),
  ),
  'video-crop': lazy(() =>
    import('./tools/video-audio-studio').then((m) => ({ default: m.VideoCropTool })),
  ),
  'video-trim': lazy(() =>
    import('./tools/video-audio-studio').then((m) => ({ default: m.VideoTrimTool })),
  ),
  'audio-extract': lazy(() =>
    import('./tools/video-audio-studio').then((m) => ({ default: m.AudioExtractTool })),
  ),
  'audio-edit': lazy(() =>
    import('./tools/media-advanced').then((m) => ({ default: m.AudioEditTool })),
  ),
  'video-frames': lazy(() =>
    import('./tools/media-advanced').then((m) => ({ default: m.VideoFramesTool })),
  ),
  'video-edit': lazy(() =>
    import('./tools/media-advanced').then((m) => ({ default: m.VideoEditTool })),
  ),
};

const LEGACY_TOOL_REDIRECTS: [string, string][] = [
  ['/tools/calc-design-everyday', '/contrast'],
  ['/tools/calc-math-units', '/calc'],
  ['/tools/calc-datetime', '/date'],
  ['/tools/calc-network', '/subnet'],
  ['/tools/barcode-studio', '/qr'],
  ['/tools/text-counter-case', '/count'],
  ['/tools/text-utilities', '/lines'],
  ['/tools/img-studio', '/image'],
  ['/tools/gif-reverse-speed', '/gif-speed'],
  ['/tools/gif-studio', '/gif'],
  ['/tools/pdf-studio', '/pdf-merge'],
  ['/tools/archive-studio', '/unzip'],
  ['/tools/video-audio-studio', '/video'],
];

function LoadingFallback() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-surface-canvas p-6">
      <OgunLoader size="lg" label="Loading tool..." />
    </div>
  );
}

function BackgroundPreloader() {
  const { backgroundPreload } = useTheme();
  const online = useOnlineStatus();

  useEffect(() => {
    if (!backgroundPreload || !online) return;
    if (HAS_BUNDLED_OFFLINE_ASSETS || isNativePlatform()) return;
    // Avoid competing with automated browser test runners on external CDN downloads
    if (typeof navigator !== 'undefined' && navigator.webdriver) return;

    const controller = new AbortController();
    let idleId: number | null = null;
    const timer = window.setTimeout(() => {
      const start = () => {
        void preloadAllInBackground({ signal: controller.signal, includeModels: true });
      };
      if (typeof window.requestIdleCallback === 'function') {
        idleId = window.requestIdleCallback(start, { timeout: 5000 });
      } else {
        start();
      }
    }, 1500);

    return () => {
      window.clearTimeout(timer);
      if (idleId !== null && typeof window.cancelIdleCallback === 'function') {
        window.cancelIdleCallback(idleId);
      }
      controller.abort();
    };
  }, [backgroundPreload, online]);

  return null;
}

const TOOL_BY_ROUTE = new Map<string, ToolDescriptor>();
for (const tool of TOOL_REGISTRY) {
  TOOL_BY_ROUTE.set(normalizeToolPathname(tool.path), tool);
  for (const alias of tool.aliases) {
    TOOL_BY_ROUTE.set(normalizeToolPathname(alias), tool);
  }
}

export function AppRoutes({
  toolComponents = TOOL_COMPONENTS,
}: {
  toolComponents?: Record<string, ComponentType>;
} = {}) {
  const location = useLocation();
  const matchedTool = TOOL_BY_ROUTE.get(normalizeToolPathname(location.pathname)) ?? null;
  const matchedComponent = matchedTool ? toolComponents[matchedTool.id] : undefined;
  const activeToolMeta =
    matchedTool && matchedComponent ? { id: matchedTool.id, name: matchedTool.name } : null;

  const [chainState, setChainState] = useState<{
    lastKey: string;
    lastPathname: string;
    stack: ChainStackEntry[];
  }>(() => ({
    lastKey: location.key,
    lastPathname: location.pathname,
    stack: computeNextChainStack([], location, activeToolMeta, 0),
  }));

  let stack = chainState.stack;
  if (location.key !== chainState.lastKey || location.pathname !== chainState.lastPathname) {
    const currentScrollY = typeof window !== 'undefined' ? window.scrollY : 0;
    stack = computeNextChainStack(chainState.stack, location, activeToolMeta, currentScrollY);
    setChainState({
      lastKey: location.key,
      lastPathname: location.pathname,
      stack,
    });
  }

  const activeEntry = stack[stack.length - 1] ?? null;
  const backTarget: ToolChainBackTarget | null =
    stack.length > 1
      ? {
          toolId: stack[stack.length - 2].toolId,
          toolName: stack[stack.length - 2].toolName,
          pathname: stack[stack.length - 2].pathname,
        }
      : null;

  const prevStackLenRef = useRef(stack.length);
  const prevActiveKeyRef = useRef(activeEntry?.key ?? null);

  useEffect(() => {
    const prevLen = prevStackLenRef.current;
    const prevKey = prevActiveKeyRef.current;
    prevStackLenRef.current = stack.length;
    prevActiveKeyRef.current = activeEntry?.key ?? null;

    if (activeEntry && prevKey && prevKey !== activeEntry.key && stack.length < prevLen) {
      if (typeof window !== 'undefined') {
        if (typeof window.scrollTo === 'function') {
          window.scrollTo(0, activeEntry.scrollY);
        }
        if (typeof window.requestAnimationFrame === 'function') {
          window.requestAnimationFrame(() => {
            window.dispatchEvent(new Event('resize'));
          });
        }
      }
    }
  }, [stack.length, activeEntry]);

  return (
    <ToolChainProvider backTarget={backTarget}>
      <Suspense fallback={<LoadingFallback />}>
        {stack.length > 0 ? (
          <>
            {stack.map((entry, idx) => {
              const Component = toolComponents[entry.toolId];
              if (!Component) return null;
              const isActive = idx === stack.length - 1;
              return (
                <ToolActiveProvider key={entry.key} active={isActive}>
                  <div
                    style={isActive ? undefined : { display: 'none' }}
                    hidden={!isActive}
                    aria-hidden={!isActive || undefined}
                    data-tool-chain-entry={entry.toolId}
                    data-tool-chain-active={isActive ? 'true' : 'false'}
                  >
                    <Component />
                  </div>
                </ToolActiveProvider>
              );
            })}
          </>
        ) : (
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/share-target" element={<ShareTargetPage />} />
            <Route path="/offline" element={<OfflinePacksPage />} />
            <Route path="/pre-install" element={<OfflinePacksPage />} />
            <Route path="/settings/offline" element={<Navigate to="/offline" replace />} />
            <Route path="/privacy" element={<PrivacyPolicyPage />} />
            <Route path="/privacy-policy" element={<Navigate to="/privacy" replace />} />
            <Route path="/workflows" element={<WorkflowsPage />} />
            <Route path="/workflow" element={<Navigate to="/workflows" replace />} />

            {TOOL_REGISTRY.map((tool) => (
              <Fragment key={tool.id}>
                <Route path={`/tools/${tool.id}`} element={<Navigate to={tool.path} replace />} />
              </Fragment>
            ))}

            {LEGACY_TOOL_REDIRECTS.map(([from, to]) => (
              <Route key={from} path={from} element={<Navigate to={to} replace />} />
            ))}

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        )}
      </Suspense>
    </ToolChainProvider>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <BackgroundPreloader />
      <AppUpdateOverlay />
      <SaveFeedbackToast />
      <BrowserRouter basename={import.meta.env.BASE_URL}>
        <AndroidBackButtonHandler />
        <NativeShareListener />
        <AppRoutes />
      </BrowserRouter>
    </ThemeProvider>
  );
}
