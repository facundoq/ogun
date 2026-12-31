import { CheckCircle2, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { dismissSaveNotice, useSaveNotice } from '../../platform/saveFeedback';

export function SaveFeedbackToast() {
  const { t } = useTranslation('ui');
  const notice = useSaveNotice();
  if (!notice) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-1/2 z-50 flex w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 items-center gap-2.5 rounded-2xl border border-status-success/40 bg-surface-card px-4 py-3 text-xs text-text-primary shadow-xl"
    >
      <CheckCircle2 className="h-4 w-4 shrink-0 text-status-success" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold text-text-primary">
          {t('saveToast.saved', { filename: notice.filename })}
        </p>
        {notice.location && (
          <p className="truncate text-[11px] text-text-muted">
            {t('saveToast.savedTo', { location: notice.location })}
          </p>
        )}
      </div>
      <button
        type="button"
        onClick={() => dismissSaveNotice()}
        aria-label={t('saveToast.dismiss')}
        className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-text-muted transition-colors hover:bg-surface-subtle hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <X className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}
