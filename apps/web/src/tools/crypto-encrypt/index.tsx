import { AlertTriangle, Lock, Unlock } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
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
import {
  engines,
  type BinaryResult,
  type EncryptionAlgorithm,
  type ToolProgress,
} from '../../engines';
import { getToolById } from '../../registry/tools';

const TOOL = getToolById('crypto-encrypt');
const AUTO_RUN_MAX_BYTES = 2 * 1024 * 1024;

export default function CryptoEncryptTool() {
  const [action, setAction] = useState<'encrypt' | 'decrypt'>('encrypt');
  const [algorithm, setAlgorithm] = useState<EncryptionAlgorithm>('age-armor');
  const [mode, setMode] = useState<'text' | 'file'>('text');
  const [passphrase, setPassphrase] = useState('');
  const [textInput, setTextInput] = useState('Secret local note — encrypted in-browser.');
  const [file, setFile] = useState<LoadedFile | null>(null);

  const [result, setResult] = useState<BinaryResult | null>(null);
  const [textOutput, setTextOutput] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<ToolProgress | null>(null);
  const [durationMs, setDurationMs] = useState<number | undefined>(undefined);
  const [error, setError] = useState<unknown>(null);
  const runIdRef = useRef(0);

  const isLargeFile = mode === 'file' && Boolean(file && file.size > AUTO_RUN_MAX_BYTES);

  const execute = useCallback(
    async (runId: number) => {
      const bytes =
        mode === 'file' ? file?.bytes : new TextEncoder().encode(textInput);
      if (!passphrase || !bytes || bytes.byteLength === 0) {
        setResult(null);
        setTextOutput('');
        setError(null);
        return;
      }

      setBusy(true);
      setError(null);
      const start = performance.now();
      try {
        const out =
          action === 'encrypt'
            ? await engines.crypto.encryptBytes(bytes, passphrase, algorithm, {
                onProgress: (p) => {
                  if (runIdRef.current === runId) setProgress(p);
                },
              })
            : await engines.crypto.decryptBytes(bytes, passphrase, {
                onProgress: (p) => {
                  if (runIdRef.current === runId) setProgress(p);
                },
              });
        if (runIdRef.current !== runId) return;
        setResult(out);
        setTextOutput(new TextDecoder('utf-8', { fatal: false }).decode(out.bytes));
        setDurationMs(performance.now() - start);
      } catch (err) {
        if (runIdRef.current !== runId) return;
        setResult(null);
        setTextOutput('');
        setError(err);
      } finally {
        if (runIdRef.current === runId) {
          setBusy(false);
          setProgress(null);
        }
      }
    },
    [action, algorithm, mode, passphrase, textInput, file],
  );

  // Auto-run live for text & small files (debounced; faster for AES-256-GCM, slightly wider for Age scrypt)
  useEffect(() => {
    if (isLargeFile) return;
    const id = ++runIdRef.current;
    if (!passphrase) {
      setResult(null);
      setTextOutput('');
      setError(null);
      setBusy(false);
      return;
    }
    const delayMs = algorithm === 'aes256gcm' && action === 'encrypt' ? 220 : 400;
    const timer = setTimeout(() => {
      void execute(id);
    }, delayMs);
    return () => clearTimeout(timer);
  }, [execute, isLargeFile, passphrase, algorithm, action]);

  const outFilename =
    action === 'encrypt'
      ? `${file?.name ?? 'secret'}.${result?.suggestedExt ?? 'age'}`
      : (file?.name ?? 'decrypted.bin').replace(/\.(age|asc|enc)$/i, '') || 'decrypted.bin';

  const largeFileActions = isLargeFile ? (
    <ActionBar
      verticalOnDesktop
      primaryLabel={action === 'encrypt' ? 'Encrypt File' : 'Decrypt File'}
      primaryIcon={action === 'encrypt' ? <Lock className="h-4 w-4" /> : <Unlock className="h-4 w-4" />}
      onPrimary={() => void execute(++runIdRef.current)}
      primaryDisabled={!passphrase || !file}
      primaryBusy={busy}
    />
  ) : undefined;

  return (
    <ToolShell
      tool={TOOL}
      cliCommand={TOOL.cliTemplate({ action, algorithm })}
      actionBar={largeFileActions}
      inputPanel={
        <OptionGroup
          title="Encryption Options"
          description={
            isLargeFile
              ? 'Large file detected (>2 MB) — click the button between input and output when ready.'
              : 'Runs live automatically once a passphrase is entered.'
          }
        >
          <SegmentedControl
            label="Action"
            options={[
              { value: 'encrypt', label: 'Encrypt' },
              { value: 'decrypt', label: 'Decrypt' },
            ]}
            value={action}
            onChange={setAction}
          />

          {action === 'encrypt' && (
            <SegmentedControl
              label="Cipher"
              options={[
                { value: 'age-armor', label: 'Age (ASCII)' },
                { value: 'age', label: 'Age (Bin)' },
                { value: 'aes256gcm', label: 'AES-256-GCM' },
              ]}
              value={algorithm}
              onChange={setAlgorithm}
            />
          )}

          <SegmentedControl
            label="Input Type"
            options={[
              { value: 'text', label: 'Text' },
              { value: 'file', label: 'File' },
            ]}
            value={mode}
            onChange={setMode}
          />

          <div className="flex flex-col gap-1.5">
            <label htmlFor="crypto-encrypt-passphrase" className="text-sm font-medium text-text-primary">
              Passphrase
            </label>
            <input
              id="crypto-encrypt-passphrase"
              type="password"
              value={passphrase}
              onChange={(e) => setPassphrase(e.target.value)}
              placeholder="Enter strong passphrase..."
              className="min-h-11 rounded-xl border border-border-default bg-surface-subtle px-3.5 font-mono text-sm text-text-primary focus:border-accent focus:outline-none"
            />
            {action === 'encrypt' && (
              <div
                role="note"
                className="flex items-start gap-2 rounded-xl border border-status-warning/40 bg-status-warning/10 px-3 py-2 text-xs leading-relaxed text-text-primary"
              >
                <AlertTriangle
                  className="mt-0.5 h-4 w-4 shrink-0 text-status-warning"
                  aria-hidden="true"
                />
                <span>
                  <strong className="font-semibold">Remember your passphrase:</strong> everything is
                  encrypted locally and never saved. Without this exact passphrase, your{' '}
                  {mode === 'file' ? 'file' : 'message'} cannot be decrypted or recovered later.
                </span>
              </div>
            )}
          </div>

          {mode === 'file' ? (
            <FileDropzone file={file} onFile={setFile} onClear={() => setFile(null)} />
          ) : (
            <TextWorkbench
              singlePane
              inputLabel={action === 'encrypt' ? 'Plaintext' : 'Armored Ciphertext'}
              inputValue={textInput}
              onInputChange={setTextInput}
              rows={6}
            />
          )}
        </OptionGroup>
      }
      outputPanel={
        <>
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          <ProgressOverlay visible={busy} progress={progress} />
          {result && (
            <ResultStatBar
              beforeBytes={Number(result.stats.inputBytes ?? 0)}
              afterBytes={result.bytes.byteLength}
              durationMs={durationMs}
              items={[{ label: 'Cipher', value: String(result.stats.algorithm ?? algorithm) }]}
            />
          )}
          {(result || textOutput) && (
            <>
              <TextWorkbench
                singlePane
                readOnlyInput
                inputLabel="Output Preview"
                inputValue={textOutput}
                downloadFilename={outFilename}
                rows={10}
              />
              <ActionBar
                copyValue={textOutput || null}
                binary={
                  result
                    ? { bytes: result.bytes, filename: outFilename, mimeType: result.mimeType }
                    : null
                }
              />
            </>
          )}
        </>
      }
    />
  );
}
