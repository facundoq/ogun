import {
  ArrowLeft,
  Check,
  Copy,
  Github,
  HardDrive,
  Lock,
  Monitor,
  Moon,
  Settings,
  Smartphone,
  Star,
  Sun,
  Terminal,
  WifiOff,
  X,
} from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { copyText } from '../../platform';
import {
  isFavoriteTool,
  recordRecentTool,
  toggleFavoriteTool,
  type ToolDescriptor,
} from '../../registry/tools';
import { HeaderSearchBar } from './HeaderSearchBar';
import { OgunLogoMark } from './OgunLogo';
import { ToolIcon } from './ToolIcon';
import { useOnlineStatus, useTheme, type ThemeMode } from './ThemeContext';

export const GITHUB_REPO_URL =
  import.meta.env.VITE_GITHUB_REPO_URL || 'https://github.com/facundoq/ogun';
export const ANDROID_APK_URL =
  import.meta.env.VITE_ANDROID_APK_URL || `${GITHUB_REPO_URL}/releases/latest`;
export const APP_VERSION = __APP_VERSION__;
export const APP_BUILD_TIME = __APP_BUILD_TIME__;
export const APP_GIT_COMMIT = __APP_GIT_COMMIT__;

export function AppFooter({
  hasMobileActionBar = false,
  showLocalBadge = false,
  cliCommand,
}: {
  hasMobileActionBar?: boolean;
  showLocalBadge?: boolean;
  cliCommand?: string;
}) {
  const [cliOpen, setCliOpen] = useState(false);
  const [cliCopied, setCliCopied] = useState(false);
  const [versionOpen, setVersionOpen] = useState(false);

  const shortCommit = APP_GIT_COMMIT.slice(0, 7);
  const formattedBuildTime = APP_BUILD_TIME.replace('T', ' ').replace(/\.\d+Z$/, ' UTC');

  const handleCopyCli = async () => {
    if (!cliCommand) return;
    const ok = await copyText(cliCommand);
    if (ok) {
      setCliCopied(true);
      setTimeout(() => setCliCopied(false), 1800);
    }
  };

  return (
    <footer
      className={`border-t border-border-default bg-surface-canvas/80 ${
        hasMobileActionBar ? 'pb-24 lg:pb-0' : ''
      }`}
    >
      <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-4 sm:px-6">
        {cliCommand && cliOpen && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-border-default bg-surface-card px-4 py-3">
            <code className="overflow-x-auto font-mono text-xs text-text-primary whitespace-nowrap">
              $ {cliCommand}
            </code>
            <button
              type="button"
              onClick={() => void handleCopyCli()}
              className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg border border-border-default bg-surface-subtle px-3 text-xs font-medium text-text-primary hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              {cliCopied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-status-success" />
                  <span className="text-status-success">Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  Copy
                </>
              )}
            </button>
          </div>
        )}

        {versionOpen && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border-default bg-surface-card px-4 py-2.5 text-xs text-text-muted">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono tabular-nums">
              <span>
                <span className="text-text-muted/80">Version:</span>{' '}
                <strong className="font-semibold text-text-primary">v{APP_VERSION}</strong>
              </span>
              <span>
                <span className="text-text-muted/80">Built:</span>{' '}
                <span className="text-text-primary">{formattedBuildTime}</span>
              </span>
              <span>
                <span className="text-text-muted/80">Commit:</span>{' '}
                {APP_GIT_COMMIT !== 'dev' ? (
                  <a
                    href={`${GITHUB_REPO_URL}/commit/${APP_GIT_COMMIT}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-accent hover:underline"
                  >
                    {shortCommit}
                  </a>
                ) : (
                  <span className="text-text-primary">{shortCommit}</span>
                )}
              </span>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={ANDROID_APK_URL}
              target="_blank"
              rel="noopener noreferrer"
              title="Download the Android APK from GitHub Releases"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border-default bg-surface-card px-3.5 text-xs font-medium text-text-primary hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <Smartphone className="h-4 w-4 text-accent" aria-hidden="true" />
              <span>Android APK</span>
            </a>

            <a
              href={GITHUB_REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              title="View Ogun source code on GitHub"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border-default bg-surface-card px-3.5 text-xs font-medium text-text-primary hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <Github className="h-4 w-4 text-accent" aria-hidden="true" />
              <span>GitHub</span>
            </a>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {showLocalBadge && (
              <span className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-border-default bg-surface-card px-3 text-xs font-medium text-text-muted">
                <Lock className="h-3.5 w-3.5 text-status-success" aria-hidden="true" />
                Local
              </span>
            )}

            {cliCommand && (
              <button
                type="button"
                onClick={() => setCliOpen((v) => !v)}
                aria-expanded={cliOpen}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-border-default bg-surface-card px-3 font-mono text-xs text-text-muted hover:border-border-strong hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
                <span>CLI</span>
              </button>
            )}

            <span className="px-1 text-xs text-text-muted">
              Powered by Rust WebAssembly
              {!cliCommand && (
                <>
                  {' '}
                  ·{' '}
                  <a
                    href={`${GITHUB_REPO_URL}/releases/latest`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-mono hover:text-text-primary hover:underline"
                  >
                    CLI
                  </a>
                </>
              )}{' '}
              ·{' '}
              <button
                type="button"
                onClick={() => setVersionOpen((v) => !v)}
                aria-expanded={versionOpen}
                title="Show build date, time, and commit"
                className="font-mono tabular-nums hover:text-text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded"
              >
                v{APP_VERSION}
              </button>
            </span>
          </div>
        </div>
      </div>
    </footer>
  );
}

interface AppBarProps {
  showBack?: boolean;
  searchQuery?: string;
  onSearchChange?: (value: string) => void;
}

const THEME_OPTIONS: readonly { value: ThemeMode; label: string; Icon: typeof Sun }[] = [
  { value: 'system', label: 'System', Icon: Monitor },
  { value: 'light', label: 'Light', Icon: Sun },
  { value: 'dark', label: 'Dark', Icon: Moon },
];

export function GlobalAppBar({
  showBack = false,
  searchQuery,
  onSearchChange,
}: AppBarProps) {
  const [configOpen, setConfigOpen] = useState(false);
  const online = useOnlineStatus();
  const { mode, setMode } = useTheme();

  useEffect(() => {
    if (!configOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setConfigOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [configOpen]);

  const toggleConfig = () => {
    setConfigOpen((prev) => {
      const next = !prev;
      if (next && typeof window !== 'undefined' && window.scrollY > 40) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
      return next;
    });
  };

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-border-default bg-surface-canvas/90 backdrop-blur-sm pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex max-w-6xl items-center gap-2 sm:gap-3 px-4 py-2.5 sm:px-6">
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {showBack && (
              <Link
                to="/"
                aria-label="Back to all tools"
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-border-default bg-surface-card text-text-primary hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <ArrowLeft className="h-4 w-4" />
              </Link>
            )}
            <Link
              to="/"
              aria-label="Ogun home"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl px-1.5 sm:px-2 font-semibold tracking-tight text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <OgunLogoMark />
              <span className="hidden sm:inline text-base">Ogun</span>
            </Link>
          </div>

          <HeaderSearchBar query={searchQuery} onQueryChange={onSearchChange} />

          <button
            type="button"
            onClick={toggleConfig}
            aria-expanded={configOpen}
            aria-controls="ogun-config-panel"
            aria-label={online ? 'Configuration' : 'Configuration (Offline)'}
            title={online ? 'Open configuration' : 'Open configuration (Offline mode active)'}
            className={`inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-xl border px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
              configOpen
                ? 'border-accent/50 bg-accent-soft text-accent'
                : 'border-border-default bg-surface-card text-text-primary hover:border-border-strong'
            }`}
          >
            {online ? (
              <Settings className="h-4 w-4 text-accent" aria-hidden="true" />
            ) : (
              <WifiOff className="h-4 w-4 text-status-warning" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">Config</span>
          </button>
        </div>
      </header>

      {configOpen && (
        <section
          id="ogun-config-panel"
          aria-label="Configuration"
          className="border-b border-border-strong bg-surface-config"
        >
          <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-4 sm:px-6">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Settings className="h-4 w-4 text-accent" aria-hidden="true" />
                <h2 className="text-xs font-semibold uppercase tracking-wider text-text-primary">
                  Configuration
                </h2>
                {!online && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-status-warning/40 bg-status-warning/10 px-2 py-0.5 text-[11px] font-medium text-status-warning">
                    <WifiOff className="h-3 w-3" aria-hidden="true" />
                    Offline
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setConfigOpen(false)}
                aria-label="Close configuration"
                className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg border border-border-default bg-surface-card text-text-muted hover:border-border-strong hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="text-xs font-medium text-text-muted">Theme</span>
                <div
                  role="group"
                  aria-label="Theme"
                  className="inline-flex items-center gap-1 rounded-xl border border-border-default bg-surface-card p-1"
                >
                  {THEME_OPTIONS.map(({ value, label, Icon }) => {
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
                        <span>{label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Link
                  to="/offline"
                  onClick={() => setConfigOpen(false)}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border-default bg-surface-card px-3.5 text-xs font-medium text-text-primary hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  {online ? (
                    <HardDrive className="h-4 w-4 text-accent" aria-hidden="true" />
                  ) : (
                    <WifiOff className="h-4 w-4 text-status-warning" aria-hidden="true" />
                  )}
                  <span>{online ? 'Offline Packs & Models' : 'Offline Packs & Models (Offline)'}</span>
                </Link>
              </div>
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
  layout?: 'split' | 'stacked';
}

export function ToolShell({
  tool,
  cliCommand,
  inputPanel,
  outputPanel,
  actionBar,
  mobileActionBar,
  layout = 'split',
}: ToolShellProps) {
  const [favorite, setFavorite] = useState(() => isFavoriteTool(tool.id));

  useEffect(() => {
    recordRecentTool(tool.id);
    setFavorite(isFavoriteTool(tool.id));
  }, [tool.id]);

  const handleToggleFavorite = () => {
    const next = toggleFavoriteTool(tool.id);
    setFavorite(next.includes(tool.id));
  };

  const middleActions = actionBar ?? mobileActionBar;

  return (
    <div className="min-h-dvh flex flex-col bg-surface-canvas text-text-primary">
      <GlobalAppBar showBack />

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-4 sm:px-6 sm:py-6 pb-8">
        {/* Tool Header */}
        <div className="mb-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <ToolIcon name={tool.icon} category={tool.category} size="lg" badge />
              <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-text-primary">
                {tool.name}
              </h1>
            </div>
            <button
              type="button"
              onClick={handleToggleFavorite}
              aria-pressed={favorite}
              aria-label={favorite ? 'Remove from favorites' : 'Add to favorites'}
              title={favorite ? 'Remove from favorites' : 'Add to favorites'}
              className={`inline-flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-xl border px-3 gap-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                favorite
                  ? 'border-amber-500/40 bg-amber-500/10 text-amber-500 hover:bg-amber-500/15'
                  : 'border-border-default bg-surface-card text-text-muted hover:border-border-strong hover:text-text-primary'
              }`}
            >
              <Star className={`h-4 w-4 ${favorite ? 'fill-current' : ''}`} aria-hidden="true" />
              <span className="hidden sm:inline">{favorite ? 'Favorited' : 'Favorite'}</span>
            </button>
          </div>
          <p className="mt-1 text-sm text-text-muted">{tool.description}</p>
        </div>

        {/* Workbench Grid — Action bar sits directly between Input and Output */}
        {layout === 'split' ? (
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
      </main>

      <AppFooter showLocalBadge cliCommand={cliCommand} />
    </div>
  );
}
