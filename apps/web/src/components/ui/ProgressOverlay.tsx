import { XCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatEtaDuration } from '../../engines/eta';
import type { ToolProgress } from '../../engines/types';
import { OgunLoader } from './OgunLogo';

interface ProgressOverlayProps {
  visible: boolean;
  progress?: ToolProgress | null;
  onCancel?: () => void;
}

export function ProgressOverlay({ visible, progress, onCancel }: ProgressOverlayProps) {
  const { t } = useTranslation('ui');
  if (!visible) return null;

  const pct =
    progress && progress.total && progress.total > 0
      ? Math.min(100, Math.round((progress.current / progress.total) * 100))
      : null;

  const etaSuffix =
    progress?.etaSeconds === undefined
      ? ''
      : progress.etaSeconds === null
        ? ` · ${t('progress.estimatingEta')}`
        : progress.etaSeconds <= 0
          ? ` · ${t('progress.finishing')}`
          : ` · ${t('progress.eta', { duration: formatEtaDuration(progress.etaSeconds) })}`;

  return (
    <div
      role="status"
      aria-live="polite"
      className="rounded-xl border border-border-default bg-surface-card p-4"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <OgunLoader size="sm" />
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-text-primary">
              {progress?.stage || t('progress.processingLocally')}
            </p>
            <p className="mt-0.5 font-mono text-xs tabular-nums text-text-muted">
              {pct !== null ? `${pct}%` : t('progress.working')}
              {etaSuffix}
            </p>
          </div>
        </div>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-border-default bg-surface-subtle px-3.5 text-sm font-medium text-text-primary hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <XCircle className="h-4 w-4 text-status-danger" />
            {t('progress.cancel')}
          </button>
        )}
      </div>

      <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-surface-subtle">
        <div
          className="h-full rounded-full bg-accent transition-[width] duration-150"
          style={{ width: pct !== null ? `${pct}%` : '35%' }}
        />
      </div>
    </div>
  );
}
