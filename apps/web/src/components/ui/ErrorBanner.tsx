import { AlertCircle, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { OgunToolError, type OgunErrorCode } from '../../engines/types';

interface ErrorBannerProps {
  error: unknown;
  onDismiss?: () => void;
}

const RECOVERY_HINT_KEYS: Record<
  OgunErrorCode,
  | 'error.InvalidInput'
  | 'error.UnsupportedFormat'
  | 'error.Cancelled'
  | 'error.Processing'
  | 'error.Io'
> = {
  InvalidInput: 'error.InvalidInput',
  UnsupportedFormat: 'error.UnsupportedFormat',
  Cancelled: 'error.Cancelled',
  Processing: 'error.Processing',
  Io: 'error.Io',
};

export function ErrorBanner({ error, onDismiss }: ErrorBannerProps) {
  const { t } = useTranslation('ui');
  if (!error) return null;
  const parsed = OgunToolError.fromUnknown(error);
  const hint = t(RECOVERY_HINT_KEYS[parsed.code] ?? 'error.Processing');
  const lines = parsed.message.split('\n');
  const headline = lines[0] ?? parsed.message;
  const detail = lines.slice(1).join('\n').trim();

  return (
    <div
      role="alert"
      className="flex items-start gap-3 rounded-xl border border-status-danger/40 bg-surface-card p-3.5 text-sm"
    >
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-status-danger" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="font-medium text-status-danger">{headline}</p>
        {detail && (
          <pre className="mt-1.5 overflow-x-auto whitespace-pre-wrap rounded-lg bg-surface-subtle p-2 font-mono text-xs text-text-muted">
            {detail}
          </pre>
        )}
        <p className="mt-0.5 text-xs text-text-muted">{hint}</p>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label={t('error.dismiss')}
          className="inline-flex min-h-11 min-w-11 -m-2 items-center justify-center rounded-lg text-text-muted hover:bg-surface-subtle hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}
