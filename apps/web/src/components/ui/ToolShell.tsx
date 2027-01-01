import {
  ArrowLeft,
  Check,
  Copy,
  Github,
  Globe,
  Info,
  Lock,
  Maximize,
  Minimize,
  Monitor,
  Moon,
  RefreshCw,
  Settings,
  ShieldCheck,
  Smartphone,
  Star,
  Sun,
  Terminal,
  Workflow,
  X,
} from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Link, useInRouterContext, useNavigate } from 'react-router-dom';
import {
  detectSystemLocale,
  getLocaleMeta,
  getLocalizedToolDescription,
  getLocalizedToolName,
  SUPPORTED_LOCALES,
  type LocalePreference,
} from '../../i18n';
import {
  applyPendingUpdate,
  checkForAppUpdate,
  useAppUpdateState,
} from '../../platform/pwaUpdate';
import { getToolById } from '../../registry/tools';
import {
  advanceActiveWorkflow,
  cancelWorkflowRun,
  completeInteractionStep,
  getRegisteredStepOutput,
  useActiveWorkflowRun,
} from '../../workflows';

function WorkflowInteractionBanner({ toolId }: { toolId: string }) {
  const inRouter = useInRouterContext();
  if (!inRouter) return null;
  return <WorkflowInteractionBannerInner toolId={toolId} />;
}

