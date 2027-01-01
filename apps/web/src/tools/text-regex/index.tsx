import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ErrorBanner,
  OptionGroup,
  ResultStatBar,
  SegmentedControl,
  TextWorkbench,
  ToolShell,
} from '../../components/ui';
import { engines, type RegexResult } from '../../engines';
import { getToolById } from '../../registry/tools';

const TOOL = getToolById('text-regex');

export default function TextRegexTool() {
  const { t } = useTranslation('tools-text');
  const [engineMode, setEngineMode] = useState<'rust' | 'js'>('rust');
  const [pattern, setPattern] = useState('(?P<user>[a-zA-Z0-9._%+-]+)@(?P<domain>[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,})');
  const [flags, setFlags] = useState('gi');
  const [text, setText] = useState('Reach us at ada@ogun.dev or alan.turing@example.org.');
  const [replacement, setReplacement] = useState('');
  const [res, setRes] = useState<RegexResult | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        if (cancelled) return;
        setError(null);
        if (engineMode === 'rust') {
          const r = await engines.text.testRegex(
            pattern,
            flags,
            text,
            replacement.length > 0 ? replacement : undefined,
          );
          if (!cancelled) setRes(r);
        } else {
          if (pattern.length > 1000 || text.length > 200_000) {
            throw new Error(t('textRegex.jsSafetyLimitError'));
          }
          const rawFlags = flags.trim();
          if (/[^dgimsuvy]/.test(rawFlags)) {
            throw new Error(t('textRegex.jsInvalidFlagsError', { flags: rawFlags }));
          }
          const uniqueFlags = Array.from(new Set(rawFlags.split('')));
          if (!uniqueFlags.includes('g')) uniqueFlags.push('g');
          const cleanFlags = uniqueFlags.join('');
          const jsPattern = pattern.replace(/\(\?P</g, '(?<');
          const re = new RegExp(jsPattern, cleanFlags);
          const MAX_JS_MATCHES = 1000;
          let truncated = false;
          const matches: RegexResult['matches'] = [];
          for (const m of text.matchAll(re)) {
            const captures = [];
            for (let i = 1; i < m.length; i++) {
              if (m[i] !== undefined) {
                captures.push({
                  index: i,
                  name: null,
                  value: m[i],
                  start: m.index ?? 0,
                  end: (m.index ?? 0) + m[i].length,
                });
              }
            }
            matches.push({
              value: m[0],
              start: m.index ?? 0,
              end: (m.index ?? 0) + m[0].length,
              captures,
            });
            if (matches.length >= MAX_JS_MATCHES) {
              truncated = true;
              break;
            }
          }
          if (!cancelled) {
            setRes({
              matchCount: matches.length,
              matches,
              replaced: replacement.length > 0 ? text.replace(re, replacement) : null,
              explanation: [
                t('textRegex.jsEngineExplanation'),
                ...(truncated ? [t('textRegex.jsTruncatedNotice', { max: MAX_JS_MATCHES })] : []),
              ],
            });
          }
        }
      } catch (err) {
        if (!cancelled) setError(err);
      }
    }, 100);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [engineMode, pattern, flags, text, replacement, t]);

  const inputPanel = (
    <OptionGroup title={t('textRegex.patternAndInput')}>
      <SegmentedControl
        label={t('textRegex.regexEngine')}
        options={[
          { value: 'rust', label: t('textRegex.engineRust') },
          { value: 'js', label: t('textRegex.engineJs') },
        ]}
        value={engineMode}
        onChange={setEngineMode}
      />
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
        <input
          type="text"
          aria-label={t('textRegex.patternAriaLabel')}
          value={pattern}
          onChange={(e) => setPattern(e.target.value)}
          placeholder={t('textRegex.patternPlaceholder')}
          spellCheck={false}
          className="sm:col-span-3 min-h-11 rounded-xl border border-border-default bg-surface-subtle px-3.5 font-mono text-xs text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
        />
        <input
          type="text"
          aria-label={t('textRegex.flagsAriaLabel')}
          value={flags}
          onChange={(e) => setFlags(e.target.value)}
          placeholder={t('textRegex.flagsPlaceholder')}
          spellCheck={false}
          className="min-h-11 rounded-xl border border-border-default bg-surface-subtle px-3.5 font-mono text-xs text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
        />
      </div>
      <input
        type="text"
        aria-label={t('textRegex.replacementAriaLabel')}
        value={replacement}
        onChange={(e) => setReplacement(e.target.value)}
        placeholder={t('textRegex.replacementPlaceholder')}
        spellCheck={false}
        className="min-h-11 rounded-xl border border-border-default bg-surface-subtle px-3.5 font-mono text-xs text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
      />
      <TextWorkbench
        singlePane
        inputLabel={t('textRegex.testString')}
        inputValue={text}
        onInputChange={setText}
        rows={6}
      />
    </OptionGroup>
  );

  const outputPanel = (
    <>
      <ErrorBanner error={error} onDismiss={() => setError(null)} />
      {res && (
        <>
          <ResultStatBar
            items={[
              {
                label: t('textRegex.matches'),
                value: String(res.matchCount),
                tone: res.matchCount > 0 ? 'success' : 'default',
              },
              { label: t('textRegex.engine'), value: engineMode.toUpperCase() },
            ]}
          />
          {res.replaced !== null && (
            <TextWorkbench
              singlePane
              readOnlyInput
              inputLabel={t('textRegex.replacementPreview')}
              inputValue={res.replaced}
              rows={4}
            />
          )}
          <OptionGroup title={t('textRegex.matchesAndCaptures')}>
            {res.matches.length === 0 ? (
              <p className="text-xs text-text-muted">{t('textRegex.noMatches')}</p>
            ) : (
              <div className="flex flex-col gap-2 font-mono text-xs">
                {res.matches.map((m, i) => (
                  <div key={i} className="rounded-xl border border-border-default bg-surface-subtle p-2.5">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-accent">{m.value}</span>
                      <span className="text-text-muted tabular-nums">
                        [{m.start}..{m.end}]
                      </span>
                    </div>
                    {m.captures.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {m.captures.map((c) => (
                          <span
                            key={c.index}
                            className="rounded-md border border-border-default bg-surface-card px-2 py-0.5 text-[11px]"
                          >
                            {c.name ?? `#${c.index}`}: {c.value}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </OptionGroup>
          <OptionGroup title={t('textRegex.astBreakdown')}>
            <ul className="flex flex-col gap-1 font-mono text-xs text-text-muted">
              {res.explanation.slice(0, 20).map((line, i) => (
                <li key={i}>• {line}</li>
              ))}
            </ul>
          </OptionGroup>
        </>
      )}
    </>
  );

  return (
    <ToolShell
      tool={TOOL}
      cliCommand={TOOL.cliTemplate({ pattern, flags })}
      inputPanel={inputPanel}
      outputPanel={outputPanel}
    />
  );
}
