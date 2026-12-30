import { ArrowRight, ChevronDown, Lock, Star } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AppFooter,
  GlobalAppBar,
  OgunLogoMark,
  RecentFilesSection,
  SmartDropHub,
  ToolIcon,
} from '../components/ui';
import { isWebPlatform } from '../platform';
import { DEFAULT_DESCRIPTION, DEFAULT_TITLE, SITE_ORIGIN, usePageSeo } from '../platform/seo';
import {
  CATEGORY_COLORS,
  CATEGORY_EMOJIS,
  CATEGORY_LABELS,
  getFavoriteToolIds,
  getFavoriteTools,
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
      name: 'Ogun Tools',
      url: `${SITE_ORIGIN}/`,
      applicationCategory: 'UtilitiesApplication',
      operatingSystem: 'Web, Linux, Windows, macOS, Android, iOS',
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
      description: DEFAULT_DESCRIPTION,
    },
  });

  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'all' | ToolCategory>('all');
  const [categoriesExpanded, setCategoriesExpanded] = useState(false);
  const [favoriteIds, setFavoriteIds] = useState<string[]>(() => getFavoriteToolIds());
  const showWebIntro = isWebPlatform();
  const [aboutExpanded, setAboutExpanded] = useState<boolean>(() => getRecentToolIds().length === 0);

  const favoriteSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);

  const favoriteTools = useMemo(() => getFavoriteTools(favoriteIds), [favoriteIds]);

  const handleToggleFavorite = (id: string) => {
    setFavoriteIds(toggleFavoriteTool(id));
  };

  const filtered = useMemo(() => searchTools(query, category), [query, category]);
  const activeCategoryLabel = category === 'all' ? 'All' : CATEGORY_LABELS[category];

  return (
    <div className="min-h-dvh flex flex-col bg-surface-canvas text-text-primary">
      <GlobalAppBar searchQuery={query} onSearchChange={setQuery} />

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8 focus:outline-none"
      >
        {/* Favorites */}
        {favoriteTools.length > 0 && !query && category === 'all' && (
          <section className="mb-7" aria-label="Favorite tools">
            <div className="mb-2.5 flex items-center gap-2">
              <Star className="h-4 w-4 fill-current text-status-warning" aria-hidden="true" />
              <p className="text-xs font-semibold uppercase tracking-wider text-text-muted">
                Favorites
              </p>
            </div>
            <div className="flex flex-wrap items-stretch gap-1.5 sm:items-center sm:gap-2">
              {favoriteTools.map((tool) => (
                <Link
                  key={tool.id}
                  to={tool.path}
                  className="inline-flex min-h-9 max-w-[calc(50%-0.25rem)] items-center gap-1.5 rounded-xl border border-status-warning/50 bg-surface-card px-2.5 py-1.5 text-xs font-medium leading-tight text-text-primary hover:border-accent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent sm:min-h-10 sm:max-w-none sm:gap-2 sm:px-3 sm:text-sm"
                >
                  <ToolIcon name={tool.icon} category={tool.category} size="sm" />
                  <span className="min-w-0 break-words">{tool.name}</span>
                  <Star
                    className="h-3.5 w-3.5 shrink-0 fill-current text-status-warning"
                    aria-hidden="true"
                  />
                </Link>
              ))}
            </div>
          </section>
        )}

        {/* What is ogun (Web only; collapsible after first tool use) */}
        {showWebIntro ? (
          <section
            aria-label="About Ogun Tools"
            className={`mb-6 rounded-2xl border border-border-default bg-surface-card transition-all ${
              aboutExpanded ? 'p-5 sm:p-7' : 'px-4 py-3 sm:px-5 sm:py-3.5'
            }`}
          >
            {aboutExpanded && (
              <div className="mb-2.5 flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-border-default bg-accent-soft px-3 py-1 text-xs font-semibold text-accent">
                  <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  100% Local & Offline-First
                </span>
              </div>
            )}
            <div className="flex items-center gap-3">
              <OgunLogoMark
                alt="Ogun Tools logo"
                className={
                  aboutExpanded
                    ? 'h-10 w-10 sm:h-11 sm:w-11 rounded-xl shadow-xs'
                    : 'h-8 w-8 rounded-lg shadow-xs'
                }
              />
              <h1
                className={`min-w-0 flex-1 font-bold tracking-tight text-text-primary ${
                  aboutExpanded ? 'text-xl sm:text-2xl' : 'text-base sm:text-lg'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setAboutExpanded((prev) => !prev)}
                  aria-expanded={aboutExpanded}
                  aria-controls="ogun-about-description"
                  className="flex w-full items-center justify-between gap-2 rounded-lg text-left transition-colors hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <span>Ogun Tools: 100% local and private</span>
                  <ChevronDown
                    aria-hidden="true"
                    className={`h-4 w-4 shrink-0 text-text-muted transition-transform ${
                      aboutExpanded ? 'rotate-180' : ''
                    }`}
                  />
                </button>
              </h1>
            </div>
            {aboutExpanded && (
              <p
                id="ogun-about-description"
                className="mt-2 max-w-2xl text-sm sm:text-base text-text-muted"
              >
                Ogun Tools is a fast, open-source, 100% local utility suite for web, desktop, and
                mobile. Every hash, password, PDF, image, and GIF runs directly on your device —
                zero uploads, zero tracking, instant offline boot.
              </p>
            )}
          </section>
        ) : (
          <h1 className="sr-only">Ogun Tools</h1>
        )}

        {/* Prominent Drop / Paste Anything Smart Hub */}
        <SmartDropHub />

        {/* Recent Files (links + previews, or bounded local copies) */}
        {!query && category === 'all' && <RecentFilesSection />}

        {/* Categories & Tool Grid */}
        <section className="mb-10">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-text-muted">
              <button
                type="button"
                onClick={() => setCategoriesExpanded((prev) => !prev)}
                aria-expanded={categoriesExpanded}
                aria-controls="ogun-category-selector"
                className="inline-flex min-h-8 items-center gap-1.5 rounded-lg px-1 py-0.5 uppercase tracking-wider transition-colors hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <span>
                  Category {activeCategoryLabel} ({filtered.length}{' '}
                  {filtered.length === 1 ? 'tool' : 'tools'} available)
                </span>
                <ChevronDown
                  aria-hidden="true"
                  className={`h-4 w-4 shrink-0 transition-transform ${
                    categoriesExpanded ? 'rotate-180' : ''
                  }`}
                />
              </button>
            </h2>

            {!categoriesExpanded && category !== 'all' && (
              <div className="flex items-center gap-2">
                <span
                  style={{
                    color: CATEGORY_COLORS[category].color,
                    backgroundColor: CATEGORY_COLORS[category].soft,
                    borderColor: CATEGORY_COLORS[category].border,
                  }}
                  className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold"
                >
                  <span aria-hidden="true" className="text-xs leading-none">
                    {CATEGORY_EMOJIS[category]}
                  </span>
                  <span>{CATEGORY_LABELS[category]}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setCategory('all')}
                  className="inline-flex min-h-7 items-center rounded-lg border border-border-default bg-surface-card px-2 text-xs font-medium text-text-muted transition-colors hover:border-border-strong hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  Clear
                </button>
              </div>
            )}
          </div>

          {categoriesExpanded && (
            <div id="ogun-category-selector" className="mb-5 flex flex-wrap gap-2">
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
          )}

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
