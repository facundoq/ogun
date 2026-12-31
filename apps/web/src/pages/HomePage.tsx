import { ArrowRight, ChevronDown, Lock, Star } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import {
  AppFooter,
  GlobalAppBar,
  OgunLogoMark,
  RecentFilesSection,
  SmartDropHub,
  ToolIcon,
} from '../components/ui';
import {
  getLocalizedCategoryLabel,
  getLocalizedToolDescription,
  getLocalizedToolName,
} from '../i18n';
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
} from '../registry/tools';

export default function HomePage() {
  const { t, i18n } = useTranslation(['common', 'registry']);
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
  const [favoriteIds, setFavoriteIds] = useState<string[]>(() => getFavoriteToolIds());
  const showWebIntro = isWebPlatform();
  const [aboutExpanded, setAboutExpanded] = useState<boolean>(() => getRecentToolIds().length === 0);

  const favoriteSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);

  const favoriteTools = useMemo(() => getFavoriteTools(favoriteIds), [favoriteIds]);

  const handleToggleFavorite = (id: string) => {
    setFavoriteIds(toggleFavoriteTool(id));
  };

  const trimmedQuery = query.trim();
  const filtered = useMemo(
    () => (trimmedQuery ? searchTools(trimmedQuery) : []),
    [trimmedQuery, i18n.language],
  );

  return (
    <div className="min-h-dvh flex flex-col bg-surface-canvas text-text-primary">
      <GlobalAppBar searchQuery={query} onSearchChange={setQuery} />

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8 focus:outline-none"
      >
        {/* What is ogun (Web only; collapsible after first tool use) */}
        {showWebIntro ? (
          <section
            aria-label={t('home.aboutLabel')}
            className={`mb-6 rounded-2xl border border-border-default bg-surface-card transition-all ${
              aboutExpanded ? 'p-5 sm:p-7' : 'px-4 py-3 sm:px-5 sm:py-3.5'
            }`}
          >
            {aboutExpanded && (
              <div className="mb-2.5 flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-border-default bg-accent-soft px-3 py-1 text-xs font-semibold text-accent">
                  <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('home.localBadge')}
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
                  className="flex w-full items-center justify-between gap-2 rounded-lg text-start transition-colors hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <span>{t('home.headline')}</span>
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
                {t('home.description')}
              </p>
            )}
          </section>
        ) : (
          <h1 className="sr-only">{t('app.name')}</h1>
        )}

        {/* Prominent Drop / Paste Anything Smart Hub */}
        <SmartDropHub />

        {/* Recent Files (links + previews, or bounded local copies) */}
        {!trimmedQuery && <RecentFilesSection />}

        {/* Favorites */}
        {favoriteTools.length > 0 && !trimmedQuery && (
          <section className="mb-7" aria-label={t('home.favoritesLabel')}>
            <div className="mb-2.5 flex items-center gap-2">
              <Star className="h-4 w-4 fill-current text-status-warning" aria-hidden="true" />
              <p className="text-xs font-semibold uppercase tracking-wider text-text-muted">
                {t('home.favoritesTitle')}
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
                  <span className="min-w-0 break-words">{getLocalizedToolName(tool)}</span>
                  <Star
                    className="h-3.5 w-3.5 shrink-0 fill-current text-status-warning"
                    aria-hidden="true"
                  />
                </Link>
              ))}
            </div>
          </section>
        )}

        {/* Search Results (shown only while searching via the header search bar) */}
        {trimmedQuery && (
          <section className="mb-10" aria-label={t('home.searchResultsLabel')}>
            {filtered.length === 0 ? (
              <div className="rounded-2xl border border-border-default bg-surface-card p-10 text-center text-sm text-text-muted">
                {t('home.noToolsMatched', { query })}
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
                              <span>
                                {getLocalizedCategoryLabel(
                                  tool.category,
                                  CATEGORY_LABELS[tool.category],
                                )}
                              </span>
                            </span>
                            <button
                              type="button"
                              onClick={() => handleToggleFavorite(tool.id)}
                              aria-pressed={isFav}
                              aria-label={
                                isFav
                                  ? t('home.removeFavorite', { tool: getLocalizedToolName(tool) })
                                  : t('home.addFavorite', { tool: getLocalizedToolName(tool) })
                              }
                              title={
                                isFav
                                  ? t('home.removeFavoriteShort')
                                  : t('home.addFavoriteShort')
                              }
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
                            {getLocalizedToolName(tool)}
                          </h3>
                        </Link>
                        <p className="mt-1.5 text-sm text-text-muted">
                          {getLocalizedToolDescription(tool)}
                        </p>
                      </div>

                      <div className="mt-4 flex items-center justify-between border-t border-border-default pt-3 text-xs font-medium text-text-muted">
                        <span dir="ltr" className="truncate font-mono text-[11px]">
                          {tool.path}
                        </span>
                        <ArrowRight
                          style={{ color: colors.color }}
                          className="ms-2 h-4 w-4 shrink-0 transition-transform group-hover:translate-x-0.5 rtl:rotate-180 rtl:group-hover:-translate-x-0.5"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </main>

      <AppFooter />
    </div>
  );
}
