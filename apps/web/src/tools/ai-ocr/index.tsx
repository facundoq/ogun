import { ScanText } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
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
import {
  buildTesseractWorkerOptions,
  HAS_BUNDLED_OFFLINE_ASSETS,
} from '../../platform/modelCache';
import { getToolById } from '../../registry/tools';

const TOOL = getToolById('ai-ocr');

export default function AiOcrTool() {
  const { t } = useTranslation('tools-image');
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
    setProgress({ current: 5, total: 100, stage: t('aiOcr.progress.loadingModel', { lang }) });
    try {
      const { createWorker } = await import('tesseract.js');

      let activeIndex = 0;
      const worker = await createWorker(lang, 1, {
        ...buildTesseractWorkerOptions(),
        logger: (m) => {
          if (typeof m.progress === 'number') {
            const perFile = 100 / Math.max(1, files.length);
            const overall = Math.round(activeIndex * perFile + m.progress * perFile);
            const prefix = files.length > 1 ? `[${activeIndex + 1}/${files.length}] ` : '';
            setProgress({
              current: Math.min(99, overall),
              total: 100,
              stage: `${prefix}${m.status || t('aiOcr.progress.recognizing')}`,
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
      primaryLabel={
        files.length > 1
          ? t('aiOcr.actions.extractBatch', { count: files.length })
          : t('aiOcr.actions.extractSingle')
      }
      primaryIcon={<ScanText className="h-4 w-4" />}
      onPrimary={() => void handleRun()}
      primaryDisabled={files.length === 0}
      primaryBusy={busy}
      copyValue={text || null}
    />
  );

  const inputPanel = (
    <OptionGroup
      title={t('aiOcr.input.title')}
      description={t('aiOcr.input.description')}
      info={
        HAS_BUNDLED_OFFLINE_ASSETS
          ? t('aiOcr.input.infoBundled')
          : t('aiOcr.input.infoDownload')
      }
    >
      <SegmentedControl
        label={t('aiOcr.input.languagePack')}
        options={[
          { value: 'eng', label: t('aiOcr.languages.eng') },
          { value: 'spa', label: t('aiOcr.languages.spa') },
          { value: 'fra', label: t('aiOcr.languages.fra') },
          { value: 'deu', label: t('aiOcr.languages.deu') },
          { value: 'por', label: t('aiOcr.languages.por') },
        ]}
        value={lang}
        onChange={setLang}
      />
      <FileDropzone
        accept="image/*,.heic,.heif,.jxl"
        multiple
        label={t('aiOcr.input.dropzone')}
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
            { label: t('aiOcr.stats.language'), value: lang.toUpperCase() },
            ...(processedCount > 1
              ? [{ label: t('aiOcr.stats.images'), value: String(processedCount) }]
              : []),
            {
              label: t('aiOcr.stats.confidence'),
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
          inputLabel={
            processedCount > 1
              ? t('aiOcr.output.recognizedTextBatch', { count: processedCount })
              : t('aiOcr.output.recognizedText')
          }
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
