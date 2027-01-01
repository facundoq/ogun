import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActionBar,
  ErrorBanner,
  OptionGroup,
  ResultStatBar,
  SegmentedControl,
  TextWorkbench,
  ToolShell,
} from '../../components/ui';
import { engines, type DiffResult } from '../../engines';
import { useToolHandoff } from '../../platform';
import { getToolById } from '../../registry/tools';

const TOOL = getToolById('text-diff');

export default function TextDiffTool() {
  const { t } = useTranslation('tools-text');
  const [left, setLeft] = useState('alpha\nbeta\ngamma\ndelta\n');
  const [right, setRight] = useState('alpha\nBETA\ngamma\nepsilon\n');
  const [algo, setAlgo] = useState<'myers' | 'patience'>('myers');
  const [diff, setDiff] = useState<DiffResult | null>(null);
  const [error, setError] = useState<unknown>(null);

  useToolHandoff('text-diff', {
    onText: (incoming) => setLeft(incoming),
    onFiles: (files) => {
      const dec = new TextDecoder('utf-8', { fatal: false });
      if (files[0]) setLeft(dec.decode(files[0].bytes));
      if (files[1]) setRight(dec.decode(files[1].bytes));
    },
  });

  useEffect(() => {
    const timer = setTimeout(async () => {
      try {
        setError(null);
        setDiff(await engines.text.diffTexts(left, right, algo === 'patience'));
      } catch (err) {
        setError(err);
      }
    }, 100);
    return () => clearTimeout(timer);
  }, [left, right, algo]);

  const inputPanel = (
    <OptionGroup title={t('textDiff.compareInputs')}>
      <SegmentedControl
        label={t('textDiff.diffAlgorithm')}
        options={[
          { value: 'myers', label: t('textDiff.myers') },
          { value: 'patience', label: t('textDiff.patience') },
        ]}
        value={algo}
        onChange={setAlgo}
      />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <TextWorkbench
          singlePane
          inputLabel={t('textDiff.originalBefore')}
          inputValue={left}
          onInputChange={setLeft}
          rows={8}
        />
        <TextWorkbench
          singlePane
          inputLabel={t('textDiff.modifiedAfter')}
          inputValue={right}
          onInputChange={setRight}
          rows={8}
        />
      </div>
    </OptionGroup>
  );

  const outputPanel = (
    <>
      <ErrorBanner error={error} onDismiss={() => setError(null)} />
      {diff && (
        <>
          <ResultStatBar
            items={[
              { label: t('textDiff.added'), value: `+${diff.insertions}`, tone: 'success' },
              { label: t('textDiff.removed'), value: `-${diff.deletions}`, tone: 'danger' },
              { label: t('textDiff.unchanged'), value: String(diff.equal) },
            ]}
          />
          <section className="rounded-2xl border border-border-default bg-surface-card overflow-hidden">
            <div className="border-b border-border-default px-4 py-2.5 flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-text-muted">
                {t('textDiff.lineByLineDiff')}
              </h2>
              <ActionBar copyValue={diff.unified} />
            </div>
            <div className="max-h-96 overflow-auto font-mono text-xs tabular-nums">
              {diff.lines.map((line, i) => (
                <div
                  key={i}
                  className={`flex gap-3 px-3 py-1 border-b border-border-default/40 ${
                    line.tag === 'insert'
                      ? 'bg-status-success/10 text-status-success'
                      : line.tag === 'delete'
                        ? 'bg-status-danger/10 text-status-danger'
                        : 'text-text-primary'
                  }`}
                >
                  <span className="w-8 shrink-0 text-right text-text-muted">
                    {line.leftLine ?? ''}
                  </span>
                  <span className="w-8 shrink-0 text-right text-text-muted">
                    {line.rightLine ?? ''}
                  </span>
                  <span className="w-3 shrink-0 font-bold">
                    {line.tag === 'insert' ? '+' : line.tag === 'delete' ? '-' : ' '}
                  </span>
                  <span className="whitespace-pre-wrap break-all">{line.text}</span>
                </div>
              ))}
            </div>
          </section>
        </>
      )}
    </>
  );

  return (
    <ToolShell
      tool={TOOL}
      layout="stacked"
      cliCommand={TOOL.cliTemplate({ patience: algo === 'patience' })}
      inputPanel={inputPanel}
      outputPanel={outputPanel}
    />
  );
}
