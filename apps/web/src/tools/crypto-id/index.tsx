import { RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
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

export function CryptoIdTool() {
  const { t } = useTranslation('tools-crypto');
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
      primaryLabel={t('cryptoId.regenerate')}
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
        <OptionGroup title={t('cryptoId.id.optionsTitle')}>
          <SegmentedControl label={t('cryptoId.id.format')} options={ID_MODE_OPTIONS} value={mode} onChange={setMode} />

          <SliderField
            label={t('cryptoId.count')}
            value={count}
            min={1}
            max={100}
            defaultValue={5}
            onChange={setCount}
          />

          {mode === 'nanoid' ? (
            <>
              <SliderField
                label={t('cryptoId.length')}
                value={nanoLen}
                min={4}
                max={64}
                defaultValue={21}
                unit="ch"
                onChange={setNanoLen}
              />
              <AdvancedAccordion title={t('cryptoId.id.customAlphabet')}>
                <input
                  type="text"
                  aria-label={t('cryptoId.id.customAlphabetLabel')}
                  value={nanoAlphabet}
                  onChange={(e) => setNanoAlphabet(e.target.value)}
                  placeholder={t('cryptoId.id.customAlphabetPlaceholder')}
                  className="min-h-11 rounded-xl border border-border-default bg-surface-card px-3 font-mono text-xs text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
                />
              </AdvancedAccordion>
            </>
          ) : (
            <ToggleField
              label={t('cryptoId.id.uppercase')}
              description={t('cryptoId.id.uppercaseDescription')}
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
              { label: t('cryptoId.id.format'), value: mode.toUpperCase() },
              { label: t('cryptoId.generated'), value: String(count) },
            ]}
          />
          <TextWorkbench
            singlePane
            readOnlyInput
            inputLabel={t('cryptoId.id.generatedIds')}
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
  const { t } = useTranslation('tools-crypto');
  const passwordModeOptions = [
    { value: 'password', label: t('cryptoId.password.modePassword') },
    { value: 'passphrase', label: t('cryptoId.password.modePassphrase') },
    { value: 'pin', label: 'PIN' },
  ] as const;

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

  const formatStrength = (strength: string) => {
    switch (strength) {
      case 'verystrong':
        return t('cryptoId.password.strengthVeryStrong');
      case 'strong':
        return t('cryptoId.password.strengthStrong');
      case 'fair':
        return t('cryptoId.password.strengthFair');
      case 'weak':
        return t('cryptoId.password.strengthWeak');
      default:
        return strength;
    }
  };

  const actionButtons = (
    <ActionBar
      verticalOnDesktop
      primaryLabel={t('cryptoId.regenerate')}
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
        <OptionGroup title={t('cryptoId.password.optionsTitle')}>
          <SegmentedControl
            label={t('cryptoId.password.type')}
            options={passwordModeOptions}
            value={mode}
            onChange={setMode}
          />

          <SliderField
            label={t('cryptoId.count')}
            value={count}
            min={1}
            max={100}
            defaultValue={5}
            onChange={setCount}
          />

          {mode === 'password' && (
            <>
              <SliderField
                label={t('cryptoId.length')}
                value={length}
                min={8}
                max={128}
                defaultValue={24}
                unit="ch"
                onChange={setLength}
              />
              <ToggleField label={t('cryptoId.password.symbols')} checked={pwSymbols} onChange={setPwSymbols} />
              <AdvancedAccordion title={t('cryptoId.password.characterClasses')}>
                <ToggleField label={t('cryptoId.password.uppercase')} checked={pwUpper} onChange={setPwUpper} />
                <ToggleField label={t('cryptoId.password.lowercase')} checked={pwLower} onChange={setPwLower} />
                <ToggleField label={t('cryptoId.password.digits')} checked={pwDigits} onChange={setPwDigits} />
                <ToggleField
                  label={t('cryptoId.password.excludeAmbiguous')}
                  description={t('cryptoId.password.excludeAmbiguousDescription')}
                  checked={excludeAmbiguous}
                  onChange={setExcludeAmbiguous}
                />
              </AdvancedAccordion>
            </>
          )}

          {mode === 'passphrase' && (
            <>
              <SliderField
                label={t('cryptoId.password.wordCount')}
                value={words}
                min={3}
                max={12}
                defaultValue={6}
                unit="w"
                onChange={setWords}
              />
              <ToggleField label={t('cryptoId.password.capitalizeWords')} checked={capitalize} onChange={setCapitalize} />
              <ToggleField
                label={t('cryptoId.password.appendNumber')}
                checked={includeNumber}
                onChange={setIncludeNumber}
              />
              <AdvancedAccordion title={t('cryptoId.password.separator')}>
                <input
                  type="text"
                  value={separator}
                  onChange={(e) => setSeparator(e.target.value)}
                  aria-label={t('cryptoId.password.separatorLabel')}
                  className="min-h-11 rounded-xl border border-border-default bg-surface-card px-3 font-mono text-sm text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
                />
              </AdvancedAccordion>
            </>
          )}

          {mode === 'pin' && (
            <SliderField
              label={t('cryptoId.password.pinLength')}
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
              { label: t('cryptoId.password.type'), value: mode.toUpperCase() },
              { label: t('cryptoId.generated'), value: String(count) },
              ...(entropyInfo
                ? [
                    { label: t('cryptoId.password.entropy'), value: t('cryptoId.password.entropyValue', { bits: entropyInfo.bits }) },
                    {
                      label: t('cryptoId.password.strength'),
                      value: formatStrength(entropyInfo.strength),
                      tone: strengthTone as 'success' | 'warning' | 'danger',
                    },
                  ]
                : []),
            ]}
          />
          <TextWorkbench
            singlePane
            readOnlyInput
            inputLabel={t('cryptoId.password.generatedSecrets')}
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
