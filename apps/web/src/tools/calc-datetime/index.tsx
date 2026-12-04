import { useEffect, useState } from 'react';
import {
  ErrorBanner,
  OptionGroup,
  ResultStatBar,
  ToolShell,
} from '../../components/ui';
import { engines, type DateDiffResult, type TimestampInfo, type WorldClockEntry } from '../../engines';
import { getToolById } from '../../registry/tools';

const TOOL = getToolById('calc-datetime');

const DEFAULT_ZONES = [
  'UTC',
  'America/New_York',
  'America/Los_Angeles',
  'America/Argentina/Buenos_Aires',
  'Europe/London',
  'Europe/Berlin',
  'Asia/Tokyo',
  'Australia/Sydney',
];

export default function CalcDatetimeTool() {
  const [fromDate, setFromDate] = useState('2026-01-01');
  const [toDate, setToDate] = useState('2026-12-31');
  const [tsInput, setTsInput] = useState('now');

  const [diff, setDiff] = useState<DateDiffResult | null>(null);
  const [tsInfo, setTsInfo] = useState<TimestampInfo | null>(null);
  const [clocks, setClocks] = useState<WorldClockEntry[]>([]);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    const timer = setTimeout(async () => {
      try {
        setError(null);
        const [d, t] = await Promise.all([
          engines.util.dateDiff(fromDate, toDate),
          engines.util.inspectTimestamp(tsInput),
        ]);
        setDiff(d);
        setTsInfo(t);
        setClocks(await engines.util.worldClock(DEFAULT_ZONES, t.unixSeconds));
      } catch (err) {
        setError(err);
      }
    }, 100);
    return () => clearTimeout(timer);
  }, [fromDate, toDate, tsInput]);

  const inputPanel = (
    <>
      <OptionGroup title="Date Difference">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="flex flex-col gap-1">
            <label className="text-xs font-semibold text-text-muted">Start Date</label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="min-h-11 rounded-xl border border-border-default bg-surface-subtle px-3 font-mono text-sm text-text-primary"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-xs font-semibold text-text-muted">End Date</label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="min-h-11 rounded-xl border border-border-default bg-surface-subtle px-3 font-mono text-sm text-text-primary"
            />
          </div>
        </div>
      </OptionGroup>

      <OptionGroup title="Unix Timestamp & Timezone Reference">
        <input
          type="text"
          value={tsInput}
          onChange={(e) => setTsInput(e.target.value)}
          placeholder="now, 1700000000, or 2026-06-01T12:00:00Z"
          className="min-h-11 rounded-xl border border-border-default bg-surface-subtle px-3.5 font-mono text-sm text-text-primary focus:border-accent focus:outline-none"
        />
      </OptionGroup>
    </>
  );

  const outputPanel = (
    <>
      <ErrorBanner error={error} onDismiss={() => setError(null)} />
      {diff && (
        <ResultStatBar
          items={[
            { label: 'Total Days', value: String(diff.totalDays), tone: 'success' },
            { label: 'Weeks', value: `${diff.weeks}w ${diff.remainingDays}d` },
            { label: 'ISO Weeks', value: `W${diff.fromIsoWeek} → W${diff.toIsoWeek}` },
          ]}
        />
      )}

      {tsInfo && (
        <OptionGroup title="Timestamp Breakdown">
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 font-mono text-xs tabular-nums">
            <div className="rounded-xl border border-border-default bg-surface-subtle p-2.5">
              <dt className="text-text-muted">Unix (s)</dt>
              <dd className="mt-0.5 font-semibold text-text-primary">{tsInfo.unixSeconds}</dd>
            </div>
            <div className="rounded-xl border border-border-default bg-surface-subtle p-2.5">
              <dt className="text-text-muted">ISO-8601 UTC</dt>
              <dd className="mt-0.5 font-semibold text-text-primary">{tsInfo.isoUtc}</dd>
            </div>
            <div className="rounded-xl border border-border-default bg-surface-subtle p-2.5">
              <dt className="text-text-muted">RFC-2822</dt>
              <dd className="mt-0.5 font-semibold text-text-primary">{tsInfo.rfc2822}</dd>
            </div>
            <div className="rounded-xl border border-border-default bg-surface-subtle p-2.5">
              <dt className="text-text-muted">Weekday / ISO Week</dt>
              <dd className="mt-0.5 font-semibold text-text-primary">
                {tsInfo.weekday} · W{tsInfo.isoWeek}
              </dd>
            </div>
          </dl>
        </OptionGroup>
      )}

      {clocks.length > 0 && (
        <OptionGroup title="World Clock Grid">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 font-mono text-xs tabular-nums">
            {clocks.map((c) => (
              <div
                key={c.timezone}
                className="flex flex-col rounded-xl border border-border-default bg-surface-subtle p-3"
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-accent">{c.timezone}</span>
                  <span className="text-text-muted">{c.offset}</span>
                </div>
                <span className="mt-1 text-text-primary">{c.formatted}</span>
              </div>
            ))}
          </div>
        </OptionGroup>
      )}
    </>
  );

  return (
    <ToolShell
      tool={TOOL}
      cliCommand={TOOL.cliTemplate({ fromDate, toDate })}
      inputPanel={inputPanel}
      outputPanel={outputPanel}
    />
  );
}
