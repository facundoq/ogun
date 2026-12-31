import {
  Archive,
  ArrowRight,
  ChevronDown,
  Clock,
  File as FileIcon,
  FileAudio,
  FileText,
  FileVideo,
  HardDrive,
  Image as ImageIcon,
  Link2,
  Trash2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { getLocalizedToolName } from '../../i18n';
import { formatBytes, setPendingHandoff } from '../../platform';
import {
  clearRecentFiles,
  computeRecentFilesStats,
  deleteRecentFile,
  listRecentFiles,
  loadRecentArtifact,
  RECENT_FILES_UPDATED_EVENT,
  type RecentFileArtifactMeta,
  type RecentFileEntry,
} from '../../platform/recentFiles';
import { useTheme } from './ThemeContext';

function ArtifactThumb({ meta }: { meta: RecentFileArtifactMeta }) {
  const { t } = useTranslation();
  if (meta.previewDataUrl) {
    return (
      <img
        src={meta.previewDataUrl}
        alt={t('recentFiles.previewAlt', { name: meta.name })}
        className="h-11 w-11 shrink-0 rounded-lg border border-border-default bg-surface-subtle object-cover"
      />
    );
  }
  const Icon =
    meta.previewKind === 'image'
      ? ImageIcon
      : meta.previewKind === 'pdf' || meta.previewKind === 'doc'
        ? FileText
        : meta.previewKind === 'video'
          ? FileVideo
          : meta.previewKind === 'audio'
            ? FileAudio
            : meta.previewKind === 'archive'
              ? Archive
              : FileIcon;

  return (
    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-border-default bg-surface-subtle text-accent">
      <Icon className="h-5 w-5" aria-hidden="true" />
    </span>
  );
}

export function RecentFilesSection() {
  const { t } = useTranslation(['common', 'registry']);
  const navigate = useNavigate();
  const { recentFilesMaxMb } = useTheme();
  const [entries, setEntries] = useState<RecentFileEntry[]>([]);
  const [expanded, setExpanded] = useState(true);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const items = await listRecentFiles();
    setEntries(items);
  }, []);

  useEffect(() => {
    void refresh();
    const onUpdate = () => void refresh();
    window.addEventListener(RECENT_FILES_UPDATED_EVENT, onUpdate);
    return () => window.removeEventListener(RECENT_FILES_UPDATED_EVENT, onUpdate);
  }, [refresh]);

  const stats = useMemo(() => computeRecentFilesStats(entries), [entries]);

  if (entries.length === 0) return null;

  const handleOpenArtifact = async (
    entry: RecentFileEntry,
    artifact: RecentFileArtifactMeta,
  ) => {
    setErrorMsg(null);
    setOpeningId(artifact.id);
    try {
      const res = await loadRecentArtifact(artifact);
      if ('error' in res) {
        setErrorMsg(`${artifact.name}: ${res.error}`);
        return;
      }
      setPendingHandoff({
        targetToolId: entry.toolId,
        files: [res.file],
        source: 'tool-chain',
      });
      navigate(entry.toolPath);
    } finally {
      setOpeningId(null);
    }
  };

  const formatRelativeTime = (timestamp: number): string => {
    const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
    if (diffSec < 60) return t('recentFiles.justNow');
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return t('recentFiles.minutesAgo', { count: diffMin });
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return t('recentFiles.hoursAgo', { count: diffHr });
    const diffDay = Math.floor(diffHr / 24);
    if (diffDay < 30) return t('recentFiles.daysAgo', { count: diffDay });
    return new Date(timestamp).toLocaleDateString();
  };

  return (
    <section
      aria-label={t('recentFiles.regionAria')}
      className="mb-7 rounded-2xl border border-border-default bg-surface-card p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          aria-controls="ogun-recent-files-list"
          className="inline-flex min-h-8 items-center gap-2 rounded-lg text-start text-xs font-semibold uppercase tracking-wider text-text-muted transition-colors hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <Clock className="h-4 w-4 text-accent" aria-hidden="true" />
          <span>{t('recentFiles.title', { count: entries.length })}</span>
          <ChevronDown
            aria-hidden="true"
            className={`h-4 w-4 transition-transform ${expanded ? 'rotate-180' : ''}`}
          />
        </button>

        <div className="flex flex-wrap items-center gap-2 text-[11px] text-text-muted">
          <span className="font-mono tabular-nums" dir="ltr">
            {formatBytes(stats.storedBytes)} / {recentFilesMaxMb} MB
            {stats.linkedCount > 0
              ? ` ${t('recentFiles.linkedCount', { count: stats.linkedCount })}`
              : ''}
          </span>
          <button
            type="button"
            onClick={() => {
              setErrorMsg(null);
              void clearRecentFiles();
            }}
            className="inline-flex min-h-7 items-center gap-1 rounded-lg border border-border-default bg-surface-subtle px-2 text-[11px] font-medium text-text-muted transition-colors hover:border-border-strong hover:text-status-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <Trash2 className="h-3 w-3" aria-hidden="true" />
            <span>{t('recentFiles.clear')}</span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-status-danger/40 bg-status-danger/10 px-3 py-2 text-xs text-status-danger"
        >
          <span className="min-w-0 break-words">{errorMsg}</span>
          <button
            type="button"
            aria-label={t('recentFiles.dismissError')}
            onClick={() => setErrorMsg(null)}
            className="shrink-0 rounded p-0.5 hover:bg-status-danger/15"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {expanded && (
        <ul
          id="ogun-recent-files-list"
          className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3"
        >
          {entries.map((entry) => {
            const thumbArtifact = entry.output?.previewDataUrl ? entry.output : entry.input;
            const isPair = entry.kind === 'pair' && Boolean(entry.output);
            const hasLinked =
              entry.input.storageMode === 'handle' || entry.output?.storageMode === 'handle';
            return (
              <li
                key={entry.id}
                className="flex flex-col gap-2.5 rounded-xl border border-border-default bg-surface-subtle/50 p-3 transition-colors hover:border-border-strong"
              >
                <div className="flex items-start gap-2.5">
                  <ArtifactThumb meta={thumbArtifact} />
                  <div className="min-w-0 flex-1">
                    {isPair && entry.output ? (
                      <div className="flex flex-wrap items-center gap-1 text-xs font-medium text-text-primary">
                        <span className="truncate max-w-full" title={entry.input.name}>
                          {entry.input.name}
                        </span>
                        <ArrowRight
                          className="h-3 w-3 shrink-0 text-text-muted rtl:rotate-180"
                          aria-hidden="true"
                        />
                        <span className="truncate max-w-full text-accent" title={entry.output.name}>
                          {entry.output.name}
                        </span>
                      </div>
                    ) : (
                      <p
                        className="truncate text-xs font-medium text-text-primary"
                        title={entry.input.name}
                      >
                        {entry.input.name}
                      </p>
                    )}

                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-text-muted">
                      <span className="truncate">
                        {getLocalizedToolName({ id: entry.toolId, name: entry.toolName })}
                      </span>
                      <span>·</span>
                      <span className="shrink-0 tabular-nums">
                        {formatRelativeTime(entry.updatedAt)}
                      </span>
                    </div>

                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 rounded-md border border-border-default bg-surface-card px-1.5 py-0.5 font-mono text-[10px] text-text-muted">
                        {hasLinked ? (
                          <>
                            <Link2 className="h-2.5 w-2.5 text-status-success" aria-hidden="true" />
                            <span>{t('recentFiles.linked')}</span>
                          </>
                        ) : (
                          <>
                            <HardDrive className="h-2.5 w-2.5 text-accent" aria-hidden="true" />
                            <span>{t('recentFiles.saved')}</span>
                          </>
                        )}
                      </span>
                      <span className="font-mono text-[10px] tabular-nums text-text-muted" dir="ltr">
                        {formatBytes(entry.input.size)}
                        {isPair && entry.output ? ` → ${formatBytes(entry.output.size)}` : ''}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label={t('recentFiles.removeAria', { name: entry.input.name })}
                    title={t('recentFiles.removeTitle')}
                    onClick={() => void deleteRecentFile(entry.id)}
                    className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-text-muted transition-colors hover:bg-surface-card hover:text-status-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={openingId !== null}
                    onClick={() => void handleOpenArtifact(entry, entry.input)}
                    className="inline-flex min-h-8 flex-1 items-center justify-center gap-1 rounded-lg border border-border-default bg-surface-card px-2.5 text-[11px] font-semibold text-text-primary transition-colors hover:border-accent hover:text-accent disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    <span>{isPair ? t('recentFiles.openInput') : t('recentFiles.reopen')}</span>
                  </button>
                  {isPair && entry.output && (
                    <button
                      type="button"
                      disabled={openingId !== null}
                      onClick={() => void handleOpenArtifact(entry, entry.output!)}
                      className="inline-flex min-h-8 flex-1 items-center justify-center gap-1 rounded-lg border border-accent/40 bg-accent-soft px-2.5 text-[11px] font-semibold text-accent transition-colors hover:border-accent disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    >
                      <span>{t('recentFiles.openOutput')}</span>
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
