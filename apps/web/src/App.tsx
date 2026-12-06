import { Fragment, lazy, Suspense, type ComponentType } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { OgunLoader, ThemeProvider } from './components/ui';
import HomePage from './pages/HomePage';
import { TOOL_REGISTRY } from './registry/tools';

const OfflinePacksPage = lazy(() => import('./pages/OfflinePacksPage'));

const TOOL_COMPONENTS: Record<string, ComponentType> = {
  // Crypto
  'crypto-hash': lazy(() => import('./tools/crypto-hash')),
  'crypto-id': lazy(() => import('./tools/crypto-id')),
  'crypto-jwt': lazy(() => import('./tools/crypto-jwt')),
  'crypto-encode': lazy(() => import('./tools/crypto-encode')),
  'crypto-encrypt': lazy(() => import('./tools/crypto-encrypt')),
  'crypto-keygen': lazy(() => import('./tools/crypto-keygen')),

  // Text
  'text-formatter': lazy(() => import('./tools/text-formatter')),
  'text-counter-case': lazy(() => import('./tools/text-counter-case')),
  'text-diff': lazy(() => import('./tools/text-diff')),
  'text-regex': lazy(() => import('./tools/text-regex')),
  'text-cron': lazy(() => import('./tools/text-cron')),
  'text-utilities': lazy(() => import('./tools/text-utilities')),

  // Calc & Barcodes
  'calc-math-units': lazy(() => import('./tools/calc-math-units')),
  'calc-datetime': lazy(() => import('./tools/calc-datetime')),
  'calc-chmod': lazy(() => import('./tools/calc-chmod')),
  'calc-network': lazy(() => import('./tools/calc-network')),
  'calc-design-everyday': lazy(() => import('./tools/calc-design-everyday')),
  'barcode-studio': lazy(() => import('./tools/barcode-studio')),

  // Documents & Citations
  'doc-data-converter': lazy(() => import('./tools/doc-data-converter')),
  'doc-bibtex': lazy(() => import('./tools/doc-bibtex')),
  'doc-citations': lazy(() => import('./tools/doc-citations')),
  'doc-converter': lazy(() => import('./tools/doc-converter')),

  // GIF Studio & Phase 2 Media / PDF / Archive
  'gif-inspector': lazy(() => import('./tools/gif-inspector')),
  'gif-reverse-speed': lazy(() => import('./tools/gif-reverse-speed')),
  'gif-studio': lazy(() => import('./tools/gif-studio')),
  'img-studio': lazy(() => import('./tools/img-studio')),
  'pdf-studio': lazy(() => import('./tools/pdf-studio')),
  'archive-studio': lazy(() => import('./tools/archive-studio')),

  // Phase 3 Video/Audio & Local AI/OCR
  'video-audio-studio': lazy(() => import('./tools/video-audio-studio')),
  'ai-ocr': lazy(() => import('./tools/ai-ocr')),
  'ai-bg-remove': lazy(() => import('./tools/ai-bg-remove')),
};

function LoadingFallback() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-surface-canvas p-6">
      <OgunLoader size="lg" label="Loading tool..." />
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <BrowserRouter basename={import.meta.env.BASE_URL}>
        <Suspense fallback={<LoadingFallback />}>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/offline" element={<OfflinePacksPage />} />
            <Route path="/pre-install" element={<OfflinePacksPage />} />
            <Route path="/settings/offline" element={<Navigate to="/offline" replace />} />

            {TOOL_REGISTRY.map((tool) => {
              const Component = TOOL_COMPONENTS[tool.id];
              if (!Component) return null;
              return (
                <Fragment key={tool.id}>
                  <Route path={tool.path} element={<Component />} />
                  {tool.aliases.map((alias) => (
                    <Route key={alias} path={alias} element={<Component />} />
                  ))}
                  <Route path={`/tools/${tool.id}`} element={<Navigate to={tool.path} replace />} />
                </Fragment>
              );
            })}

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </ThemeProvider>
  );
}
