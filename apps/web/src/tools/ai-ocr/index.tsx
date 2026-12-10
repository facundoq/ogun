import { ScanText } from 'lucide-react';
import { useState } from 'react';
import {
  ActionBar,
  BatchInputList,
  ErrorBanner,
  FileDropzone,
  OptionGroup,
  ProgressOverlay,
  ResultStatBar,
  SegmentedControl,
  TextWorkbench,
  ToolShell,
  type LoadedFile,
} from '../../components/ui';
import { normalizeImageInput } from '../../engines/imageCodecs';
import type { ToolProgress } from '../../engines/types';
import { useToolHandoff } from '../../platform';
import { getToolById } from '../../registry/tools';

const HAS_BUNDLED_TESSDATA =
  typeof __OGUN_BUNDLED_OFFLINE_ASSETS__ !== 'undefined' && __OGUN_BUNDLED_OFFLINE_ASSETS__;

const TOOL = getToolById('ai-ocr');

const LANGUAGES = [
  { value: 'eng', label: 'English' },
  { value: 'spa', label: 'Spanish' },
  { value: 'fra', label: 'French' },
  { value: 'deu', label: 'German' },
  { value: 'por', label: 'Portuguese' },
] as const;

export default function AiOcrTool() {
  const [files, setFiles] = useState<LoadedFile[]>([]);
  const [lang, setLang] = useState<'eng' | 'spa' | 'fra' | 'deu' | 'por'>('eng');
  const [text, setText] = useState('');
  const [confidence, setConfidence] = useState<number | null>(null);
  const [processedCount, setProcessedCount] = useState(0);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<ToolProgress | null>(null);
  const [error, setError] = useState<unknown>(null);

  useToolHandoff('ai-ocr', {
    onFiles: (incoming) => {
      if (incoming.length > 0) {
        setFiles(incoming);
        setText('');
        setConfidence(null);
        setProcessedCount(0);
      }
    },
  });

  const handleRun = async () => {
    if (files.length === 0) return;
    setBusy(true);
    setError(null);
    setProgress({ current: 5, total: 100, stage: `Loading Tesseract (${lang}) model...` });
    try {
      const { createWorker } = await import('tesseract.js');
      const tesseractBase = new URL(
        `${import.meta.env.BASE_URL}tesseract/`,
        document.baseURI,
      ).href;

      let activeIndex = 0;
      const worker = await createWorker(lang, 1, {
        workerPath: `${tesseractBase}worker.min.js`,
        corePath: tesseractBase,
        ...(HAS_BUNDLED_TESSDATA ? { langPath: `${tesseractBase}lang` } : {}),
        workerBlobURL: false,
        logger: (m) => {
          if (typeof m.progress === 'number') {
            const perFile = 100 / Math.max(1, files.length);
            const overall = Math.round(activeIndex * perFile + m.progress * perFile);
            const prefix = files.length > 1 ? `[${activeIndex + 1}/${files.length}] ` : '';
            setProgress({
              current: Math.min(99, overall),
              total: 100,
              stage: `${prefix}${m.status || 'Recognizing text'}`,
            });
          }
        },
      });

      try {
        const parts: string[] = [];
        let confSum = 0;
        for (let i = 0; i < files.length; i++) {
          activeIndex = i;
          const f = files[i];
          const normalized = await normalizeImageInput(f.bytes, f.name, f.type);
          const copy = new Uint8Array(normalized.bytes.byteLength);
          copy.set(normalized.bytes);
          const blob = new Blob([copy.buffer], { type: normalized.mimeType });
          const res = await worker.recognize(blob);
          confSum += res.data.confidence;
          if (files.length > 1) {
            parts.push(`=== ${f.name} ===\n${res.data.text.trim()}`);
          } else {
            parts.push(res.data.text);
          }
        }
        setText(parts.join('\n\n'));
        setConfidence(Math.round(confSum / files.length));
        setProcessedCount(files.length);
      } finally {
        await worker.terminate();
      }
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  const actions = (
    <ActionBar
      verticalOnDesktop
      primaryLabel={files.length > 1 ? `Extract Text (${files.length} Images)` : 'Extract Text (OCR)'}
      primaryIcon={<ScanText className="h-4 w-4" />}
      onPrimary={() => void handleRun()}
      primaryDisabled={files.length === 0}
      primaryBusy={busy}
      copyValue={text || null}
    />
  );

  const inputPanel = (
    <OptionGroup
      title="Source Images"
      description="Extract text from one or multiple images locally — images never leave your device."
      info={
        HAS_BUNDLED_TESSDATA
          ? 'Powered by Tesseract.js WASM. All language packs (English, Spanish, French, German, Portuguese) are bundled locally inside this app for 100% offline use.'
          : 'Powered by Tesseract.js WASM. Selected language packs (~4 MB each) download on demand on first use and are cached locally for offline use.'
      }
    >
      <SegmentedControl label="Language Pack" options={LANGUAGES} value={lang} onChange={setLang} />
      <FileDropzone
        accept="image/*,.heic,.heif,.jxl"
        multiple
        label="Drop one or more screenshots, receipts, or scanned pages"
        file={files.length === 1 ? files[0] : null}
        onFile={(f) => {
          setFiles([f]);
          setText('');
          setConfidence(null);
          setProcessedCount(0);
        }}
        onFiles={(incoming) => {
          setFiles((prev) => (prev.length > 0 && incoming.length === 1 ? [...prev, ...incoming] : incoming));
          setText('');
          setConfidence(null);
          setProcessedCount(0);
        }}
        onClear={() => {
          setFiles([]);
          setText('');
          setConfidence(null);
          setProcessedCount(0);
        }}
      />
      <BatchInputList
        files={files}
        onRemove={(idx) => setFiles((prev) => prev.filter((_, i) => i !== idx))}
        onClearAll={() => {
          setFiles([]);
          setText('');
          setConfidence(null);
          setProcessedCount(0);
        }}
      />
    </OptionGroup>
  );

  const outputPanel = (
    <>
      <ErrorBanner error={error} onDismiss={() => setError(null)} />
      <ProgressOverlay visible={busy} progress={progress} />
      {confidence !== null && (
        <ResultStatBar
          items={[
            { label: 'Language', value: lang.toUpperCase() },
            ...(processedCount > 1 ? [{ label: 'Images', value: String(processedCount) }] : []),
            {
              label: 'Confidence',
              value: `${confidence}%`,
              tone: confidence >= 75 ? 'success' : 'warning',
            },
          ]}
        />
      )}
      {(confidence !== null || text.length > 0) && (
        <TextWorkbench
          singlePane
          readOnlyInput
          inputLabel={processedCount > 1 ? `Recognized Text (${processedCount} images)` : 'Recognized Text'}
          inputValue={text}
          downloadFilename={processedCount > 1 ? 'ocr-batch-output.txt' : 'ocr-output.txt'}
          rows={12}
        />
      )}
    </>
  );

  return (
    <ToolShell
      tool={TOOL}
      cliCommand={TOOL.cliTemplate({ lang })}
      inputPanel={inputPanel}
      outputPanel={outputPanel}
      actionBar={actions}
    />
  );
}