function WorkflowInteractionBannerInner({ toolId }: { toolId: string }) {
  const { t } = useTranslation(['workflows', 'registry']);
  const activeRun = useActiveWorkflowRun();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (
    !activeRun ||
    activeRun.status !== 'waiting-interaction' ||
    activeRun.steps[activeRun.currentStepIndex]?.toolId !== toolId
  ) {
    return null;
  }

  const nextStep = activeRun.steps[activeRun.currentStepIndex + 1];
  const nextToolName = nextStep ? getLocalizedToolName(getToolById(nextStep.toolId)) : null;

  const handleContinue = async () => {
    setErrorMsg(null);
    setBusy(true);
    try {
      const artifact = await getRegisteredStepOutput(toolId);
      if (!artifact || artifact.kind === 'none') {
        setErrorMsg(t('workflows:banner.missingOutput'));
        return;
      }
      completeInteractionStep(artifact);
      const progressed = await advanceActiveWorkflow((nextPath) => navigate(nextPath));
      if (!progressed || progressed.status !== 'waiting-interaction') {
        navigate('/workflows');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="region"
      aria-label={t('workflows:banner.regionAria')}
      className="mb-5 flex flex-col gap-3 rounded-2xl border border-accent/50 bg-accent-soft/45 p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-accent">
          <span className="inline-flex items-center gap-1 rounded-full bg-surface-card px-2.5 py-0.5 text-[11px] font-semibold text-accent shadow-xs">
            <Workflow className="h-3.5 w-3.5" aria-hidden="true" />
            {t('workflows:banner.stepBadge', {
              current: activeRun.currentStepIndex + 1,
              total: activeRun.steps.length,
            })}
          </span>
          <span className="truncate text-text-primary">{activeRun.workflowName}</span>
          {nextToolName && (
            <span className="font-normal text-text-muted">
              {t('workflows:banner.nextTool', { tool: nextToolName })}
            </span>
          )}
        </div>
        <p className="text-sm text-text-primary">{activeRun.interactionPrompt}</p>
        {errorMsg && <p className="text-xs font-medium text-danger">{errorMsg}</p>}
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void handleContinue()}
          disabled={busy}
          className="inline-flex min-h-10 items-center justify-center rounded-xl bg-accent px-4 text-xs font-semibold text-accent-foreground transition-opacity hover:opacity-90 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          {busy ? t('workflows:banner.capturing') : t('workflows:banner.continue')}
        </button>
        <button
          type="button"
          onClick={() => {
            cancelWorkflowRun();
            navigate('/workflows');
          }}
          className="inline-flex min-h-10 items-center justify-center rounded-xl border border-border-default bg-surface-card px-3.5 text-xs font-semibold text-text-muted hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          {t('workflows:banner.cancel')}
        </button>
      </div>
    </div>
  );
}
import { copyText, formatBytes, isAndroidPlatform } from '../../platform';
import {
  clearRecentFiles,
  computeRecentFilesStats,
  listRecentFiles,
  RECENT_FILES_UPDATED_EVENT,
  type RecentFilesStats,
} from '../../platform/recentFiles';
import { buildToolSeo, usePageSeo } from '../../platform/seo';
import { useIsToolActive, useToolChainBackTarget } from '../../platform/toolChain';
import {
  isFavoriteTool,
  recordRecentTool,
  toggleFavoriteTool,
  type ToolDescriptor,
} from '../../registry/tools';
import { HeaderSearchBar } from './HeaderSearchBar';
import { OgunLogoMark } from './OgunLogo';
import { ToolIcon } from './ToolIcon';
import { useTheme, type ThemeMode } from './ThemeContext';

export const GITHUB_REPO_URL =
  import.meta.env.VITE_GITHUB_REPO_URL || 'https://github.com/facundoq/ogun';
export const ANDROID_APK_URL =
  import.meta.env.VITE_ANDROID_APK_URL || `${GITHUB_REPO_URL}/releases/latest`;
export const APP_VERSION = __APP_VERSION__;
export const APP_BUILD_TIME = __APP_BUILD_TIME__;
export const APP_GIT_COMMIT = __APP_GIT_COMMIT__;
const FORMATTED_BUILD_TIME = APP_BUILD_TIME.replace('T', ' ').replace(/(?:\.\d+)?Z$/, ' UTC');

export function AppFooter({
  hasMobileActionBar = false,
}: {
  hasMobileActionBar?: boolean;
}) {
  const { t } = useTranslation();
  const shortCommit = APP_GIT_COMMIT.slice(0, 7);

  return (
    <footer
      className={`border-t border-border-default bg-surface-canvas/80 ${
        hasMobileActionBar ? 'pb-24 lg:pb-0' : ''
      }`}
    >
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-x-3 gap-y-1 px-4 py-3 font-mono text-xs tabular-nums text-text-muted sm:justify-between sm:px-6">
        <span>
          {t('app.build')}{' '}
          <strong className="font-semibold text-text-primary">v{APP_VERSION}</strong>
        </span>
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
          <Link
            to="/privacy"
            className="inline-flex min-h-7 items-center rounded px-1 text-text-muted hover:text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            {t('app.privacyPolicy')}
          </Link>
          <span>
            {t('app.built')} <span dir="ltr">{FORMATTED_BUILD_TIME}</span>
          </span>
          <span>
            {t('app.commit')}{' '}
            {APP_GIT_COMMIT !== 'dev' ? (
              <a
                dir="ltr"
                href={`${GITHUB_REPO_URL}/commit/${APP_GIT_COMMIT}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-7 items-center rounded px-1 text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                {shortCommit}
              </a>
            ) : (
              <span dir="ltr" className="text-text-primary">
                {shortCommit}
              </span>
            )}
          </span>
        </div>
      </div>
    </footer>
  );
}

interface AppBarProps {
  showBack?: boolean;
  showLocalBadge?: boolean;
  compact?: boolean;
  hideFloatingFullscreenExit?: boolean;
  searchQuery?: string;
  onSearchChange?: (value: string) => void;
}

const THEME_OPTIONS: readonly {
  value: ThemeMode;
  labelKey: 'config.themeSystem' | 'config.themeLight' | 'config.themeDark';
  Icon: typeof Sun;
}[] = [
  { value: 'system', labelKey: 'config.themeSystem', Icon: Monitor },
  { value: 'light', labelKey: 'config.themeLight', Icon: Sun },
  { value: 'dark', labelKey: 'config.themeDark', Icon: Moon },
];

export function GlobalAppBar({
  showBack = false,
  showLocalBadge = false,
  compact = false,
  hideFloatingFullscreenExit = false,
  searchQuery,
  onSearchChange,
}: AppBarProps) {
  const { t } = useTranslation();
  const [configOpen, setConfigOpen] = useState(false);
  const [wasmInfoOpen, setWasmInfoOpen] = useState(false);
  const [recentStats, setRecentStats] = useState<RecentFilesStats>({
    entryCount: 0,
    linkedCount: 0,
    savedCount: 0,
    storedBytes: 0,
  });
  const isToolActive = useIsToolActive();
  const chainBackTarget = useToolChainBackTarget();
  const navigate = useNavigate();
  const {
    mode,
    setMode,
    showCliCommand,
    setShowCliCommand,
    fullscreen,
    setFullscreen,
    recentFilesMaxMb,
    setRecentFilesMaxMb,
    locale,
    setLocale,
  } = useTheme();
  const systemLocaleMeta = getLocaleMeta(detectSystemLocale());
  const showAndroidApk = isAndroidPlatform();
  const updateState = useAppUpdateState();

  useEffect(() => {
    if (!configOpen) return;
    let active = true;
    const loadStats = () => {
      void listRecentFiles().then((items) => {
        if (active) setRecentStats(computeRecentFilesStats(items));
      });
    };
    loadStats();
    window.addEventListener(RECENT_FILES_UPDATED_EVENT, loadStats);
    return () => {
      active = false;
      window.removeEventListener(RECENT_FILES_UPDATED_EVENT, loadStats);
    };
  }, [configOpen]);

  useEffect(() => {
    if (fullscreen || !isToolActive) {
      setConfigOpen(false);
    }
  }, [fullscreen, isToolActive]);

  useEffect(() => {
    if (!configOpen || !isToolActive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setConfigOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [configOpen, isToolActive]);

  const toggleConfig = () => {
    setConfigOpen((prev) => {
      const next = !prev;
      if (next && typeof window !== 'undefined' && window.scrollY > 40) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
      return next;
    });
  };

  if (fullscreen) {
    if (hideFloatingFullscreenExit) return null;
    return (
      <button
        type="button"
        data-testid="floating-fullscreen-exit"
        aria-label={t('config.exitFullscreen')}
        title={t('config.exitFullscreenTitle')}
        onClick={() => setFullscreen(false)}
        className="fixed right-3 top-[calc(env(safe-area-inset-top)+0.75rem)] z-50 inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-border-strong bg-surface-card/90 px-3 text-xs font-semibold text-text-primary shadow-lg backdrop-blur-sm transition-colors hover:border-accent hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <Minimize className="h-4 w-4" aria-hidden="true" />
        <span>{t('config.exitFullscreen')}</span>
      </button>
    );
  }

  return (
    <>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-3 focus:z-50 focus:rounded-xl focus:border focus:border-accent focus:bg-surface-card focus:px-4 focus:py-2.5 focus:text-sm focus:font-semibold focus:text-text-primary focus:shadow-lg focus:outline-none focus:ring-2 focus:ring-accent"
      >
        {t('app.skipToMain')}
      </a>
      <header className="sticky top-0 z-30 border-b border-border-default bg-surface-canvas/90 backdrop-blur-sm pt-[env(safe-area-inset-top)]">
        <div
          className={`mx-auto flex max-w-6xl items-center gap-2 sm:gap-3 ${
            compact ? 'px-3 py-1.5 sm:px-4' : 'px-4 py-2.5 sm:px-6'
          }`}
        >
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {showBack &&
              (chainBackTarget ? (
                <button
                  type="button"
                  onClick={() => navigate(-1)}
                  aria-label={t('app.backToTool', { toolName: chainBackTarget.toolName })}
                  title={t('app.backToTool', { toolName: chainBackTarget.toolName })}
                  className={`inline-flex ${
                    compact ? 'min-h-10 min-w-10' : 'min-h-11 min-w-11'
                  } items-center justify-center rounded-xl border border-border-default bg-surface-card text-text-primary hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent`}
                >
                  <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
                </button>
              ) : (
                <Link
                  to="/"
                  aria-label={t('app.backToAll')}
                  className={`inline-flex ${
                    compact ? 'min-h-10 min-w-10' : 'min-h-11 min-w-11'
                  } items-center justify-center rounded-xl border border-border-default bg-surface-card text-text-primary hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent`}
                >
                  <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
                </Link>
              ))}
            <Link
              to="/"
              aria-label={t('app.homeAria')}
              className={`inline-flex ${
                compact ? 'min-h-10' : 'min-h-11'
              } items-center gap-2 rounded-xl px-1.5 sm:px-2 font-semibold tracking-tight text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent`}
            >
              <OgunLogoMark />
              <span className="hidden sm:inline text-base">{t('app.name')}</span>
            </Link>
          </div>

          <HeaderSearchBar query={searchQuery} onQueryChange={onSearchChange} />

          <Link
            to="/workflows"
            aria-label={t('nav.openWorkflows')}
            title={t('nav.workflowsTitle')}
            className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl border border-border-default bg-surface-card px-3 text-xs font-semibold text-text-primary transition-colors hover:border-accent hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <Workflow className="h-4 w-4 text-accent" aria-hidden="true" />
            <span className="hidden sm:inline">{t('nav.workflows')}</span>
          </Link>

          <button
            type="button"
            onClick={toggleConfig}
            aria-expanded={configOpen}
            aria-controls="ogun-config-panel"
            aria-label={t('nav.configuration')}
            title={t('nav.openConfig')}
            className={`inline-flex ${
              compact ? 'min-h-10 min-w-10' : 'min-h-11 min-w-11'
            } shrink-0 items-center justify-center gap-2 rounded-xl border px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
              configOpen
                ? 'border-accent/50 bg-accent-soft text-accent'
                : 'border-border-default bg-surface-card text-text-primary hover:border-border-strong'
            }`}
          >
            <Settings className="h-4 w-4 text-accent" aria-hidden="true" />
            <span className="hidden sm:inline">{t('nav.config')}</span>
          </button>
        </div>
      </header>

      {configOpen && (
        <section
          id="ogun-config-panel"
          aria-label={t('nav.configuration')}
          className="border-b border-border-strong bg-surface-config"
        >
          <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-4 sm:px-6">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Settings className="h-4 w-4 text-accent" aria-hidden="true" />
                <p className="text-xs font-semibold uppercase tracking-wider text-text-primary">
                  {t('nav.configuration')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConfigOpen(false)}
                aria-label={t('nav.closeConfig')}
                className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg border border-border-default bg-surface-card text-text-muted hover:border-border-strong hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-4">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="text-xs font-medium text-text-muted">{t('config.theme')}</span>
                  <div
                    role="group"
                    aria-label={t('config.theme')}
                    className="inline-flex items-center gap-1 rounded-xl border border-border-default bg-surface-card p-1"
                  >
                    {THEME_OPTIONS.map(({ value, labelKey, Icon }) => {
                      const active = mode === value;
                      return (
                        <button
                          key={value}
                          type="button"
                          onClick={() => setMode(value)}
                          aria-pressed={active}
                          className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                            active
                              ? 'bg-accent-soft text-accent'
                              : 'text-text-muted hover:text-text-primary'
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{t(labelKey)}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border-default bg-surface-card px-3.5 text-xs font-medium text-text-primary">
                  <Globe className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                  <label htmlFor="ogun-language-select" className="text-text-muted">
                    {t('config.language')}
                  </label>
                  <select
                    id="ogun-language-select"
                    aria-label={t('config.languageAria')}
                    value={locale}
                    onChange={(e) => setLocale(e.target.value as LocalePreference)}
                    className="rounded-lg border border-border-default bg-surface-subtle px-2 py-1 text-xs text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
                  >
                    <option value="system">
                      {t('config.languageSystem', { language: systemLocaleMeta.nativeName })}
                    </option>
                    {SUPPORTED_LOCALES.map((loc) => (
                      <option key={loc.code} value={loc.code}>
                        {loc.nativeName}
                      </option>
                    ))}
                  </select>
                </div>

                <label
                  htmlFor="ogun-show-cli-toggle"
                  className="inline-flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl border border-border-default bg-surface-card px-3.5 text-xs font-medium text-text-primary hover:border-border-strong"
                >
                  <Terminal className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                  <span>{t('config.showCli')}</span>
                  <button
                    id="ogun-show-cli-toggle"
                    type="button"
                    role="switch"
                    aria-checked={showCliCommand}
                    onClick={() => setShowCliCommand(!showCliCommand)}
                    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface-card ${
                      showCliCommand
                        ? 'border-accent bg-accent'
                        : 'border-border-strong bg-surface-subtle'
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 rounded-full transition-transform ${
                        showCliCommand
                          ? 'translate-x-4 rtl:-translate-x-4 bg-accent-foreground'
                          : 'translate-x-0.5 rtl:-translate-x-0.5 bg-text-muted'
                      }`}
                    />
                  </button>
                </label>

                <label
                  htmlFor="ogun-fullscreen-toggle"
                  className="inline-flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl border border-border-default bg-surface-card px-3.5 text-xs font-medium text-text-primary hover:border-border-strong"
                >
                  {fullscreen ? (
                    <Minimize className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                  ) : (
                    <Maximize className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                  )}
                  <span>{t('config.fullscreenMode')}</span>
                  <button
                    id="ogun-fullscreen-toggle"
                    type="button"
                    role="switch"
                    aria-checked={fullscreen}
                    onClick={() => {
                      const next = !fullscreen;
                      if (next) setConfigOpen(false);
                      setFullscreen(next);
                    }}
                    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface-card ${
                      fullscreen
                        ? 'border-accent bg-accent'
                        : 'border-border-strong bg-surface-subtle'
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 rounded-full transition-transform ${
                        fullscreen
                          ? 'translate-x-4 rtl:-translate-x-4 bg-accent-foreground'
                          : 'translate-x-0.5 rtl:-translate-x-0.5 bg-text-muted'
                      }`}
                    />
                  </button>
                </label>

                <div className="inline-flex min-h-11 flex-wrap items-center gap-2 rounded-xl border border-border-default bg-surface-card px-3.5 text-xs font-medium text-text-primary">
                  <label htmlFor="ogun-recent-max-select" className="text-text-muted">
                    {t('config.recentFilesMax')}
                  </label>
                  <select
                    id="ogun-recent-max-select"
                    aria-label={t('config.recentFilesMaxAria')}
                    value={String(recentFilesMaxMb)}
                    onChange={(e) => setRecentFilesMaxMb(Number(e.target.value))}
                    className="rounded-lg border border-border-default bg-surface-subtle px-2 py-1 font-mono text-xs text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
                  >
                    <option value="0">{t('config.linksOnly')}</option>
                    <option value="25">25 MB</option>
                    <option value="50">50 MB</option>
                    <option value="100">100 MB</option>
                    <option value="250">250 MB</option>
                    <option value="500">500 MB</option>
                    <option value="1024">1 GB</option>
                  </select>
                  <span className="font-mono text-[11px] tabular-nums text-text-muted">
                    {t('config.used', { size: formatBytes(recentStats.storedBytes) })}
                  </span>
                  {recentStats.entryCount > 0 && (
                    <button
                      type="button"
                      onClick={() => void clearRecentFiles()}
                      className="rounded-md border border-border-default bg-surface-subtle px-2 py-0.5 text-[11px] font-medium text-text-muted hover:border-border-strong hover:text-status-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    >
                      {t('config.clear')}
                    </button>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {showAndroidApk && (
                  <a
                    href={ANDROID_APK_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={t('config.androidApkTitle')}
                    className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border-default bg-surface-card px-3.5 text-xs font-medium text-text-primary hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    <Smartphone className="h-4 w-4 text-accent" aria-hidden="true" />
                    <span>{t('config.androidApk')}</span>
                  </a>
                )}

                <a
                  href={GITHUB_REPO_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={t('config.githubTitle')}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border-default bg-surface-card px-3.5 text-xs font-medium text-text-primary hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <Github className="h-4 w-4 text-accent" aria-hidden="true" />
                  <span>{t('config.github')}</span>
                </a>

                <Link
                  to="/workflows"
                  onClick={() => setConfigOpen(false)}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border-default bg-surface-card px-3.5 text-xs font-medium text-text-primary hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <Workflow className="h-4 w-4 text-accent" aria-hidden="true" />
                  <span>{t('nav.workflows')}</span>
                </Link>

                <Link
                  to="/privacy"
                  onClick={() => setConfigOpen(false)}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border-default bg-surface-card px-3.5 text-xs font-medium text-text-primary hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <ShieldCheck className="h-4 w-4 text-accent" aria-hidden="true" />
                  <span>{t('app.privacyPolicy')}</span>
                </Link>

                <a
                  href={`${GITHUB_REPO_URL}/releases/latest`}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={t('config.cliTitle')}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-border-default bg-surface-card px-3.5 font-mono text-xs font-medium text-text-primary hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <Terminal className="h-4 w-4 text-accent" aria-hidden="true" />
                  <span>{t('config.cli')}</span>
                </a>
              </div>
            </div>

            <div className="flex flex-col gap-2 border-t border-border-default/60 pt-3 text-xs text-text-muted">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  {showLocalBadge && (
                    <span className="inline-flex min-h-7 items-center gap-1.5 rounded-lg border border-border-default bg-surface-card px-2.5 text-xs font-medium text-text-primary">
                      <Lock className="h-3.5 w-3.5 text-status-success" aria-hidden="true" />
                      {t('app.local')}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1.5">
                    <span>{t('config.poweredByWasm')}</span>
                    <button
                      type="button"
                      onClick={() => setWasmInfoOpen((v) => !v)}
                      aria-expanded={wasmInfoOpen}
                      aria-label={t('config.wasmInfoAria')}
                      title={t('config.wasmInfoAria')}
                      className={`inline-flex h-6 w-6 items-center justify-center rounded-md border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                        wasmInfoOpen
                          ? 'border-accent/40 bg-accent-soft text-accent'
                          : 'border-border-default bg-surface-card text-text-muted hover:border-border-strong hover:text-text-primary'
                      }`}
                    >
                      <Info className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs tabular-nums text-text-muted">
                    {t('app.name')}{' '}
                    <strong className="font-semibold text-text-primary" dir="ltr">
                      v{APP_VERSION}
                    </strong>{' '}
                    · <span dir="ltr">{FORMATTED_BUILD_TIME}</span>
                  </span>
                  {updateState.supported && (
                    <button
                      type="button"
                      disabled={
                        updateState.phase === 'checking' ||
                        updateState.phase === 'updating' ||
                        updateState.phase === 'applying'
                      }
                      onClick={() => {
                        if (updateState.phase === 'ready') {
                          applyPendingUpdate();
                        } else {
                          void checkForAppUpdate({ manual: true });
                        }
                      }}
                      className={`inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-60 ${
                        updateState.phase === 'ready'
                          ? 'border-accent/50 bg-accent-soft text-accent hover:bg-accent hover:text-accent-foreground'
                          : 'border-border-default bg-surface-card text-text-primary hover:border-border-strong'
                      }`}
                    >
                      <RefreshCw
                        className={`h-3 w-3 ${
                          updateState.phase === 'checking' || updateState.phase === 'updating'
                            ? 'animate-spin'
                            : ''
                        }`}
                        aria-hidden="true"
                      />
                      <span>
                        {updateState.phase === 'ready'
                          ? t('config.updates.reload')
                          : updateState.phase === 'checking'
                            ? t('config.updates.checking')
                            : updateState.phase === 'updating' || updateState.phase === 'applying'
                              ? t('config.updates.updating')
                              : updateState.phase === 'up-to-date'
                                ? t('config.updates.upToDate')
                                : updateState.phase === 'offline'
                                  ? t('config.updates.offline')
                                  : t('config.updates.check')}
                      </span>
                    </button>
                  )}
                </div>
              </div>

              {wasmInfoOpen && (
                <div
                  role="note"
                  className="rounded-xl border border-border-default bg-surface-card px-3.5 py-2.5 text-xs leading-relaxed text-text-muted"
                >
                  <Trans
                    i18nKey="config.wasmNote"
                    components={{
                      strong: <strong className="font-semibold text-text-primary" />,
                    }}
                  />
                </div>
              )}
            </div>
          </div>
        </section>
      )}
    </>
  );
}

interface ToolShellProps {
  tool: ToolDescriptor;
  cliCommand?: string;
  inputPanel: ReactNode;
  outputPanel: ReactNode;
  /** Primary action controls rendered directly between input and output */
  actionBar?: ReactNode;
  /** @deprecated Use actionBar instead; rendered between input and output */
  mobileActionBar?: ReactNode;
  layout?: 'split' | 'stacked' | 'studio';
  fixedViewport?: boolean;
  hideAppBar?: boolean;
  hideFloatingFullscreenExit?: boolean;
}

export function ToolShell({
  tool,
  cliCommand,
  inputPanel,
  outputPanel,
  actionBar,
  mobileActionBar,
  layout = 'split',
  fixedViewport = false,
  hideAppBar = false,
  hideFloatingFullscreenExit = false,
}: ToolShellProps) {
  const { t } = useTranslation(['common', 'registry']);
  const { showCliCommand, fullscreen } = useTheme();
  const hideChrome = fixedViewport || fullscreen;
  const [favorite, setFavorite] = useState(() => isFavoriteTool(tool.id));
  const [cliCopied, setCliCopied] = useState(false);
  const [cliInfoOpen, setCliInfoOpen] = useState(false);

  usePageSeo(buildToolSeo(tool));

  useEffect(() => {
    recordRecentTool(tool.id);
    setFavorite(isFavoriteTool(tool.id));
    setCliInfoOpen(false);
  }, [tool.id]);

  const handleToggleFavorite = () => {
    const next = toggleFavoriteTool(tool.id);
    setFavorite(next.includes(tool.id));
  };

  const handleCopyCli = async () => {
    if (!cliCommand) return;
    const ok = await copyText(cliCommand);
    if (ok) {
      setCliCopied(true);
      setTimeout(() => setCliCopied(false), 1800);
    }
  };

  const middleActions = actionBar ?? mobileActionBar;

  return (
    <div
      data-viewport-locked={fixedViewport ? 'true' : undefined}
      className={
        fixedViewport
          ? 'h-dvh overflow-hidden flex flex-col bg-surface-canvas text-text-primary'
          : 'min-h-dvh flex flex-col bg-surface-canvas text-text-primary'
      }
    >
      {!hideAppBar && (
        <GlobalAppBar
          showBack
          showLocalBadge
          compact={fixedViewport}
          hideFloatingFullscreenExit={hideFloatingFullscreenExit}
        />
      )}

      <main
        id="main-content"
        tabIndex={-1}
        className={`mx-auto w-full flex-1 focus:outline-none ${
          fixedViewport
            ? 'flex min-h-0 flex-col overflow-hidden max-w-none px-0 py-0'
            : layout === 'studio'
              ? 'max-w-none px-0 py-0 pb-2'
              : 'max-w-6xl px-4 py-4 sm:px-6 sm:py-6 pb-8'
        }`}
      >
        {/* Tool Header */}
        {hideChrome ? (
          <h1 className="sr-only">{getLocalizedToolName(tool)}</h1>
        ) : (
          <div className={layout === 'studio' ? 'px-3 py-2' : 'mb-5'}>
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <ToolIcon name={tool.icon} category={tool.category} size="lg" badge />
                <h1
                  className={`font-semibold tracking-tight text-text-primary ${
                    layout === 'studio' ? 'text-lg sm:text-xl' : 'text-xl sm:text-2xl'
                  }`}
                >
                  {getLocalizedToolName(tool)}
                </h1>
              </div>
              <button
                type="button"
                onClick={handleToggleFavorite}
                aria-pressed={favorite}
                aria-label={favorite ? t('home.removeFavoriteShort') : t('home.addFavoriteShort')}
                title={favorite ? t('home.removeFavoriteShort') : t('home.addFavoriteShort')}
                className={`inline-flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-xl border px-3 gap-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                  favorite
                    ? 'border-status-warning/50 bg-status-warning/10 text-status-warning hover:bg-status-warning/15'
                    : 'border-border-default bg-surface-card text-text-muted hover:border-border-strong hover:text-text-primary'
                }`}
              >
                <Star className={`h-4 w-4 ${favorite ? 'fill-current' : ''}`} aria-hidden="true" />
                <span className="hidden sm:inline">
                  {favorite ? t('home.favorited') : t('home.favorite')}
                </span>
              </button>
            </div>
            <p
              className={
                layout === 'studio'
                  ? 'hidden sm:block mt-0.5 text-xs text-text-muted'
                  : 'mt-1 text-sm text-text-muted'
              }
            >
              {getLocalizedToolDescription(tool)}
            </p>
          </div>
        )}

        {layout === 'studio' ? (
          <div className="px-3">
            <WorkflowInteractionBanner toolId={tool.id} />
          </div>
        ) : (
          <WorkflowInteractionBanner toolId={tool.id} />
        )}

        {/* Workbench Grid — Action bar sits directly between Input and Output */}
        {layout === 'studio' ? (
          <div
            className={
              fixedViewport
                ? 'flex flex-1 min-h-0 flex-col overflow-hidden'
                : 'flex flex-col gap-0'
            }
          >
            {inputPanel}
          </div>
        ) : layout === 'split' ? (
          middleActions ? (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,5fr)_auto_minmax(0,7fr)] items-start">
              <div className="flex flex-col gap-4">{inputPanel}</div>
              <div className="flex items-center justify-center lg:sticky lg:top-20 lg:self-start lg:pt-2">
                {middleActions}
              </div>
              <div data-slot="output-panel" className="flex flex-col gap-4">
                {outputPanel}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-start">
              <div className="flex flex-col gap-4 lg:col-span-5">{inputPanel}</div>
              <div data-slot="output-panel" className="flex flex-col gap-4 lg:col-span-7">
                {outputPanel}
              </div>
            </div>
          )
        ) : (
          <div className="flex flex-col gap-5">
            {inputPanel}
            {middleActions && <div className="flex justify-center">{middleActions}</div>}
            <div data-slot="output-panel" className="flex flex-col gap-4">
              {outputPanel}
            </div>
          </div>
        )}

        {cliCommand && showCliCommand && (
          <section
            aria-label="CLI command"
            className="mt-6 rounded-2xl border border-border-default bg-surface-card px-4 py-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                <span className="inline-flex shrink-0 items-center gap-1.5 font-mono text-xs font-semibold text-text-primary">
                  <Terminal className="h-4 w-4 text-accent" aria-hidden="true" />
                  CLI
                </span>
                <button
                  type="button"
                  onClick={() => setCliInfoOpen((v) => !v)}
                  aria-expanded={cliInfoOpen}
                  aria-label="About ogun CLI"
                  title="About ogun command-line app"
                  className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                    cliInfoOpen
                      ? 'border-accent/50 bg-accent-soft text-accent'
                      : 'border-border-default bg-surface-subtle text-text-muted hover:border-border-strong hover:text-text-primary'
                  }`}
                >
                  <Info className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <code className="min-w-0 flex-1 overflow-x-auto rounded-lg border border-border-default/70 bg-surface-subtle px-3 py-2 font-mono text-xs text-text-primary whitespace-nowrap">
                  $ {cliCommand}
                </code>
              </div>
              <button
                type="button"
                onClick={() => void handleCopyCli()}
                aria-label={cliCopied ? 'CLI command copied' : 'Copy CLI command'}
                className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg border border-border-default bg-surface-subtle px-3 text-xs font-medium text-text-primary hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                {cliCopied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-status-success" aria-hidden="true" />
                    <span className="text-status-success">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    Copy
                  </>
                )}
              </button>
            </div>

            {cliInfoOpen && (
              <div className="mt-3 rounded-xl border border-border-default bg-surface-subtle px-3.5 py-2.5 text-xs leading-relaxed text-text-muted">
                <strong className="font-semibold text-text-primary">Ogun Tools</strong> is also available
                as a standalone command-line app (<code className="font-mono text-[11px]">ogun</code>) that you can run directly in your terminal for
                local scripts and batch workflows.{' '}
                <a
                  href={`${GITHUB_REPO_URL}/releases/latest`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  Download the CLI binary
                </a>
                .
              </div>
            )}
          </section>
        )}
      </main>

      {!hideChrome && <AppFooter />}
    </div>
  );
}
