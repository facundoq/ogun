import { Plus, RotateCcw, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ErrorBanner,
  OptionGroup,
  ResultStatBar,
  ToolShell,
} from '../../components/ui';
import {
  engines,
  type DateDiffResult,
  type TimestampInfo,
  type WorldClockEntry,
} from '../../engines';
import { useToolHandoff } from '../../platform';
import { getToolById } from '../../registry/tools';

const DATE_TOOL = getToolById('calc-date');
const TIMESTAMP_TOOL = getToolById('calc-timestamp');
const CLOCK_TOOL = getToolById('calc-clock');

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

const FALLBACK_ZONES = [
  ...DEFAULT_ZONES,
  'America/Chicago',
  'America/Denver',
  'America/Toronto',
  'America/Mexico_City',
  'America/Sao_Paulo',
  'America/Santiago',
  'America/Bogota',
  'Europe/Paris',
  'Europe/Madrid',
  'Europe/Rome',
  'Europe/Amsterdam',
  'Europe/Zurich',
  'Europe/Warsaw',
  'Europe/Istanbul',
  'Africa/Cairo',
  'Africa/Johannesburg',
  'Africa/Lagos',
  'Asia/Dubai',
  'Asia/Kolkata',
  'Asia/Bangkok',
  'Asia/Singapore',
  'Asia/Hong_Kong',
  'Asia/Shanghai',
  'Asia/Seoul',
  'Pacific/Auckland',
  'Pacific/Honolulu',
];

const WORLD_CLOCK_STORAGE_KEY = 'ogun-world-clock-zones';

function getAllTimezones(): string[] {
  const seen = new Set<string>(['UTC']);
  const out = ['UTC'];
  try {
    const supported = (
      Intl as unknown as { supportedValuesOf?: (key: string) => string[] }
    ).supportedValuesOf?.('timeZone');
    const source = supported && supported.length > 0 ? supported : FALLBACK_ZONES;
    for (const tz of source) {
      if (!seen.has(tz)) {
        seen.add(tz);
        out.push(tz);
      }
    }
  } catch {
    for (const tz of FALLBACK_ZONES) {
      if (!seen.has(tz)) {
        seen.add(tz);
        out.push(tz);
      }
    }
  }
  return out;
}

const ALL_TIMEZONES = getAllTimezones();

function formatCityName(tz: string): string {
  if (tz === 'UTC') return 'UTC';
  const last = tz.split('/').pop() ?? tz;
  return last.replace(/_/g, ' ');
}

