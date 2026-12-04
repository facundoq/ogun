import { Check, Copy } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  ErrorBanner,
  OptionGroup,
  TextWorkbench,
  ToolShell,
} from '../../components/ui';
import { engines, type TextStats } from '../../engines';
import { copyText } from '../../platform';
import { getToolById } from '../../registry/tools';

const TOOL = getToolById('text-counter-case');

const CASE_LABELS: [string, string][] = [
  ['uppercase', 'UPPERCASE'],
  ['lowercase', 'lowercase'],
  ['titleCase', 'Title Case'],
  ['sentenceCase', 'Sentence case'],
  ['camelCase', 'camelCase'],
  ['pascalCase', 'PascalCase'],
  ['snakeCase', 'snake_case'],
  ['kebabCase', 'kebab-case'],
  ['constantCase', 'CONSTANT_CASE'],
  ['dotCase', 'dot.case'],
];

export default function TextCounterCaseTool() {
  const [text, setText] = useState('Ogun offline multitool — fast Rust WASM utilities!');
  const [stats, setStats] = useState<TextStats | null>(null);
  const [cases, setCases] = useState<Record<string, string>>({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    const timer = setTimeout(async () => {
      try {
        setError(null);
        const [st, allCases] = await Promise.all([
          engines.text.analyzeText(text),
          engines.text.convertAllCases(text),
        ]);
        setStats(st);
        setCases(allCases);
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

  const inputPanel = (
    <>
      <TextWorkbench
        singlePane
        inputLabel="Text Input"
        inputValue={text}
        onInputChange={setText}
        rows={8}
      />
      {stats && (
        <OptionGroup title="Live Unicode Metrics">
          <dl className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 font-mono text-xs tabular-nums">
            {[
              ['Words', stats.words],
              ['Characters', stats.characters],
              ['No Spaces', stats.charactersNoSpaces],
              ['Graphemes', stats.graphemes],
              ['Sentences', stats.sentences],
              ['Paragraphs', stats.paragraphs],
              ['Lines', stats.lines],
              ['Read Time', `${stats.readingTimeSeconds}s`],
              ['Speak Time', `${stats.speakingTimeSeconds}s`],
            ].map(([label, val]) => (
              <div
                key={String(label)}
                className="rounded-xl border border-border-default bg-surface-subtle p-2.5"
              >
                <dt className="text-text-muted">{label}</dt>
                <dd className="mt-0.5 text-sm font-semibold text-text-primary">{val}</dd>
              </div>
            ))}
          </dl>
        </OptionGroup>
      )}
    </>
  );

  const outputPanel = (
    <>
      <ErrorBanner error={error} onDismiss={() => setError(null)} />
      <OptionGroup title="Case Conversions">
        <div className="flex flex-col gap-2.5">
          {CASE_LABELS.map(([key, label]) => {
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
                    Copy
                  </button>
                </div>
                <p className="break-all font-mono text-xs text-text-primary">{val || '—'}</p>
              </div>
            );
          })}
        </div>
      </OptionGroup>
    </>
  );

  return (
    <ToolShell
      tool={TOOL}
      cliCommand={TOOL.cliTemplate()}
      inputPanel={inputPanel}
      outputPanel={outputPanel}
    />
  );
}
