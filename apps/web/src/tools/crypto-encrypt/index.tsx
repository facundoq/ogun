import { Lock, Unlock } from 'lucide-react';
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
import {
  engines,
  type BinaryResult,
  type EncryptionAlgorithm,
  type ToolProgress,
} from '../../engines';
import { getToolById } from '../../registry/tools';

const TOOL = getToolById('crypto-encrypt');

export default function CryptoEncryptTool() {
  const [action, setAction] = useState<'encrypt' | 'decrypt'>('encrypt');
  const [algorithm, setAlgorithm] = useState<EncryptionAlgorithm>('age-armor');
  const [mode, setMode] = useState<'text' | 'file'>('text');
  const [passphrase, setPassphrase] = useState('');
  const [textInput, setTextInput] = useState('Secret local note — encrypted in-browser with Age.');
  const [file, setFile] = useState<LoadedFile | null>(null);

  const [result, setResult] = useState<BinaryResult | null>(null);
  const [textOutput, setTextOutput] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<ToolProgress | null>(null);
  const [durationMs, setDurationMs] = useState<number | undefined>(undefined);
  const [error, setError] = useState<unknown>(null);

  const handleRun = async () => {
    setBusy(true);
    setError(null);
    const start = performance.now();
    try {
      const bytes =
        mode === 'file' ? file?.bytes : new TextEncoder().encode(textInput);
      if (!bytes || bytes.byteLength === 0) {
        throw new Error('Provide text or select a file first.');
      }
      const out =
        action === 'encrypt'
          ? await engines.crypto.encryptBytes(bytes, passphrase, algorithm, {
              onProgress: setProgress,
            })
          : await engines.crypto.decryptBytes(bytes, passphrase, {
              onProgress: setProgress,
            });
      setResult(out);
      setTextOutput(new TextDecoder('utf-8', { fatal: false }).decode(out.bytes));
      setDurationMs(performance.now() - start);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  const outFilename =
    action === 'encrypt'
      ? `${file?.name ?? 'secret'}.${result?.suggestedExt ?? 'age'}`
      : (file?.name ?? 'decrypted.bin').replace(/\.(age|asc|enc)$/i, '') || 'decrypted.bin';

  const actions = (
    <ActionBar
      primaryLabel={action === 'encrypt' ? 'Encrypt Locally' : 'Decrypt Locally'}
      primaryIcon={action === 'encrypt' ? <Lock className="h-4 w-4" /> : <Unlock className="h-4 w-4" />}
      onPrimary={() => void handleRun()}
      primaryDisabled={!passphrase || (mode === 'file' && !file)}
      primaryBusy={busy}
      copyValue={textOutput || null}
      binary={
        result ? { bytes: result.bytes, filename: outFilename, mimeType: result.mimeType } : null
      }
    />
  );

  const inputPanel = (
    <OptionGroup title="Encryption Options">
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
        <label className="text-sm font-medium text-text-primary">Passphrase</label>
        <input
          type="password"
          value={passphrase}
          onChange={(e) => setPassphrase(e.target.value)}
          placeholder="Enter strong passphrase..."
          className="min-h-11 rounded-xl border border-border-default bg-surface-subtle px-3.5 font-mono text-sm text-text-primary focus:border-accent focus:outline-none"
        />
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

      <div className="hidden lg:block">{actions}</div>
    </OptionGroup>
  );

  const outputPanel = (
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
      <TextWorkbench
        singlePane
        readOnlyInput
        inputLabel="Output Preview"
        inputValue={textOutput}
        downloadFilename={outFilename}
        rows={10}
      />
    </>
  );

  return (
    <ToolShell
      tool={TOOL}
      cliCommand={TOOL.cliTemplate({ action, algorithm })}
      inputPanel={inputPanel}
      outputPanel={outputPanel}
      mobileActionBar={actions}
    />
  );
}