function loadSavedZones(): string[] {
  try {
    const raw = localStorage.getItem(WORLD_CLOCK_STORAGE_KEY);
    if (!raw) return DEFAULT_ZONES;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((z): z is string => typeof z === 'string' && z.trim().length > 0);
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_ZONES;
}

export function CalcDateTool() {
  const { t } = useTranslation('tools-calc');
  const [fromDate, setFromDate] = useState('2026-01-01');
  const [toDate, setToDate] = useState('2026-12-31');
  const [diff, setDiff] = useState<DateDiffResult | null>(null);
  const [error, setError] = useState<unknown>(null);

  useToolHandoff('calc-date', {
    onText: (incoming) => {
      const trimmed = incoming.trim();
      const isoMatch = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
      if (isoMatch) {
        setFromDate(isoMatch[1]);
        return;
      }
      if (/^\d{10}$/.test(trimmed) || /^\d{13}$/.test(trimmed)) {
        const ms = trimmed.length === 10 ? Number(trimmed) * 1000 : Number(trimmed);
        const dt = new Date(ms);
        if (!Number.isNaN(dt.getTime())) {
          setFromDate(dt.toISOString().slice(0, 10));
        }
      }
    },
  });

  useEffect(() => {
    const timer = setTimeout(async () => {
      try {
        setError(null);
        setDiff(await engines.util.dateDiff(fromDate, toDate));
      } catch (err) {
        setError(err);
      }
    }, 100);
    return () => clearTimeout(timer);
  }, [fromDate, toDate]);

  return (
    <ToolShell
      tool={DATE_TOOL}
      cliCommand={DATE_TOOL.cliTemplate({ fromDate, toDate })}
      inputPanel={
        <OptionGroup title={t('calcDatetime.date.title')}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <label htmlFor="calc-date-start" className="text-xs font-semibold text-text-muted">
                {t('calcDatetime.date.startDate')}
              </label>
              <input
                id="calc-date-start"
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="min-h-11 rounded-xl border border-border-default bg-surface-subtle px-3 font-mono text-sm text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="calc-date-end" className="text-xs font-semibold text-text-muted">
                {t('calcDatetime.date.endDate')}
              </label>
              <input
                id="calc-date-end"
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="min-h-11 rounded-xl border border-border-default bg-surface-subtle px-3 font-mono text-sm text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
              />
            </div>
          </div>
        </OptionGroup>
      }
      outputPanel={
        <>
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          {diff && (
            <ResultStatBar
              items={[
                { label: t('calcDatetime.date.totalDays'), value: String(diff.totalDays), tone: 'success' },
                { label: t('calcDatetime.date.weeks'), value: `${diff.weeks}w ${diff.remainingDays}d` },
                { label: t('calcDatetime.date.isoWeeks'), value: `W${diff.fromIsoWeek} → W${diff.toIsoWeek}` },
              ]}
            />
          )}
        </>
      }
    />
  );
}

export function CalcTimestampTool() {
  const { t } = useTranslation('tools-calc');
  const [tsInput, setTsInput] = useState('now');
  const [tsInfo, setTsInfo] = useState<TimestampInfo | null>(null);
  const [error, setError] = useState<unknown>(null);

  useToolHandoff('calc-timestamp', {
    onText: (incoming) => setTsInput(incoming.trim()),
  });

  useEffect(() => {
    const timer = setTimeout(async () => {
      try {
        setError(null);
        setTsInfo(await engines.util.inspectTimestamp(tsInput));
      } catch (err) {
        setError(err);
      }
    }, 100);
    return () => clearTimeout(timer);
  }, [tsInput]);

  return (
    <ToolShell
      tool={TIMESTAMP_TOOL}
      cliCommand={TIMESTAMP_TOOL.cliTemplate({ ts: tsInput })}
      inputPanel={
        <OptionGroup title={t('calcDatetime.timestamp.title')}>
          <div className="flex gap-2">
            <input
              type="text"
              aria-label={t('calcDatetime.timestamp.inputAria')}
              value={tsInput}
              onChange={(e) => setTsInput(e.target.value)}
              placeholder={t('calcDatetime.timestamp.placeholder')}
              className="min-h-11 flex-1 rounded-xl border border-border-default bg-surface-subtle px-3.5 font-mono text-sm text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
            />
            <button
              type="button"
              onClick={() => setTsInput('now')}
              className="min-h-11 rounded-xl border border-border-default bg-surface-subtle px-3.5 text-xs font-semibold text-text-primary hover:border-accent"
            >
              {t('calcDatetime.timestamp.now')}
            </button>
          </div>
        </OptionGroup>
      }
      outputPanel={
        <>
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          {tsInfo && (
            <OptionGroup title={t('calcDatetime.timestamp.breakdownTitle')}>
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 font-mono text-xs tabular-nums">
                <div className="rounded-xl border border-border-default bg-surface-subtle p-2.5">
                  <dt className="text-text-muted">{t('calcDatetime.timestamp.unixSeconds')}</dt>
                  <dd className="mt-0.5 font-semibold text-text-primary">{tsInfo.unixSeconds}</dd>
                </div>
                <div className="rounded-xl border border-border-default bg-surface-subtle p-2.5">
                  <dt className="text-text-muted">{t('calcDatetime.timestamp.isoUtc')}</dt>
                  <dd className="mt-0.5 font-semibold text-text-primary">{tsInfo.isoUtc}</dd>
                </div>
                <div className="rounded-xl border border-border-default bg-surface-subtle p-2.5">
                  <dt className="text-text-muted">{t('calcDatetime.timestamp.rfc2822')}</dt>
                  <dd className="mt-0.5 font-semibold text-text-primary">{tsInfo.rfc2822}</dd>
                </div>
                <div className="rounded-xl border border-border-default bg-surface-subtle p-2.5">
                  <dt className="text-text-muted">{t('calcDatetime.timestamp.weekdayIsoWeek')}</dt>
                  <dd className="mt-0.5 font-semibold text-text-primary">
                    {tsInfo.weekday} · W{tsInfo.isoWeek}
                  </dd>
                </div>
              </dl>
            </OptionGroup>
          )}
        </>
      }
    />
  );
}

export function CalcClockTool() {
  const { t } = useTranslation('tools-calc');
  const [tsInput, setTsInput] = useState('now');
  const [zones, setZones] = useState<string[]>(() => loadSavedZones());
  const [zoneSearch, setZoneSearch] = useState('');
  const [selectedZone, setSelectedZone] = useState('');
  const [clocks, setClocks] = useState<WorldClockEntry[]>([]);
  const [error, setError] = useState<unknown>(null);

  useToolHandoff('calc-clock', {
    onText: (incoming) => setTsInput(incoming.trim()),
  });

  const availableZones = useMemo(() => {
    const activeSet = new Set(zones);
    const q = zoneSearch.trim().toLowerCase();
    return ALL_TIMEZONES.filter((tz) => {
      if (activeSet.has(tz)) return false;
      if (!q) return true;
      const city = formatCityName(tz).toLowerCase();
      return tz.toLowerCase().includes(q) || city.includes(q);
    });
  }, [zones, zoneSearch]);

  const effectiveSelectedZone = availableZones.includes(selectedZone)
    ? selectedZone
    : (availableZones[0] ?? '');

  useEffect(() => {
    try {
      localStorage.setItem(WORLD_CLOCK_STORAGE_KEY, JSON.stringify(zones));
    } catch {
      // ignore storage errors
    }
  }, [zones]);

  useEffect(() => {
    const timer = setTimeout(async () => {
      try {
        setError(null);
        if (zones.length === 0) {
          setClocks([]);
          return;
        }
        const info = await engines.util.inspectTimestamp(tsInput);
        setClocks(await engines.util.worldClock(zones, info.unixSeconds));
      } catch (err) {
        setError(err);
      }
    }, 100);
    return () => clearTimeout(timer);
  }, [tsInput, zones]);

  const handleAddZone = () => {
    if (!effectiveSelectedZone || zones.includes(effectiveSelectedZone)) return;
    setZones((prev) => [...prev, effectiveSelectedZone]);
    setZoneSearch('');
  };

  const handleRemoveZone = (tz: string) => {
    setZones((prev) => prev.filter((item) => item !== tz));
  };

  const handleResetZones = () => {
    setZones(DEFAULT_ZONES);
    setZoneSearch('');
  };

  const isDefaultZones =
    zones.length === DEFAULT_ZONES.length && zones.every((z, i) => z === DEFAULT_ZONES[i]);

  return (
    <ToolShell
      tool={CLOCK_TOOL}
      cliCommand={CLOCK_TOOL.cliTemplate()}
      inputPanel={
        <>
          <OptionGroup title={t('calcDatetime.clock.referenceTitle')}>
            <div className="flex gap-2">
              <input
                type="text"
                aria-label={t('calcDatetime.clock.referenceAria')}
                value={tsInput}
                onChange={(e) => setTsInput(e.target.value)}
                placeholder={t('calcDatetime.timestamp.placeholder')}
                className="min-h-11 flex-1 rounded-xl border border-border-default bg-surface-subtle px-3.5 font-mono text-sm text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
              />
              <button
                type="button"
                onClick={() => setTsInput('now')}
                className="min-h-11 rounded-xl border border-border-default bg-surface-subtle px-3.5 text-xs font-semibold text-text-primary hover:border-accent"
              >
                {t('calcDatetime.timestamp.now')}
              </button>
            </div>
          </OptionGroup>

          <OptionGroup
            title={t('calcDatetime.clock.timezonesTitle')}
            description={t('calcDatetime.clock.timezonesDescription')}
          >
            <div className="flex flex-col gap-2.5">
              <input
                type="text"
                value={zoneSearch}
                onChange={(e) => setZoneSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddZone();
                  }
                }}
                aria-label={t('calcDatetime.clock.searchAria')}
                placeholder={t('calcDatetime.clock.searchPlaceholder')}
                className="min-h-11 rounded-xl border border-border-default bg-surface-subtle px-3.5 text-sm text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
              />
              <div className="flex gap-2">
                <select
                  value={effectiveSelectedZone}
                  onChange={(e) => setSelectedZone(e.target.value)}
                  aria-label={t('calcDatetime.clock.selectAria')}
                  disabled={availableZones.length === 0}
                  className="min-h-11 min-w-0 flex-1 rounded-xl border border-border-default bg-surface-subtle px-3 font-mono text-xs text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40 disabled:opacity-50"
                >
                  {availableZones.length === 0 ? (
                    <option value="">{t('calcDatetime.clock.noMatches')}</option>
                  ) : (
                    availableZones.map((tz) => (
                      <option key={tz} value={tz}>
                        {tz === 'UTC' ? 'UTC' : `${formatCityName(tz)} — ${tz}`}
                      </option>
                    ))
                  )}
                </select>
                <button
                  type="button"
                  onClick={handleAddZone}
                  disabled={!effectiveSelectedZone}
                  className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-accent px-3.5 text-xs font-semibold text-accent-foreground hover:opacity-90 disabled:opacity-45"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  {t('calcDatetime.clock.add')}
                </button>
              </div>
              {!isDefaultZones && (
                <button
                  type="button"
                  onClick={handleResetZones}
                  className="inline-flex min-h-9 items-center gap-1.5 self-start rounded-lg border border-border-default bg-surface-subtle px-3 text-xs font-medium text-text-muted hover:border-border-strong hover:text-text-primary"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('calcDatetime.clock.resetDefaults')}
                </button>
              )}
            </div>
          </OptionGroup>
        </>
      }
      outputPanel={
        <>
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          {clocks.length > 0 ? (
            <OptionGroup title={t('calcDatetime.clock.gridTitle', { count: clocks.length })}>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 font-mono text-xs tabular-nums">
                {clocks.map((c) => (
                  <div
                    key={c.timezone}
                    className="flex flex-col rounded-xl border border-border-default bg-surface-subtle p-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span className="block truncate font-sans text-sm font-semibold text-text-primary">
                          {formatCityName(c.timezone)}
                        </span>
                        <span className="block truncate text-[11px] font-semibold text-accent">
                          {c.timezone}
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <span className="text-text-muted">{c.offset}</span>
                        <button
                          type="button"
                          onClick={() => handleRemoveZone(c.timezone)}
                          aria-label={t('calcDatetime.clock.removeZone', { timezone: c.timezone })}
                          title={t('calcDatetime.clock.removeZone', { timezone: c.timezone })}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-transparent text-text-muted hover:border-border-default hover:bg-surface-card hover:text-status-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                    <span className="mt-1.5 text-text-primary">{c.formatted}</span>
                  </div>
                ))}
              </div>
            </OptionGroup>
          ) : null}
        </>
      }
    />
  );
}

export default CalcDateTool;
