import { formatBytes } from '../../platform';

export interface StatItem {
  label: string;
  value: string;
  tone?: 'default' | 'success' | 'warning' | 'danger';
}

interface ResultStatBarProps {
  beforeBytes?: number;
  afterBytes?: number;
  durationMs?: number;
  items?: StatItem[];
}

export function ResultStatBar({
  beforeBytes,
  afterBytes,
  durationMs,
  items = [],
}: ResultStatBarProps) {
  let deltaText: string | null = null;
  let deltaTone: 'success' | 'warning' | 'default' = 'default';

  if (beforeBytes !== undefined && afterBytes !== undefined && beforeBytes > 0) {
    const pct = Math.round(((afterBytes - beforeBytes) / beforeBytes) * 100);
    deltaText = `${pct > 0 ? '+' : ''}${pct}%`;
    deltaTone = pct <= 0 ? 'success' : 'warning';
  }

  const toneClass = (tone?: StatItem['tone']) => {
    switch (tone) {
      case 'success':
        return 'text-status-success';
      case 'warning':
        return 'text-status-warning';
      case 'danger':
        return 'text-status-danger';
      default:
        return 'text-text-primary';
    }
  };

  return (
    <div
      data-testid="result-stat-bar"
      className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-border-default bg-surface-subtle px-3.5 py-2.5 font-mono text-xs tabular-nums"
    >
      {beforeBytes !== undefined && afterBytes !== undefined && (
        <div className="flex items-center gap-1.5">
          <span className="text-text-muted">{formatBytes(beforeBytes)}</span>
          <span className="text-text-muted">→</span>
          <span className="font-semibold text-text-primary">{formatBytes(afterBytes)}</span>
          {deltaText && (
            <span className={`font-semibold ${toneClass(deltaTone)}`}>({deltaText})</span>
          )}
        </div>
      )}

      {items.map((item) => (
        <div key={item.label} className="flex items-center gap-1.5">
          <span className="text-text-muted">{item.label}:</span>
          <span className={`font-semibold ${toneClass(item.tone)}`}>{item.value}</span>
        </div>
      ))}

      {durationMs !== undefined && (
        <div className="ml-auto flex items-center gap-1 text-text-muted">
          <span>{Math.max(1, Math.round(durationMs))} ms</span>
        </div>
      )}
    </div>
  );
}
