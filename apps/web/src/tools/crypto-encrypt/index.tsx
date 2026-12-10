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
import { useToolHandoff } from '../../platform';
import { getToolById } from '../../registry/tools';

const TOOL = getToolById('crypto-encrypt');
const AUTO_RUN_MAX_BYTES = 2 * 1024 * 1024;

type CipherFamily =
  | 'age'
  | 'aes256gcm'
  | 'xchacha20poly1305'
  | 'chacha20poly1305'
  | 'openssl-aes256cbc';

type OutputFormat = 'ascii' | 'binary';

const CIPHER_OPTIONS = [
  { value: 'age', label: 'Age' },
  { value: 'aes256gcm', label: 'AES-256-GCM' },
  { value: 'xchacha20poly1305', label: 'XChaCha20-Poly1305' },
  { value: 'chacha20poly1305', label: 'ChaCha20-Poly1305' },
  { value: 'openssl-aes256cbc', label: 'OpenSSL AES-256-CBC' },
] as const;

const CIPHER_HINTS: Record<CipherFamily, string> = {
  age: 'Standard age format — compatible with the age CLI.',
  aes256gcm: 'Authenticated AES-256-GCM cipher with PBKDF2-SHA256 key derivation.',
  xchacha20poly1305: 'Modern authenticated cipher with 192-bit nonce, fast in software.',
  chacha20poly1305: 'RFC 8439 authenticated cipher used in TLS 1.3 and WireGuard.',
  'openssl-aes256cbc':
    'Compatible with openssl enc -d -aes-256-cbc -pbkdf2 (unauthenticated CBC; prefer Age/AEAD unless OpenSSL compatibility is needed).',
};

function resolveAlgorithm(cipher: CipherFamily, format: OutputFormat): EncryptionAlgorithm {
  const ascii = format === 'ascii';
  switch (cipher) {
    case 'age':
      return ascii ? 'age-armor' : 'age';
    case 'aes256gcm':
      return ascii ? 'aes256gcm-armor' : 'aes256gcm';
    case 'xchacha20poly1305':
      return ascii ? 'xchacha20poly1305-armor' : 'xchacha20poly1305';
    case 'chacha20poly1305':
      return ascii ? 'chacha20poly1305-armor' : 'chacha20poly1305';
    case 'openssl-aes256cbc':
      return ascii ? 'openssl-aes256cbc-base64' : 'openssl-aes256cbc';
  }
}

