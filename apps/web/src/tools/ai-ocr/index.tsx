import { ScanText } from 'lucide-react';
import { useState } from 'react';
import {
  ActionBar,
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
import type { ToolProgress } from '../../engines/types';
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
  const [file, setFile] = useState<LoadedFile | null>(null);
  const [lang, setLang] = useState<'eng' | 'spa' | 'fra' | 'deu' | 'por'>('eng');
  const [text, setText] = useState('');
  const [confidence, setConfidence] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<ToolProgress | null>(null);
  const [error, setError] = useState<unknown>(null);

  const handleRun = async () => {
    if (!file) return;
    setBusy(true);
    setError(null);
    setProgress({ current: 5, total: 100, stage: `Loading Tesseract (${lang}) model...` });
    try {
      const { createWorker } = await import('tesseract.js');
      const tesseractBase = new URL(
        `${import.meta.env.BASE_URL}tesseract/`,
        document.baseURI,
      ).href;
      const worker = await createWorker(lang, 1, {
        workerPath: `${tesseractBase}worker.min.js`,
        corePath: tesseractBase,
        ...(HAS_BUNDLED_TESSDATA ? { langPath: `${tesseractBase}lang` } : {}),
        workerBlobURL: false,
        logger: (m) => {
          if (typeof m.progress === 'number') {
            setProgress({
              current: Math.round(m.progress * 100),
              total: 100,
              stage: m.status || 'Recognizing text',
            });
          }
        },
      });
      const copy = new Uint8Array(file.bytes.byteLength);
      copy.set(file.bytes);
      const blob = new Blob([copy.buffer], { type: file.type });
      const res = await worker.recognize(blob);
      setText(res.data.text);
      setConfidence(Math.round(res.data.confidence));
      await worker.terminate();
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
      primaryLabel="Extract Text (OCR)"
      primaryIcon={<ScanText className="h-4 w-4" />}
      onPrimary={() => void handleRun()}
      primaryDisabled={!file}
      primaryBusy={busy}
      copyValue={text || null}
    />
  );

  const inputPanel = (
    <OptionGroup
      title="Source Image"
      description="Extract text locally — images never leave your device."
      info={
        HAS_BUNDLED_TESSDATA
          ? 'Powered by Tesseract.js WASM. All language packs (English, Spanish, French, German, Portuguese) are bundled locally inside this app for 100% offline use.'
          : 'Powered by Tesseract.js WASM. Selected language packs (~4 MB each) download on demand on first use and are cached locally for offline use.'
      }
    >
      <SegmentedControl label="Language Pack" options={LANGUAGES} value={lang} onChange={setLang} />
      <FileDropzone
        accept="image/*"
        label="Drop a screenshot, receipt, or scanned page"
        file={file}
        onFile={setFile}
        onClear={() => {
          setFile(null);
          setText('');
          setConfidence(null);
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
          inputLabel="Recognized Text"
          inputValue={text}
          downloadFilename="ocr-output.txt"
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
