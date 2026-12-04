import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ThemeProvider } from './components/ui';
import HomePage from './pages/HomePage';

const OfflinePacksPage = lazy(() => import('./pages/OfflinePacksPage'));

// Crypto
const CryptoHashTool = lazy(() => import('./tools/crypto-hash'));
const CryptoIdTool = lazy(() => import('./tools/crypto-id'));
const CryptoJwtTool = lazy(() => import('./tools/crypto-jwt'));
const CryptoEncodeTool = lazy(() => import('./tools/crypto-encode'));
const CryptoEncryptTool = lazy(() => import('./tools/crypto-encrypt'));
const CryptoKeygenTool = lazy(() => import('./tools/crypto-keygen'));

// Text
const TextFormatterTool = lazy(() => import('./tools/text-formatter'));
const TextCounterCaseTool = lazy(() => import('./tools/text-counter-case'));
const TextDiffTool = lazy(() => import('./tools/text-diff'));
const TextRegexTool = lazy(() => import('./tools/text-regex'));
const TextCronTool = lazy(() => import('./tools/text-cron'));
const TextUtilitiesTool = lazy(() => import('./tools/text-utilities'));

// Calc & Barcodes
const CalcMathUnitsTool = lazy(() => import('./tools/calc-math-units'));
const CalcDatetimeTool = lazy(() => import('./tools/calc-datetime'));
const CalcChmodTool = lazy(() => import('./tools/calc-chmod'));
const CalcNetworkTool = lazy(() => import('./tools/calc-network'));
const CalcDesignEverydayTool = lazy(() => import('./tools/calc-design-everyday'));
const BarcodeStudioTool = lazy(() => import('./tools/barcode-studio'));

// Documents & Citations
const DocDataConverterTool = lazy(() => import('./tools/doc-data-converter'));
const DocCitationsTool = lazy(() => import('./tools/doc-citations'));
const DocConverterTool = lazy(() => import('./tools/doc-converter'));

// GIF Studio & Phase 2 Media / PDF / Archive
const GifInspectorTool = lazy(() => import('./tools/gif-inspector'));
const GifReverseSpeedTool = lazy(() => import('./tools/gif-reverse-speed'));
const GifStudioTool = lazy(() => import('./tools/gif-studio'));
const ImgStudioTool = lazy(() => import('./tools/img-studio'));
const PdfStudioTool = lazy(() => import('./tools/pdf-studio'));
const ArchiveStudioTool = lazy(() => import('./tools/archive-studio'));

// Phase 3 Video/Audio & Local AI/OCR
const VideoAudioStudioTool = lazy(() => import('./tools/video-audio-studio'));
const AiOcrTool = lazy(() => import('./tools/ai-ocr'));
const AiBgRemoveTool = lazy(() => import('./tools/ai-bg-remove'));

function LoadingFallback() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-surface-canvas text-sm text-text-muted">
      Loading tool...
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
            <Route path="/settings/offline" element={<OfflinePacksPage />} />

            <Route path="/tools/crypto-hash" element={<CryptoHashTool />} />
            <Route path="/tools/crypto-id" element={<CryptoIdTool />} />
            <Route path="/tools/crypto-jwt" element={<CryptoJwtTool />} />
            <Route path="/tools/crypto-encode" element={<CryptoEncodeTool />} />
            <Route path="/tools/crypto-encrypt" element={<CryptoEncryptTool />} />
            <Route path="/tools/crypto-keygen" element={<CryptoKeygenTool />} />

            <Route path="/tools/text-formatter" element={<TextFormatterTool />} />
            <Route path="/tools/text-counter-case" element={<TextCounterCaseTool />} />
            <Route path="/tools/text-diff" element={<TextDiffTool />} />
            <Route path="/tools/text-regex" element={<TextRegexTool />} />
            <Route path="/tools/text-cron" element={<TextCronTool />} />
            <Route path="/tools/text-utilities" element={<TextUtilitiesTool />} />

            <Route path="/tools/calc-math-units" element={<CalcMathUnitsTool />} />
            <Route path="/tools/calc-datetime" element={<CalcDatetimeTool />} />
            <Route path="/tools/calc-chmod" element={<CalcChmodTool />} />
            <Route path="/tools/calc-network" element={<CalcNetworkTool />} />
            <Route path="/tools/calc-design-everyday" element={<CalcDesignEverydayTool />} />
            <Route path="/tools/barcode-studio" element={<BarcodeStudioTool />} />

            <Route path="/tools/doc-data-converter" element={<DocDataConverterTool />} />
            <Route path="/tools/doc-citations" element={<DocCitationsTool />} />
            <Route path="/tools/doc-converter" element={<DocConverterTool />} />

            <Route path="/tools/gif-inspector" element={<GifInspectorTool />} />
            <Route path="/tools/gif-reverse-speed" element={<GifReverseSpeedTool />} />
            <Route path="/tools/gif-studio" element={<GifStudioTool />} />
            <Route path="/tools/img-studio" element={<ImgStudioTool />} />
            <Route path="/tools/pdf-studio" element={<PdfStudioTool />} />
            <Route path="/tools/archive-studio" element={<ArchiveStudioTool />} />

            <Route path="/tools/video-audio-studio" element={<VideoAudioStudioTool />} />
            <Route path="/tools/ai-ocr" element={<AiOcrTool />} />
            <Route path="/tools/ai-bg-remove" element={<AiBgRemoveTool />} />

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </ThemeProvider>
  );
}
