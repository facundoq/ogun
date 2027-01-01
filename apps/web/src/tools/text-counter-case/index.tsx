import { Check, Copy } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ErrorBanner,
  OptionGroup,
  ResultStatBar,
  TextWorkbench,
  ToolShell,
} from '../../components/ui';
import { engines, type TextStats } from '../../engines';
import { copyText, useToolHandoff } from '../../platform';
import { getToolById } from '../../registry/tools';

const COUNTER_TOOL = getToolById('text-counter');
const CASE_TOOL = getToolById('text-case');

const CASE_KEYS = [
  'uppercase',
  'lowercase',
  'titleCase',
  'sentenceCase',
  'camelCase',
  'pascalCase',
  'snakeCase',
  'kebabCase',
  'constantCase',
  'dotCase',
] as const;

export function TextCounterTool() {
  const { t } = useTranslation('tools-text');
  const [text, setText] = useState('ogun offline multitool — fast Rust WASM utilities!');
  const [stats, setStats] = useState<TextStats | null>(null);
  const [error, setError] = useState<unknown>(null);

  useToolHandoff('text-counter', {
    onText: (incoming) => setText(incoming),
    onFiles: (files) => {
      if (files[0]) setText(new TextDecoder('utf-8', { fatal: false }).decode(files[0].bytes));
    },
  });

  useEffect(() => {
    const timer = setTimeout(async () => {
      try {
        setError(null);
        setStats(await engines.text.analyzeText(text));
      } catch (err) {
        setError(err);
      }
    }, 80);
    return () => clearTimeout(timer);
  }, [text]);

  return (
    <ToolShell
      tool={COUNTER_TOOL}
      cliCommand={COUNTER_TOOL.cliTemplate()}
      inputPanel={
        <TextWorkbench
          singlePane
          inputLabel={t('textCounterCase.textInput')}
          inputValue={text}
          onInputChange={setText}
          rows={10}
        />
      }
      outputPanel={
        <>
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          {stats && (
            <>
              <ResultStatBar
                items={[
                  { label: t('textCounterCase.words'), value: String(stats.words), tone: 'success' },
                  { label: t('textCounterCase.characters'), value: String(stats.characters) },
                  {
                    label: t('textCounterCase.readTime'),
                    value: t('textCounterCase.secondsShort', { value: stats.readingTimeSeconds }),
                  },
                ]}
              />
              <OptionGroup title={t('textCounterCase.liveUnicodeMetrics')}>
                <dl className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 font-mono text-xs tabular-nums">
                  {[
                    ['words', t('textCounterCase.words'), stats.words],
                    ['characters', t('textCounterCase.characters'), stats.characters],
                    ['noSpaces', t('textCounterCase.noSpaces'), stats.charactersNoSpaces],
                    ['graphemes', t('textCounterCase.graphemes'), stats.graphemes],
                    ['sentences', t('textCounterCase.sentences'), stats.sentences],
                    ['paragraphs', t('textCounterCase.paragraphs'), stats.paragraphs],
                    ['lines', t('textCounterCase.lines'), stats.lines],
                    [
                      'readTime',
                      t('textCounterCase.readTime'),
                      t('textCounterCase.secondsShort', { value: stats.readingTimeSeconds }),
                    ],
                    [
                      'speakTime',
                      t('textCounterCase.speakTime'),
                      t('textCounterCase.secondsShort', { value: stats.speakingTimeSeconds }),
                    ],
                  ].map(([id, label, val]) => (
                    <div
                      key={String(id)}
                      className="rounded-xl border border-border-default bg-surface-subtle p-2.5"
                    >
                      <dt className="text-text-muted">{label}</dt>
                      <dd className="mt-0.5 text-sm font-semibold text-text-primary">{val}</dd>
                    </div>
                  ))}
                </dl>
              </OptionGroup>
            </>
          )}
        </>
      }
    />
  );
}

export function TextCaseTool() {
  const { t } = useTranslation('tools-text');
  const [text, setText] = useState('ogun offline multitool — fast Rust WASM utilities!');
  const [cases, setCases] = useState<Record<string, string>>({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);

  useToolHandoff('text-case', {
    onText: (incoming) => setText(incoming),
    onFiles: (files) => {
      if (files[0]) setText(new TextDecoder('utf-8', { fatal: false }).decode(files[0].bytes));
    },
  });

  useEffect(() => {
    const timer = setTimeout(async () => {
      try {
        setError(null);
        setCases(await engines.text.convertAllCases(text));
      } catch (err) {
        setError(err);
      }
    }, 80);
    return () => clearTimeout(timer);
  }, [text]);

  const handleCopy = async (k: string, val: string) => {
    if (await copyText(val)) {
      setCopiedKey(k);
      setTimeout(() => setCopiedKey(null), 1500);
    }
  };

  return (
    <ToolShell
      tool={CASE_TOOL}
      cliCommand={CASE_TOOL.cliTemplate()}
      inputPanel={
        <TextWorkbench
          singlePane
          inputLabel={t('textCounterCase.textInput')}
          inputValue={text}
          onInputChange={setText}
          rows={10}
        />
      }
      outputPanel={
        <>
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          <OptionGroup title={t('textCounterCase.caseConversions')}>
            <div className="flex flex-col gap-2.5">
              {CASE_KEYS.map((key) => {
                const label = t(`textCounterCase.cases.${key}`);
                const val = cases[key] ?? '';
                return (
                  <div
                    key={key}
                    className="rounded-xl border border-border-default bg-surface-subtle/60 p-3"
                  >
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-accent">{label}</span>
                      <button
                        type="button"
                        onClick={() => void handleCopy(key, val)}
                        className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-border-default bg-surface-card px-2.5 text-xs font-medium text-text-primary hover:border-border-strong"
                      >
                        {copiedKey === key ? (
                          <Check className="h-3.5 w-3.5 text-status-success" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        {t('textCounterCase.copy')}
                      </button>
                    </div>
                    <p className="break-all font-mono text-xs text-text-primary">{val || '—'}</p>
                  </div>
                );
              })}
            </div>
          </OptionGroup>
        </>
      }
    />
  );
}

export default TextCounterTool;
