import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ErrorBanner,
  OptionGroup,
  ResultStatBar,
  SliderField,
  ToolShell,
} from '../../components/ui';
import { engines, type CronResult } from '../../engines';
import { useToolHandoff } from '../../platform';
import { getToolById } from '../../registry/tools';

const TOOL = getToolById('text-cron');

const PRESETS = [
  { key: 'every5m', expr: '*/5 * * * *' },
  { key: 'hourly', expr: '0 * * * *' },
  { key: 'daily0900', expr: '0 9 * * *' },
  { key: 'weekdays0830', expr: '30 8 * * 1-5' },
  { key: 'monthly1st', expr: '0 0 1 * *' },
] as const;

export default function TextCronTool() {
  const { t } = useTranslation('tools-text');
  const [expr, setExpr] = useState('*/15 * * * *');
  const [count, setCount] = useState(8);
  const [res, setRes] = useState<CronResult | null>(null);
  const [error, setError] = useState<unknown>(null);

  useToolHandoff('text-cron', {
    onText: (incoming) => setExpr(incoming.trim()),
  });

  useEffect(() => {
    const timer = setTimeout(async () => {
      try {
        setError(null);
        setRes(await engines.text.inspectCron(expr, count));
      } catch (err) {
        setRes(null);
        setError(err);
      }
    }, 100);
    return () => clearTimeout(timer);
  }, [expr, count]);

  const inputPanel = (
    <OptionGroup title={t('textCron.cronExpression')}>
      <input
        type="text"
        aria-label={t('textCron.cronExpressionAriaLabel')}
        value={expr}
        onChange={(e) => setExpr(e.target.value)}
        placeholder={t('textCron.cronPlaceholder')}
        spellCheck={false}
        className="min-h-12 w-full rounded-xl border border-border-default bg-surface-subtle px-4 font-mono text-base font-semibold text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
      />
      <div className="flex flex-wrap gap-2">
        {PRESETS.map((p) => (
          <button
            key={p.expr}
            type="button"
            onClick={() => setExpr(p.expr)}
            className="min-h-9 rounded-full border border-border-default bg-surface-subtle px-3 text-xs font-medium text-text-primary hover:border-accent"
          >
            {t(`textCron.presets.${p.key}`)}
          </button>
        ))}
      </div>
      <SliderField
        label={t('textCron.upcomingExecutions')}
        value={count}
        min={1}
        max={25}
        defaultValue={8}
        onChange={setCount}
      />
    </OptionGroup>
  );

  const outputPanel = (
    <>
      <ErrorBanner error={error} onDismiss={() => setError(null)} />
      {res && (
        <>
          <ResultStatBar
            items={[{ label: t('textCron.schedule'), value: res.description, tone: 'success' }]}
          />
          <OptionGroup title={t('textCron.nextExecutionTimestamps')}>
            <ol className="flex flex-col gap-1.5 font-mono text-xs tabular-nums">
              {res.nextRuns.map((ts, i) => (
                <li
                  key={ts}
                  className="flex items-center justify-between rounded-xl border border-border-default bg-surface-subtle px-3.5 py-2"
                >
                  <span className="text-text-muted">#{i + 1}</span>
                  <span className="font-medium text-text-primary">{ts}</span>
                </li>
              ))}
            </ol>
          </OptionGroup>
        </>
      )}
    </>
  );

  return (
    <ToolShell
      tool={TOOL}
      cliCommand={TOOL.cliTemplate({ expr, count })}
      inputPanel={inputPanel}
      outputPanel={outputPanel}
    />
  );
}
