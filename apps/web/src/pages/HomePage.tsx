import { ArrowRight, Clock, Lock, Star, Workflow } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AppFooter, GlobalAppBar, OgunHeroLogo, SmartDropHub, ToolIcon } from '../components/ui';
import { DEFAULT_DESCRIPTION, DEFAULT_TITLE, SITE_ORIGIN, usePageSeo } from '../platform/seo';
import {
  CATEGORY_COLORS,
  CATEGORY_EMOJIS,
  CATEGORY_LABELS,
  getFavoriteToolIds,
  getQuickAccessTools,
  getRecentToolIds,
  searchTools,
  toggleFavoriteTool,
  TOOL_CATEGORIES,
  type ToolCategory,
} from '../registry/tools';

export default function HomePage() {
  usePageSeo({
    title: DEFAULT_TITLE,
    description: DEFAULT_DESCRIPTION,
    path: '/',
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'WebApplication',
      name: 'ogun',
      url: `${SITE_ORIGIN}/`,
      applicationCategory: 'UtilitiesApplication',
      operatingSystem: 'Web, Linux, Windows, macOS, Android, iOS',
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
      description: DEFAULT_DESCRIPTION,
    },
  });

  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'all' | ToolCategory>('all');
  const [favoriteIds, setFavoriteIds] = useState<string[]>(() => getFavoriteToolIds());
  const [recentIds] = useState<string[]>(() => getRecentToolIds());

  const favoriteSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);

  const quickAccessTools = useMemo(
    () => getQuickAccessTools(favoriteIds, recentIds),
    [favoriteIds, recentIds],
  );

  const hasFavorites = quickAccessTools.some((item) => item.isFavorite);
  const hasRecents = quickAccessTools.some((item) => !item.isFavorite);

  const handleToggleFavorite = (id: string) => {
    setFavoriteIds(toggleFavoriteTool(id));
  };

  const filtered = useMemo(() => searchTools(query, category), [query, category]);

  return (
    <div className="min-h-dvh flex flex-col bg-surface-canvas text-text-primary">
      <GlobalAppBar searchQuery={query} onSearchChange={setQuery} />

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8 focus:outline-none"
      >
        {/* Favorites & Recently Used */}
        {quickAccessTools.length > 0 && !query && category === 'all' && (
          <section className="mb-7" aria-label="Quick access tools">
            <div className="mb-2.5 flex items-center gap-2">
              {hasFavorites ? (
                <Star className="h-4 w-4 fill-current text-status-warning" aria-hidden="true" />
              ) : (
                <Clock className="h-4 w-4 text-text-muted" aria-hidden="true" />
              )}
              <p className="text-xs font-semibold uppercase tracking-wider text-text-muted">
                {hasFavorites && hasRecents
                  ? 'Favorites & Recently Used'
                  : hasFavorites
                    ? 'Favorites'
                    : 'Recently Used'}
              </p>
            </div>
            <div className="flex flex-wrap items-stretch gap-1.5 sm:items-center sm:gap-2">
              {quickAccessTools.map(({ tool, isFavorite }) => (
                <Link
                  key={tool.id}
                  to={tool.path}
                  className={`inline-flex min-h-9 max-w-[calc(50%-0.25rem)] items-center gap-1.5 rounded-xl border bg-surface-card px-2.5 py-1.5 text-xs font-medium leading-tight text-text-primary hover:border-accent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent sm:min-h-10 sm:max-w-none sm:gap-2 sm:px-3 sm:text-sm ${
                    isFavorite ? 'border-status-warning/50' : 'border-border-default'
                  }`}
                >
                  <ToolIcon name={tool.icon} category={tool.category} size="sm" />
                  <span className="min-w-0 break-words">{tool.name}</span>
                  {isFavorite && (
                    <Star
                      className="h-3.5 w-3.5 shrink-0 fill-current text-status-warning"
                      aria-hidden="true"
                    />
                  )}
                </Link>
              ))}
            </div>
          </section>
        )}

        {/* What is ogun */}
        <section className="mb-6 rounded-2xl border border-border-default bg-surface-card p-5 sm:p-7">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 flex-1">
              <div className="mb-2.5 flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-border-default bg-accent-soft px-3 py-1 text-xs font-semibold text-accent">
                  <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  100% Local & Offline-First
                </span>
                <Link
                  to="/workflows"
                  className="inline-flex items-center gap-1.5 rounded-full border border-border-default bg-surface-card px-3 py-1 text-xs font-semibold text-text-primary transition-colors hover:border-accent hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <Workflow className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                  Workflows
                  <ArrowRight className="h-3 w-3 text-text-muted" aria-hidden="true" />
                </Link>
              </div>
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-text-primary">
                ogun: Offline Tool Collection
              </h1>
              <p className="mt-1.5 max-w-2xl text-sm sm:text-base text-text-muted">
                ogun is a fast, open-source, 100% local utility suite for web, desktop, and mobile.
                Every hash, password, PDF, image, and GIF runs directly on your device — zero
                uploads, zero tracking, instant offline boot.
              </p>
            </div>
            <OgunHeroLogo className="mx-auto w-36 shrink-0 sm:mx-0 sm:w-44 md:w-48" />
          </div>
        </section>

        {/* Prominent Drop / Paste Anything Smart Hub */}
        <SmartDropHub />

        {/* Categories & Tool Grid */}
        <section className="mb-10">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-text-muted">
              Category ({filtered.length} {filtered.length === 1 ? 'tool' : 'tools'} available)
            </h2>
          </div>

          <div className="mb-5 flex flex-wrap gap-2">
            {TOOL_CATEGORIES.map((cat) => {
              const active = category === cat.id;
              const colors = cat.id === 'all' ? null : CATEGORY_COLORS[cat.id];
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategory(cat.id)}
                  style={
                    colors
                      ? active
                        ? {
                            backgroundColor: colors.color,
                            borderColor: colors.color,
                            color: colors.onSolid,
                          }
                        : {
                            backgroundColor: colors.soft,
                            borderColor: colors.border,
                            color: colors.color,
                          }
                      : undefined
                  }
                  className={`inline-flex min-h-10 items-center gap-1.5 rounded-full border px-4 text-xs font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                    colors
                      ? active
                        ? 'shadow-xs'
                        : 'hover:brightness-95 dark:hover:brightness-110'
                      : active
                        ? 'border-text-primary bg-text-primary text-surface-canvas'
                        : 'border-border-default bg-surface-card text-text-muted hover:border-border-strong hover:text-text-primary'
                  }`}
                >
                  <span aria-hidden="true" className="text-sm leading-none">
                    {cat.emoji}
                  </span>
                  <span>{cat.label}</span>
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
              {filtered.map((tool) => {
                const colors = CATEGORY_COLORS[tool.category];
                const isFav = favoriteSet.has(tool.id);
                return (
                  <div
                    key={tool.id}
                    className="group relative flex flex-col justify-between rounded-2xl border border-border-default bg-surface-card p-5 transition-colors hover:border-border-strong"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <ToolIcon name={tool.icon} category={tool.category} size="md" badge />
                        <div className="relative z-10 flex items-center gap-1.5">
                          <span
                            style={{
                              color: colors.color,
                              backgroundColor: colors.soft,
                              borderColor: colors.border,
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-0.5 text-[11px] font-semibold"
                          >
                            <span aria-hidden="true" className="text-xs leading-none">
                              {CATEGORY_EMOJIS[tool.category]}
                            </span>
                            <span>{CATEGORY_LABELS[tool.category]}</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => handleToggleFavorite(tool.id)}
                            aria-pressed={isFav}
                            aria-label={
                              isFav
                                ? `Remove ${tool.name} from favorites`
                                : `Add ${tool.name} to favorites`
                            }
                            title={isFav ? 'Remove from favorites' : 'Add to favorites'}
                            className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                              isFav
                                ? 'border-status-warning/50 bg-status-warning/10 text-status-warning hover:bg-status-warning/15'
                                : 'border-transparent text-text-muted hover:border-border-default hover:bg-surface-subtle hover:text-text-primary'
                            }`}
                          >
                            <Star
                              className={`h-4 w-4 ${isFav ? 'fill-current' : ''}`}
                              aria-hidden="true"
                            />
                          </button>
                        </div>
                      </div>
                      <Link
                        to={tool.path}
                        className="mt-3 block rounded-lg after:absolute after:inset-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                      >
                        <h3 className="text-base font-semibold tracking-tight text-text-primary transition-colors">
                          {tool.name}
                        </h3>
                      </Link>
                      <p className="mt-1.5 text-sm text-text-muted">{tool.description}</p>
                    </div>

                    <div className="mt-4 flex items-center justify-between border-t border-border-default pt-3 text-xs font-medium text-text-muted">
                      <span className="truncate font-mono text-[11px]">{tool.path}</span>
                      <ArrowRight
                        style={{ color: colors.color }}
                        className="ml-2 h-4 w-4 shrink-0 transition-transform group-hover:translate-x-0.5"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </main>

      <AppFooter />
    </div>
  );
}
