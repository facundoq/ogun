import { RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import {
  ActionBar,
  AdvancedAccordion,
  ErrorBanner,
  OptionGroup,
  ResultStatBar,
  SegmentedControl,
  SliderField,
  TextWorkbench,
  ToggleField,
  ToolShell,
} from '../../components/ui';
import { engines, type IdFormat } from '../../engines';
import { getToolById } from '../../registry/tools';

const ID_TOOL = getToolById('crypto-id');
const PASSWORD_TOOL = getToolById('crypto-password');

const ID_MODE_OPTIONS = [
  { value: 'uuidv4', label: 'UUID v4' },
  { value: 'uuidv7', label: 'UUID v7' },
  { value: 'ulid', label: 'ULID' },
  { value: 'nanoid', label: 'NanoID' },
] as const;

const PASSWORD_MODE_OPTIONS = [
  { value: 'password', label: 'Password' },
  { value: 'passphrase', label: 'Passphrase' },
  { value: 'pin', label: 'PIN' },
] as const;

export function CryptoIdTool() {
  const [mode, setMode] = useState<IdFormat>('uuidv7');
  const [count, setCount] = useState(5);
  const [uppercase, setUppercase] = useState(false);
  const [nanoLen, setNanoLen] = useState(21);
  const [nanoAlphabet, setNanoAlphabet] = useState('');

  const [output, setOutput] = useState('');
  const [durationMs, setDurationMs] = useState<number | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const generate = useCallback(async () => {
    setBusy(true);
    setError(null);
    const start = performance.now();
    try {
      const ids = await engines.crypto.generateIds({
        format: mode,
        count,
        uppercase,
        length: mode === 'nanoid' ? nanoLen : undefined,
        alphabet: mode === 'nanoid' && nanoAlphabet.trim() ? nanoAlphabet.trim() : undefined,
      });
      setOutput(ids.join('\n'));
      setDurationMs(performance.now() - start);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }, [mode, count, uppercase, nanoLen, nanoAlphabet]);

  useEffect(() => {
    void generate();
  }, [generate]);

  const actionButtons = (
    <ActionBar
      verticalOnDesktop
      primaryLabel="Regenerate"
      primaryIcon={<RefreshCw className="h-4 w-4" />}
      onPrimary={() => void generate()}
      primaryBusy={busy}
      copyValue={output}
    />
  );

  return (
    <ToolShell
      tool={ID_TOOL}
      cliCommand={ID_TOOL.cliTemplate({ mode, count, length: nanoLen })}
      inputPanel={
        <OptionGroup title="ID Generator Options">
          <SegmentedControl label="Format" options={ID_MODE_OPTIONS} value={mode} onChange={setMode} />

          <SliderField
            label="Count"
            value={count}
            min={1}
            max={100}
            defaultValue={5}
            onChange={setCount}
          />

          {mode === 'nanoid' ? (
            <>
              <SliderField
                label="Length"
                value={nanoLen}
                min={4}
                max={64}
                defaultValue={21}
                unit="ch"
                onChange={setNanoLen}
              />
              <AdvancedAccordion title="Custom Alphabet">
                <input
                  type="text"
                  aria-label="Custom NanoID alphabet"
                  value={nanoAlphabet}
                  onChange={(e) => setNanoAlphabet(e.target.value)}
                  placeholder="Default URL-safe 64-char alphabet"
                  className="min-h-11 rounded-xl border border-border-default bg-surface-card px-3 font-mono text-xs text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
                />
              </AdvancedAccordion>
            </>
          ) : (
            <ToggleField
              label="Uppercase output"
              description="Render hex / Base32 letters in uppercase"
              checked={uppercase}
              onChange={setUppercase}
            />
          )}

        </OptionGroup>
      }
      outputPanel={
        <>
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          <ResultStatBar
            durationMs={durationMs}
            items={[
              { label: 'Format', value: mode.toUpperCase() },
              { label: 'Generated', value: String(count) },
            ]}
          />
          <TextWorkbench
            singlePane
            readOnlyInput
            inputLabel="Generated IDs"
            inputValue={output}
            downloadFilename={`${mode}.txt`}
            rows={10}
          />
        </>
      }
      actionBar={actionButtons}
    />
  );
}

export function CryptoPasswordTool() {
  const [mode, setMode] = useState<'password' | 'passphrase' | 'pin'>('password');
  const [count, setCount] = useState(5);

  const [length, setLength] = useState(24);
  const [pwUpper, setPwUpper] = useState(true);
  const [pwLower, setPwLower] = useState(true);
  const [pwDigits, setPwDigits] = useState(true);
  const [pwSymbols, setPwSymbols] = useState(true);
  const [excludeAmbiguous, setExcludeAmbiguous] = useState(false);

  const [words, setWords] = useState(6);
  const [separator, setSeparator] = useState('-');
  const [capitalize, setCapitalize] = useState(false);
  const [includeNumber, setIncludeNumber] = useState(true);

  const [pinLen, setPinLen] = useState(6);

  const [output, setOutput] = useState('');
  const [entropyInfo, setEntropyInfo] = useState<{ bits: number; strength: string } | null>(null);
  const [durationMs, setDurationMs] = useState<number | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const generate = useCallback(async () => {
    setBusy(true);
    setError(null);
    const start = performance.now();
    try {
      if (mode === 'password') {
        const res = await engines.crypto.generatePasswords({
          length,
          uppercase: pwUpper,
          lowercase: pwLower,
          digits: pwDigits,
          symbols: pwSymbols,
          excludeAmbiguous,
          count,
        });
        setOutput(res.passwords.join('\n'));
        setEntropyInfo({ bits: res.entropyBits, strength: res.strength });
      } else if (mode === 'passphrase') {
        const res = await engines.crypto.generatePassphrases({
          words,
          separator,
          capitalize,
          includeNumber,
          count,
        });
        setOutput(res.passphrases.join('\n'));
        setEntropyInfo({ bits: res.entropyBits, strength: res.strength });
      } else {
        const pins = await engines.crypto.generatePins(pinLen, count);
        setOutput(pins.join('\n'));
        setEntropyInfo({ bits: Math.round(pinLen * Math.log2(10) * 10) / 10, strength: 'fair' });
      }
      setDurationMs(performance.now() - start);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }, [
    mode,
    count,
    length,
    pwUpper,
    pwLower,
    pwDigits,
    pwSymbols,
    excludeAmbiguous,
    words,
    separator,
    capitalize,
    includeNumber,
    pinLen,
  ]);

  useEffect(() => {
    void generate();
  }, [generate]);

  const strengthTone =
    entropyInfo?.strength === 'verystrong' || entropyInfo?.strength === 'strong'
      ? 'success'
      : entropyInfo?.strength === 'fair'
        ? 'warning'
        : 'danger';

  const actionButtons = (
    <ActionBar
      verticalOnDesktop
      primaryLabel="Regenerate"
      primaryIcon={<RefreshCw className="h-4 w-4" />}
      onPrimary={() => void generate()}
      primaryBusy={busy}
      copyValue={output}
    />
  );

  return (
    <ToolShell
      tool={PASSWORD_TOOL}
      cliCommand={PASSWORD_TOOL.cliTemplate({
        mode,
        count,
        length: mode === 'pin' ? pinLen : length,
        words,
      })}
      inputPanel={
        <OptionGroup title="Secret Generator Options">
          <SegmentedControl
            label="Type"
            options={PASSWORD_MODE_OPTIONS}
            value={mode}
            onChange={setMode}
          />

          <SliderField
            label="Count"
            value={count}
            min={1}
            max={100}
            defaultValue={5}
            onChange={setCount}
          />

          {mode === 'password' && (
            <>
              <SliderField
                label="Length"
                value={length}
                min={8}
                max={128}
                defaultValue={24}
                unit="ch"
                onChange={setLength}
              />
              <ToggleField label="Symbols (!@#$...)" checked={pwSymbols} onChange={setPwSymbols} />
              <AdvancedAccordion title="Character Classes">
                <ToggleField label="Uppercase (A–Z)" checked={pwUpper} onChange={setPwUpper} />
                <ToggleField label="Lowercase (a–z)" checked={pwLower} onChange={setPwLower} />
                <ToggleField label="Digits (0–9)" checked={pwDigits} onChange={setPwDigits} />
                <ToggleField
                  label="Exclude ambiguous"
                  description="Removes I, l, 1, O, 0, o"
                  checked={excludeAmbiguous}
                  onChange={setExcludeAmbiguous}
                />
              </AdvancedAccordion>
            </>
          )}

          {mode === 'passphrase' && (
            <>
              <SliderField
                label="Word Count"
                value={words}
                min={3}
                max={12}
                defaultValue={6}
                unit="w"
                onChange={setWords}
              />
              <ToggleField label="Capitalize words" checked={capitalize} onChange={setCapitalize} />
              <ToggleField
                label="Append 2-digit number"
                checked={includeNumber}
                onChange={setIncludeNumber}
              />
              <AdvancedAccordion title="Separator">
                <input
                  type="text"
                  value={separator}
                  onChange={(e) => setSeparator(e.target.value)}
                  aria-label="Word separator"
                  className="min-h-11 rounded-xl border border-border-default bg-surface-card px-3 font-mono text-sm text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
                />
              </AdvancedAccordion>
            </>
          )}

          {mode === 'pin' && (
            <SliderField
              label="PIN Length"
              value={pinLen}
              min={4}
              max={16}
              defaultValue={6}
              unit="d"
              onChange={setPinLen}
            />
          )}

        </OptionGroup>
      }
      outputPanel={
        <>
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          <ResultStatBar
            durationMs={durationMs}
            items={[
              { label: 'Type', value: mode.toUpperCase() },
              { label: 'Generated', value: String(count) },
              ...(entropyInfo
                ? [
                    { label: 'Entropy', value: `${entropyInfo.bits} bits` },
                    {
                      label: 'Strength',
                      value: entropyInfo.strength.replace('verystrong', 'Very Strong'),
                      tone: strengthTone as 'success' | 'warning' | 'danger',
                    },
                  ]
                : []),
            ]}
          />
          <TextWorkbench
            singlePane
            readOnlyInput
            inputLabel="Generated Secrets"
            inputValue={output}
            downloadFilename={`${mode}.txt`}
            rows={10}
          />
        </>
      }
      actionBar={actionButtons}
    />
  );
}

export default CryptoIdTool;
