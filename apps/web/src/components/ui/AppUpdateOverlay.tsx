import { RefreshCw, X } from 'lucide-react';
import {
  applyPendingUpdate,
  dismissUpdateBanner,
  skipBlockingUpdate,
  useAppUpdateState,
} from '../../platform/pwaUpdate';
import { OgunLoader } from './OgunLogo';

export function AppUpdateOverlay() {
  const { phase, blocking, canSkip } = useAppUpdateState();

  if ((phase === 'updating' || phase === 'applying') && blocking) {
    const isApplying = phase === 'applying';
    return (
      <div
        role="status"
        aria-live="polite"
        aria-label={isApplying ? 'Restarting Ogun Tools' : 'Updating Ogun Tools'}
        className="fixed inset-0 z-50 flex items-center justify-center bg-surface-canvas/90 p-4 backdrop-blur-md"
      >
        <div className="flex w-full max-w-sm flex-col items-center gap-4 rounded-3xl border border-border-default bg-surface-card p-6 text-center shadow-xl">
          <OgunLoader size="md" />

          <div className="w-full space-y-2">
            <p className="text-base font-semibold tracking-tight text-text-primary">
              {isApplying ? 'Restarting Ogun Tools…' : 'Updating Ogun Tools…'}
            </p>
            <p className="text-xs leading-relaxed text-text-muted">
              {isApplying
                ? 'Applying the latest version…'
                : 'Downloading the latest version for offline use…'}
            </p>
            <div
              aria-hidden="true"
              className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface-subtle"
            >
              <div className="h-full w-2/3 animate-pulse rounded-full bg-accent" />
            </div>
          </div>

          {!isApplying && canSkip && (
            <button
              type="button"
              onClick={() => skipBlockingUpdate()}
              className="inline-flex min-h-10 items-center justify-center rounded-xl border border-border-default bg-surface-subtle px-4 text-xs font-medium text-text-primary transition-colors hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              Continue without waiting
            </button>
          )}
        </div>
      </div>
    );
  }

  if (phase === 'updating' && !blocking) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="fixed bottom-4 right-4 z-50 flex items-center gap-2.5 rounded-2xl border border-border-default bg-surface-card px-3.5 py-2.5 text-xs font-medium text-text-primary shadow-lg"
      >
        <OgunLoader size="xs" />
        <span>Updating Ogun Tools…</span>
      </div>
    );
  }

  if (phase === 'ready') {
    return (
      <div
        role="status"
        aria-live="polite"
        className="fixed bottom-4 right-4 z-50 flex items-center gap-2 rounded-2xl border border-accent/40 bg-surface-card px-3.5 py-2 text-xs text-text-primary shadow-lg"
      >
        <RefreshCw className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
        <span className="font-semibold">New version ready</span>
        <button
          type="button"
          onClick={() => applyPendingUpdate()}
          className="inline-flex min-h-8 items-center rounded-xl bg-accent px-3 text-xs font-semibold text-accent-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          Reload
        </button>
        <button
          type="button"
          onClick={() => dismissUpdateBanner()}
          aria-label="Dismiss update notice"
          className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-text-muted transition-colors hover:bg-surface-subtle hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    );
  }

  return null;
}