export default function CryptoEncryptTool() {
  const [action, setAction] = useState<'encrypt' | 'decrypt'>('encrypt');
  const [cipher, setCipher] = useState<CipherFamily>('age');
  const [outputFormat, setOutputFormat] = useState<OutputFormat>('ascii');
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

  useToolHandoff('crypto-encrypt', {
    onText: (incoming) => {
      setMode('text');
      setTextInput(incoming);
      if (
        incoming.trim().startsWith('-----BEGIN AGE ENCRYPTED FILE-----') ||
        incoming.trim().startsWith('U2FsdGVkX1')
      ) {
        setAction('decrypt');
      }
    },
    onFiles: (files) => {
      if (files[0]) {
        setMode('file');
        setOutputFormat('binary');
        setFile(files[0]);
        const ext = files[0].name.split('.').pop()?.toLowerCase() ?? '';
        if (['age', 'enc', 'xchacha20', 'chacha20', 'openssl'].includes(ext)) {
          setAction('decrypt');
        }
      }
    },
  });

  const algorithm = resolveAlgorithm(cipher, outputFormat);
  const isLargeFile = mode === 'file' && Boolean(file && file.size > AUTO_RUN_MAX_BYTES);

  const handleModeChange = (nextMode: 'text' | 'file') => {
    setMode(nextMode);
    setOutputFormat(nextMode === 'file' ? 'binary' : 'ascii');
  };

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

  // Auto-run live for text & small files (debounced; slightly wider for Age scrypt)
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
    const delayMs = cipher !== 'age' && action === 'encrypt' ? 220 : 400;
    const timer = setTimeout(() => {
      void execute(id);
    }, delayMs);
    return () => clearTimeout(timer);
  }, [execute, isLargeFile, passphrase, cipher, action]);

  const outFilename =
    action === 'encrypt'
      ? `${file?.name ?? 'secret'}.${result?.suggestedExt ?? 'age'}`
      : (file?.name ?? 'decrypted.bin').replace(/\.(age|asc|enc|b64)$/i, '') || 'decrypted.bin';

  const isBinaryEncryptedOutput = action === 'encrypt' && outputFormat === 'binary';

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
      cliCommand={TOOL.cliTemplate({
        action,
        algorithm,
        ext: result?.suggestedExt ?? (outputFormat === 'ascii' ? 'asc' : 'enc'),
      })}
      actionBar={largeFileActions}
      inputPanel={
        <OptionGroup
          title="Encryption Options"
          description={
            isLargeFile
              ? 'Large file detected (>2 MB) — click the button between input and output when ready.'
              : action === 'decrypt'
                ? 'Automatically detects Age, AES-256-GCM, XChaCha20-Poly1305, ChaCha20-Poly1305, and OpenSSL AES-256-CBC (binary or ASCII/Base64).'
                : 'Runs live automatically once a passphrase is entered.'
          }
          info={
            <div className="space-y-1.5">
              <p>
                <strong>Age</strong> uses scrypt + ChaCha20-Poly1305 and interoperates directly with
                the <code>age</code> CLI.
              </p>
              <p>
                <strong>AES-256-GCM</strong>, <strong>XChaCha20-Poly1305</strong>, and{' '}
                <strong>ChaCha20-Poly1305</strong> derive 256-bit keys via PBKDF2-HMAC-SHA256
                (100,000 iterations) with a random 128-bit salt and authenticated encryption tags.
              </p>
              <p>
                <strong>OpenSSL AES-256-CBC</strong> matches{' '}
                <code>openssl enc -aes-256-cbc -pbkdf2 -salt</code> (add <code>-a</code> for Base64
                ASCII). CBC is unauthenticated; prefer Age or an AEAD cipher unless OpenSSL
                interoperability is needed.
              </p>
            </div>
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
            <>
              <div className="flex flex-col gap-1.5">
                <SegmentedControl
                  label="Cipher"
                  options={CIPHER_OPTIONS}
                  value={cipher}
                  onChange={setCipher}
                />
                <p className="text-xs text-text-muted">{CIPHER_HINTS[cipher]}</p>
              </div>

              <SegmentedControl
                label="Output Format"
                options={[
                  { value: 'ascii', label: 'ASCII Text' },
                  { value: 'binary', label: 'Binary' },
                ]}
                value={outputFormat}
                onChange={setOutputFormat}
              />
            </>
          )}

          <SegmentedControl
            label="Input Type"
            options={[
              { value: 'text', label: 'Text' },
              { value: 'file', label: 'File' },
            ]}
            value={mode}
            onChange={handleModeChange}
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
              className="min-h-11 rounded-xl border border-border-default bg-surface-subtle px-3.5 font-mono text-sm text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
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
              inputLabel={action === 'encrypt' ? 'Plaintext' : 'Encrypted Text'}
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
              {isBinaryEncryptedOutput ? (
                <div className="rounded-2xl border border-border-default bg-surface-card p-5 text-sm text-text-muted">
                  <p className="font-medium text-text-primary">Encrypted binary output ready</p>
                  <p className="mt-1 text-xs">
                    Save <code className="font-mono text-text-primary">{outFilename}</code> below,
                    or switch Output Format to <strong>ASCII Text</strong> for a copy-pasteable
                    block.
                  </p>
                </div>
              ) : (
                <TextWorkbench
                  singlePane
                  readOnlyInput
                  inputLabel="Output Preview"
                  inputValue={textOutput}
                  downloadFilename={outFilename}
                  rows={10}
                />
              )}
              <ActionBar
                copyValue={isBinaryEncryptedOutput ? null : textOutput || null}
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
