import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActionBar,
  ErrorBanner,
  OptionGroup,
  ResultStatBar,
  ToggleField,
  ToolShell,
} from '../../components/ui';
import { engines, type ChmodResult } from '../../engines';
import { useToolHandoff } from '../../platform';
import { getToolById } from '../../registry/tools';

const TOOL = getToolById('calc-chmod');

export default function CalcChmodTool() {
  const { t } = useTranslation('tools-calc');
  const [octalInput, setOctalInput] = useState('755');
  const [res, setRes] = useState<ChmodResult | null>(null);
  const [error, setError] = useState<unknown>(null);

  useToolHandoff('calc-chmod', {
    onText: (incoming) => {
      const trimmed = incoming.trim();
      if (/^[0-7]{3,4}$/.test(trimmed)) setOctalInput(trimmed);
    },
  });

  useEffect(() => {
    const run = async () => {
      try {
        setError(null);
        setRes(await engines.util.chmodOctal(octalInput));
      } catch (err) {
        setError(err);
      }
    };
    void run();
  }, [octalInput]);

  const toggleBit = (
    who: 'owner' | 'group' | 'other',
    perm: 'read' | 'write' | 'execute',
  ) => {
    if (!res) return;
    const next = {
      owner: { ...res.owner },
      group: { ...res.group },
      other: { ...res.other },
    };
    next[who][perm] = !next[who][perm];
    const triad = (t: { read: boolean; write: boolean; execute: boolean }) =>
      (t.read ? 4 : 0) + (t.write ? 2 : 0) + (t.execute ? 1 : 0);
    const special = (res.setuid ? 4 : 0) + (res.setgid ? 2 : 0) + (res.sticky ? 1 : 0);
    const s = `${special > 0 ? special : ''}${triad(next.owner)}${triad(next.group)}${triad(next.other)}`;
    setOctalInput(s);
  };

  const inputPanel = (
    <OptionGroup title={t('calcChmod.matrixTitle')}>
      <div className="flex flex-col gap-1.5">
        <label
          htmlFor="calc-chmod-octal"
          className="text-xs font-semibold uppercase tracking-wider text-text-muted"
        >
          {t('calcChmod.octalLabel')}
        </label>
        <input
          id="calc-chmod-octal"
          type="text"
          value={octalInput}
          onChange={(e) => setOctalInput(e.target.value)}
          maxLength={4}
          className="min-h-12 rounded-xl border border-border-default bg-surface-subtle px-4 font-mono text-lg font-semibold text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
        />
      </div>

      {res && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {(['owner', 'group', 'other'] as const).map((who) => (
            <div
              key={who}
              className="rounded-xl border border-border-default bg-surface-subtle p-3"
            >
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-accent">
                {t(`calcChmod.scopes.${who}`)}
              </h3>
              <ToggleField
                label={t('calcChmod.read')}
                checked={res[who].read}
                onChange={() => toggleBit(who, 'read')}
              />
              <ToggleField
                label={t('calcChmod.write')}
                checked={res[who].write}
                onChange={() => toggleBit(who, 'write')}
              />
              <ToggleField
                label={t('calcChmod.execute')}
                checked={res[who].execute}
                onChange={() => toggleBit(who, 'execute')}
              />
            </div>
          ))}
        </div>
      )}
    </OptionGroup>
  );

  const outputPanel = (
    <>
      <ErrorBanner error={error} onDismiss={() => setError(null)} />
      {res && (
        <>
          <ResultStatBar
            items={[
              { label: t('calcChmod.octalStat'), value: res.octal, tone: 'success' },
              { label: t('calcChmod.symbolicStat'), value: res.symbolic },
            ]}
          />
          <OptionGroup title={t('calcChmod.commandTitle')}>
            <code className="block rounded-xl border border-border-default bg-surface-subtle p-4 font-mono text-base font-semibold text-text-primary">
              {res.command}
            </code>
            <ActionBar copyValue={res.command} />
          </OptionGroup>
        </>
      )}
    </>
  );

  return (
    <ToolShell
      tool={TOOL}
      cliCommand={TOOL.cliTemplate({ mode: octalInput })}
      inputPanel={inputPanel}
      outputPanel={outputPanel}
    />
  );
}
