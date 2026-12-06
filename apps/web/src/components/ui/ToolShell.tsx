import {
  ArrowLeft,
  Check,
  Copy,
  HardDriveDownload,
  Lock,
  Monitor,
  Moon,
  Search,
  Smartphone,
  Sun,
  Terminal,
  WifiOff,
} from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { copyText } from '../../platform';
import { recordRecentTool, type ToolDescriptor } from '../../registry/tools';
import { CommandPalette } from './CommandPalette';
import { OgunLogoMark } from './OgunLogo';
import { useOnlineStatus, useTheme } from './ThemeContext';

export const ANDROID_APK_URL =
  import.meta.env.VITE_ANDROID_APK_URL || 'https://github.com/facundoq/ogun/releases/latest';

export function AppFooter({ hasMobileActionBar = false }: { hasMobileActionBar?: boolean }) {
  const online = useOnlineStatus();

  return (
    <footer
      className={`border-t border-border-default bg-surface-canvas/80 ${
        hasMobileActionBar ? 'pb-24 lg:pb-0' : ''
      }`}
    >
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/settings/offline"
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
        </div>

        <span className="text-xs text-text-muted">
          100% local · Zero uploads · Powered by Rust WASM
        </span>
      </div>
    </footer>
  );
}

interface AppBarProps {
  showBack?: boolean;
}

export function GlobalAppBar({ showBack = false }: AppBarProps) {
  const { mode, cycleMode } = useTheme();
  const [paletteOpen, setPaletteOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const ThemeIcon = mode === 'dark' ? Moon : mode === 'light' ? Sun : Monitor;

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-border-default bg-surface-canvas/90 backdrop-blur-sm pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-2.5 sm:px-6">
          <div className="flex items-center gap-2">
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
              className="inline-flex min-h-11 items-center gap-2.5 rounded-xl px-2 font-semibold tracking-tight text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <OgunLogoMark />
              <span className="text-base">Ogun</span>
            </Link>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              aria-label="Search tools (Ctrl+K)"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border-default bg-surface-card px-3 text-xs font-medium text-text-muted hover:border-border-strong hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <Search className="h-4 w-4" />
              <span className="hidden sm:inline">Search tools</span>
              <kbd className="hidden sm:inline rounded border border-border-default bg-surface-subtle px-1.5 py-0.5 font-mono text-[10px]">
                ⌘K
              </kbd>
            </button>

            <button
              type="button"
              onClick={cycleMode}
              title={`Theme: ${mode}`}
              aria-label={`Switch theme (current: ${mode})`}
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-border-default bg-surface-card text-text-primary hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <ThemeIcon className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </>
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
  const [cliOpen, setCliOpen] = useState(false);
  const [cliCopied, setCliCopied] = useState(false);

  useEffect(() => {
    recordRecentTool(tool.id);
  }, [tool.id]);

  const handleCopyCli = async () => {
    if (!cliCommand) return;
    const ok = await copyText(cliCommand);
    if (ok) {
      setCliCopied(true);
      setTimeout(() => setCliCopied(false), 1800);
    }
  };

  return (
    <div className="min-h-dvh flex flex-col bg-surface-canvas text-text-primary">
      <GlobalAppBar showBack />

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-4 sm:px-6 sm:py-6 pb-28 lg:pb-8">
        {/* Tool Header */}
        <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="text-2xl" aria-hidden="true">
                {tool.emoji}
              </span>
              <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-text-primary">
                {tool.name}
              </h1>
            </div>
            <p className="mt-1 text-sm text-text-muted">{tool.description}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border-default bg-surface-card px-2.5 text-xs font-medium text-text-muted">
              <Lock className="h-3.5 w-3.5 text-status-success" aria-hidden="true" />
              Local
            </span>

            {cliCommand && (
              <button
                type="button"
                onClick={() => setCliOpen((v) => !v)}
                aria-expanded={cliOpen}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border-default bg-surface-card px-2.5 font-mono text-xs text-text-primary hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <Terminal className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                <span>CLI</span>
              </button>
            )}
          </div>
        </div>

        {/* Expandable CLI Command Drawer */}
        {cliCommand && cliOpen && (
          <div className="mb-5 flex items-center justify-between gap-3 rounded-xl border border-border-default bg-surface-card px-4 py-3">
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

      <AppFooter hasMobileActionBar={Boolean(mobileActionBar)} />

      {/* Sticky Mobile Bottom Action Bar */}
      {mobileActionBar && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border-default bg-surface-card/95 px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] shadow-sm backdrop-blur-sm lg:hidden">
          {mobileActionBar}
        </div>
      )}
    </div>
  );
}
