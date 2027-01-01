import { Check, Copy, ShieldCheck, ShieldX } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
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
import {
  engines,
  type HashAlgorithm,
  type HashResult,
  type ToolProgress,
} from '../../engines';
import { copyText, formatBytes, useToolHandoff } from '../../platform';
import { getToolById } from '../../registry/tools';

const TOOL = getToolById('crypto-hash');

export default function CryptoHashTool() {
  const { t } = useTranslation('tools-crypto');
  const modeOptions = [
    { value: 'text', label: t('cryptoHash.mode.text') },
    { value: 'file', label: t('cryptoHash.mode.file') },
  ] as const;

  const [inputMode, setInputMode] = useState<'text' | 'file'>('text');
  const [text, setText] = useState('Hello, ogun!');
  const [file, setFile] = useState<LoadedFile | null>(null);
  const [expectedChecksum, setExpectedChecksum] = useState('');
  const [results, setResults] = useState<HashResult[]>([]);
  const [durationMs, setDurationMs] = useState<number | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<ToolProgress | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [copiedAlgo, setCopiedAlgo] = useState<HashAlgorithm | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useToolHandoff('crypto-hash', {
    onText: (incoming) => {
      const trimmed = incoming.trim();
      if (/^[0-9a-fA-F]{32,128}$/.test(trimmed) && [32, 40, 64, 128].includes(trimmed.length)) {
        setExpectedChecksum(trimmed);
      } else {
        setInputMode('text');
        setText(incoming);
      }
    },
    onFiles: (files) => {
      if (files[0]) {
        setInputMode('file');
        setFile(files[0]);
      }
    },
  });

  const runHash = async (bytes: Uint8Array) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setBusy(true);
    setError(null);
    const start = performance.now();
    try {
      const hashes = await engines.crypto.hashAllBytes(bytes, {
        signal: controller.signal,
        onProgress: (p) => setProgress(p),
      });
      if (controller.signal.aborted) return;
      setResults(hashes);
      setDurationMs(performance.now() - start);
    } catch (err) {
      if (controller.signal.aborted) return;
      if ((err as { code?: string })?.code !== 'Cancelled') {
        setError(err);
      }
    } finally {
      if (!controller.signal.aborted) {
        setBusy(false);
        setProgress(null);
      }
    }
  };

  // Live debounced hashing for text mode (< 100ms instant UX)
  useEffect(() => {
    if (inputMode !== 'text') return;
    const timer = setTimeout(() => {
      const bytes = new TextEncoder().encode(text);
      void runHash(bytes);
    }, 80);
    return () => clearTimeout(timer);
  }, [inputMode, text]);

  // Automatic hashing when a file is dropped
  useEffect(() => {
    if (inputMode !== 'file' || !file) return;
    void runHash(file.bytes);
  }, [inputMode, file]);

  const normalizedExpected = expectedChecksum.trim().toLowerCase();
  const matchedAlgo = normalizedExpected
    ? results.find((r) => r.hex.toLowerCase() === normalizedExpected)?.algorithm ?? null
    : null;

  const cliCommand = TOOL.cliTemplate({
    file: inputMode === 'file' && file ? file.name : '-',
    all: true,
  });

  const handleCopy = async (algo: HashAlgorithm, hex: string) => {
    const ok = await copyText(hex);
    if (ok) {
      setCopiedAlgo(algo);
      setTimeout(() => setCopiedAlgo(null), 1600);
    }
  };

  const inputPanel = (
    <>
      <OptionGroup
        title={t('cryptoHash.inputSource')}
      >
        <SegmentedControl
          options={modeOptions}
          value={inputMode}
          onChange={(mode) => {
            setInputMode(mode);
            setError(null);
          }}
        />

        {inputMode === 'text' ? (
          <TextWorkbench
            singlePane
            inputLabel={t('cryptoHash.plaintextInput')}
            inputValue={text}
            onInputChange={setText}
            placeholder={t('cryptoHash.plaintextPlaceholder')}
            rows={7}
          />
        ) : (
          <FileDropzone
            label={t('cryptoHash.dropFile')}
            file={file}
            onFile={setFile}
            onClear={() => {
              setFile(null);
              setResults([]);
            }}
          />
        )}
      </OptionGroup>

      <OptionGroup title={t('cryptoHash.verifyChecksum')}>
        <div className="flex flex-col gap-2">
          <input
            type="text"
            aria-label={t('cryptoHash.expectedChecksumLabel')}
            value={expectedChecksum}
            onChange={(e) => setExpectedChecksum(e.target.value)}
            placeholder={t('cryptoHash.expectedChecksumPlaceholder')}
            spellCheck={false}
            className="min-h-11 w-full rounded-xl border border-border-default bg-surface-subtle px-3.5 font-mono text-xs text-text-primary placeholder:text-text-muted focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
          />
          {normalizedExpected.length > 0 && results.length > 0 && (
            <div role="status" aria-live="polite" className="flex items-center gap-2 text-xs font-medium">
              {matchedAlgo ? (
                <>
                  <ShieldCheck className="h-4 w-4 text-status-success" />
                  <span className="text-status-success">
                    {t('cryptoHash.checksumMatch', { algorithm: matchedAlgo.toUpperCase() })}
                  </span>
                </>
              ) : (
                <>
                  <ShieldX className="h-4 w-4 text-status-danger" />
                  <span className="text-status-danger">
                    {t('cryptoHash.checksumMismatch')}
                  </span>
                </>
              )}
            </div>
          )}
        </div>
      </OptionGroup>
    </>
  );

  const outputPanel = (
    <>
      <ErrorBanner error={error} onDismiss={() => setError(null)} />
      <ProgressOverlay
        visible={busy && inputMode === 'file'}
        progress={progress}
        onCancel={() => abortRef.current?.abort()}
      />

      {results.length > 0 && (
        <>
          <ResultStatBar
            durationMs={durationMs}
            items={[
              { label: t('cryptoHash.statBytes'), value: formatBytes(results[0].bytesProcessed) },
              { label: t('cryptoHash.statAlgorithms'), value: String(results.length) },
            ]}
          />

          <section className="rounded-2xl border border-border-default bg-surface-card p-4 sm:p-5">
            <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-text-muted">
              {t('cryptoHash.computedDigests')}
            </h2>
            <div className="flex flex-col gap-3">
              {results.map((item) => {
                const isMatch = matchedAlgo === item.algorithm;
                return (
                  <div
                    key={item.algorithm}
                    className={`rounded-xl border p-3 transition-colors ${
                      isMatch
                        ? 'border-status-success bg-surface-subtle'
                        : 'border-border-default bg-surface-subtle/50'
                    }`}
                  >
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold uppercase tracking-wider text-accent">
                        {item.algorithm}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCopy(item.algorithm, item.hex)}
                        aria-label={t('cryptoHash.copyDigestLabel', { algorithm: item.algorithm })}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border-default bg-surface-card px-2.5 text-xs font-medium text-text-primary hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                      >
                        {copiedAlgo === item.algorithm ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-status-success" />
                            <span className="text-status-success">{t('cryptoHash.copied')}</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            {t('cryptoHash.copy')}
                          </>
                        )}
                      </button>
                    </div>
                    <code className="block break-all font-mono text-xs leading-relaxed text-text-primary select-all">
                      {item.hex}
                    </code>
                  </div>
                );
              })}
            </div>
          </section>
        </>
      )}
    </>
  );

  return <ToolShell tool={TOOL} cliCommand={cliCommand} inputPanel={inputPanel} outputPanel={outputPanel} />;
}
