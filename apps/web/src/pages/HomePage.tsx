import { ArrowRight, Clock, Lock, Search, Terminal } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AppFooter, GlobalAppBar, OgunHeroLogo } from '../components/ui';
import {
  getRecentToolIds,
  searchTools,
  TOOL_CATEGORIES,
  TOOL_REGISTRY,
  type ToolCategory,
} from '../registry/tools';

export default function HomePage() {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'all' | ToolCategory>('all');

  const recentTools = useMemo(() => {
    const ids = getRecentToolIds();
    return ids
      .map((id) => TOOL_REGISTRY.find((t) => t.id === id))
      .filter((t): t is (typeof TOOL_REGISTRY)[number] => Boolean(t));
  }, []);

  const filtered = useMemo(() => searchTools(query, category), [query, category]);

  return (
    <div className="min-h-dvh flex flex-col bg-surface-canvas text-text-primary">
      <GlobalAppBar />

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
        {/* Search Bar */}
        <section className="mb-6">
          <div className="flex items-center gap-3 rounded-2xl border border-border-default bg-surface-card px-4 py-3 shadow-xs focus-within:border-accent">
            <Search className="h-5 w-5 shrink-0 text-text-muted" aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search tools by name, format, or keyword..."
              aria-label="Filter tools"
              className="w-full bg-transparent text-sm sm:text-base text-text-primary placeholder:text-text-muted focus:outline-none"
            />
          </div>
        </section>

        {/* Recently Used */}
        {recentTools.length > 0 && !query && category === 'all' && (
          <section className="mb-7">
            <div className="mb-2.5 flex items-center gap-2">
              <Clock className="h-4 w-4 text-text-muted" aria-hidden="true" />
              <h2 className="text-xs font-semibold uppercase tracking-wider text-text-muted">
                Recently Used
              </h2>
            </div>
            <div className="flex flex-wrap gap-2">
              {recentTools.map((tool) => (
                <Link
                  key={tool.id}
                  to={tool.path}
                  className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-border-default bg-surface-card px-3.5 py-2 text-sm font-medium text-text-primary hover:border-accent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <span aria-hidden="true">{tool.emoji}</span>
                  <span>{tool.name}</span>
                </Link>
              ))}
            </div>
          </section>
        )}

        {/* Categories & Tool Grid */}
        <section className="mb-10">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-text-muted">
              Categories ({filtered.length})
            </h2>
          </div>

          <div className="mb-5 flex flex-wrap gap-2">
            {TOOL_CATEGORIES.map((cat) => {
              const active = category === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategory(cat.id)}
                  className={`min-h-10 rounded-full border px-4 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                    active
                      ? 'border-accent bg-accent-soft text-accent'
                      : 'border-border-default bg-surface-card text-text-muted hover:border-border-strong hover:text-text-primary'
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>

          {filtered.length === 0 ? (
            <div className="rounded-2xl border border-border-default bg-surface-card p-10 text-center text-sm text-text-muted">
              No tools matched "{query}". Try searching for "hash", "uuid", or "gif".
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filtered.map((tool) => (
                <Link
                  key={tool.id}
                  to={tool.path}
                  className="group flex flex-col justify-between rounded-2xl border border-border-default bg-surface-card p-5 transition-colors hover:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-2xl" aria-hidden="true">
                        {tool.emoji}
                      </span>
                      <span className="rounded-lg border border-border-default bg-surface-subtle px-2 py-0.5 font-mono text-[11px] uppercase text-text-muted">
                        {tool.engineDomain}
                      </span>
                    </div>
                    <h3 className="mt-3 text-base font-semibold tracking-tight text-text-primary group-hover:text-accent transition-colors">
                      {tool.name}
                    </h3>
                    <p className="mt-1.5 text-sm text-text-muted">{tool.description}</p>
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-border-default pt-3 text-xs font-medium text-text-muted">
                    <code className="truncate font-mono text-[11px]">$ {tool.cliTemplate()}</code>
                    <ArrowRight className="ml-2 h-4 w-4 shrink-0 text-accent transition-transform group-hover:translate-x-0.5" />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>

        {/* What is Ogun */}
        <section className="rounded-2xl border border-border-default bg-surface-card p-5 sm:p-8">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 flex-1">
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-border-default bg-accent-soft px-3 py-1 text-xs font-semibold text-accent">
                  <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  100% Local & Offline-First
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-border-default bg-surface-subtle px-3 py-1 font-mono text-xs text-text-muted">
                  <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
                  Rust WASM + $ ogun CLI
                </span>
              </div>
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-text-primary">
                Your Precision Offline Multitool
              </h1>
              <p className="mt-2 max-w-2xl text-sm sm:text-base text-text-muted">
                Ogun is a fast, 100% local utility suite for web, mobile, and the command line.
                Every hash, password, PDF, image, and GIF frame runs strictly on your hardware via
                lazy-loaded Rust WebAssembly Workers — zero uploads, zero tracking, instant offline
                boot.
              </p>
            </div>
            <OgunHeroLogo className="mx-auto w-44 shrink-0 sm:mx-0 sm:w-48 md:w-56" />
          </div>
        </section>
      </main>

      <AppFooter />
    </div>
  );
}
