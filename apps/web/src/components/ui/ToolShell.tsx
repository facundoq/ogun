import {
  ArrowLeft,
  Check,
  Copy,
  Github,
  HardDriveDownload,
  Lock,
  Monitor,
  Moon,
  Smartphone,
  Sun,
  Terminal,
  WifiOff,
} from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { copyText } from '../../platform';
import { recordRecentTool, type ToolDescriptor } from '../../registry/tools';
import { HeaderSearchBar } from './HeaderSearchBar';
import { OgunLogoMark } from './OgunLogo';
import { ToolIcon } from './ToolIcon';
import { useOnlineStatus, useTheme } from './ThemeContext';

export const GITHUB_REPO_URL =
  import.meta.env.VITE_GITHUB_REPO_URL || 'https://github.com/facundoq/ogun';
export const ANDROID_APK_URL =
  import.meta.env.VITE_ANDROID_APK_URL || `${GITHUB_REPO_URL}/releases/latest`;
export const APP_VERSION = __APP_VERSION__;

export function AppFooter({
  hasMobileActionBar = false,
  showLocalBadge = false,
  cliCommand,
}: {
  hasMobileActionBar?: boolean;
  showLocalBadge?: boolean;
  cliCommand?: string;
}) {
  const online = useOnlineStatus();
  const { mode, cycleMode } = useTheme();
  const ThemeIcon = mode === 'dark' ? Moon : mode === 'light' ? Sun : Monitor;
  const themeLabel = mode === 'dark' ? 'Dark' : mode === 'light' ? 'Light' : 'System';
  const [cliOpen, setCliOpen] = useState(false);
  const [cliCopied, setCliCopied] = useState(false);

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

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/offline"
              title={
                online
                  ? 'Pre-install offline WASM packs and models'
                  : 'Offline mode active — manage pre-installed packs'
              }
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border-default bg-surface-card px-3.5 text-xs font-medium text-text-primary hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              {online ? (
                <HardDriveDownload className="h-4 w-4 text-accent" aria-hidden="true" />
              ) : (
                <WifiOff className="h-4 w-4 text-status-warning" aria-hidden="true" />
              )}
              <span>{online ? 'Pre-install' : 'Pre-install (Offline)'}</span>
            </Link>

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

            <button
              type="button"
              onClick={cycleMode}
              title={`Theme: ${mode}`}
              aria-label={`Switch theme (current: ${mode})`}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border-default bg-surface-card px-3.5 text-xs font-medium text-text-primary hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <ThemeIcon className="h-4 w-4 text-accent" aria-hidden="true" />
              <span>{themeLabel}</span>
            </button>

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
              · <span className="font-mono tabular-nums">v{APP_VERSION}</span>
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

export function GlobalAppBar({
  showBack = false,
  searchQuery,
  onSearchChange,
}: AppBarProps) {
  return (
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
      </div>
    </header>
  );
}

interface ToolShellProps {
  tool: ToolDescriptor;
  cliCommand?: string;
  inputPanel: ReactNode;
  outputPanel: ReactNode;
  mobileActionBar?: ReactNode;
  layout?: 'split' | 'stacked';
}

export function ToolShell({
  tool,
  cliCommand,
  inputPanel,
  outputPanel,
  mobileActionBar,
  layout = 'split',
}: ToolShellProps) {
  useEffect(() => {
    recordRecentTool(tool.id);
  }, [tool.id]);

  return (
    <div className="min-h-dvh flex flex-col bg-surface-canvas text-text-primary">
      <GlobalAppBar showBack />

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-4 sm:px-6 sm:py-6 pb-28 lg:pb-8">
        {/* Tool Header */}
        <div className="mb-5">
          <div className="flex items-center gap-3">
            <ToolIcon name={tool.icon} size="lg" badge />
            <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-text-primary">
              {tool.name}
            </h1>
          </div>
          <p className="mt-1 text-sm text-text-muted">{tool.description}</p>
        </div>

        {/* 2-Zone Workbench Grid (5/12 + 7/12 on Desktop, Stacked on Mobile) */}
        {layout === 'split' ? (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-start">
            <div className="flex flex-col gap-4 lg:col-span-5">{inputPanel}</div>
            <div className="flex flex-col gap-4 lg:col-span-7">{outputPanel}</div>
          </div>
        ) : (
          <div className="flex flex-col gap-5">
            {inputPanel}
            {outputPanel}
          </div>
        )}
      </main>

      <AppFooter
        hasMobileActionBar={Boolean(mobileActionBar)}
        showLocalBadge
        cliCommand={cliCommand}
      />

      {/* Sticky Mobile Bottom Action Bar */}
      {mobileActionBar && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border-default bg-surface-card/95 px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] shadow-sm backdrop-blur-sm lg:hidden">
          {mobileActionBar}
        </div>
      )}
    </div>
  );
}
