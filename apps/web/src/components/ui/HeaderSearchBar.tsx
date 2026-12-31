import { CornerDownLeft, Search, Sparkles, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import { getLocalizedToolDescription, getLocalizedToolName } from '../../i18n';
import { detectTextPayload, setPendingHandoff } from '../../platform';
import { useIsToolActive } from '../../platform/toolChain';
import { getRecentToolIds, getToolById, resolveDirectRoute, searchTools } from '../../registry/tools';
import { ToolIcon } from './ToolIcon';

interface HeaderSearchBarProps {
  query?: string;
  onQueryChange?: (value: string) => void;
}

export function HeaderSearchBar({ query: controlledQuery, onQueryChange }: HeaderSearchBarProps) {
  const { t, i18n } = useTranslation(['common', 'registry']);
  const location = useLocation();
  const navigate = useNavigate();
  const isToolActive = useIsToolActive();
  const isHome = location.pathname === '/';
  const isControlled = controlledQuery !== undefined && onQueryChange !== undefined;

  const [internalQuery, setInternalQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const activeQuery = isControlled ? controlledQuery : internalQuery;

  const setQuery = (next: string) => {
    if (isControlled) {
      onQueryChange(next);
    } else {
      setInternalQuery(next);
    }
  };

  // Keep non-home address bar synced with current route when closed
  useEffect(() => {
    if (!isControlled) {
      setInternalQuery(isHome ? '' : location.pathname);
    }
    setOpen(false);
  }, [location.pathname, isHome, isControlled]);

  // Global keyboard shortcuts: Cmd/Ctrl+K, Cmd/Ctrl+L (when desired), or '/' outside inputs
  useEffect(() => {
    if (!isToolActive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
        setOpen(true);
        return;
      }
      if (e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const target = e.target as HTMLElement | null;
        const tag = target?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
          return;
        }
        e.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
        setOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isToolActive]);

  // Close dropdown on outside click
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        if (!isControlled && !isHome) {
          setInternalQuery(location.pathname);
        }
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [open, isControlled, isHome, location.pathname]);

  // While focused on a tool page before the user edits the prefilled pathname, show recent/all tools
  const filterText =
    !isControlled && !isHome && activeQuery === location.pathname ? '' : activeQuery;

  const smartMatch = useMemo(() => {
    const trimmed = filterText.trim();
    if (!trimmed || trimmed.startsWith('/')) return null;
    const detected = detectTextPayload(trimmed);
    if (!detected || detected.detectedLabel === 'Plain Text' || detected.suggestions.length === 0) {
      return null;
    }
    const top = detected.suggestions[0];
    return {
      detectedLabel: detected.detectedLabel,
      suggestion: top,
      tool: getToolById(top.toolId),
      payload: trimmed,
    };
  }, [filterText]);

  const results = useMemo(() => {
    const matched = searchTools(filterText);
    if (filterText.trim().length > 0) return matched.slice(0, 8);
    const recents = getRecentToolIds();
    const recentRank = new Map(recents.map((id, idx) => [id, idx]));
    return [...matched]
      .sort((a, b) => {
        const ra = recentRank.has(a.id) ? recentRank.get(a.id)! : 999;
        const rb = recentRank.has(b.id) ? recentRank.get(b.id)! : 999;
        return ra - rb;
      })
      .slice(0, 8);
  }, [filterText, i18n.language]);

  const totalOptions = results.length + (smartMatch ? 1 : 0);

  useEffect(() => {
    setSelectedIndex(0);
  }, [filterText, open]);

  const navigateTo = (path: string) => {
    setOpen(false);
    if (isControlled) {
      onQueryChange('');
    }
    inputRef.current?.blur();
    navigate(path);
  };

  const openSmartMatch = () => {
    if (!smartMatch) return;
    setPendingHandoff({
      targetToolId: smartMatch.tool.id,
      text: smartMatch.payload,
      formatHint: smartMatch.suggestion.formatHint,
      source: 'search',
    });
    navigateTo(smartMatch.tool.path);
  };

  const handleSubmit = () => {
    const direct = resolveDirectRoute(filterText);
    if (direct) {
      navigateTo(direct);
      return;
    }
    if (smartMatch && selectedIndex === 0) {
      openSmartMatch();
      return;
    }
    const toolIdx = smartMatch ? selectedIndex - 1 : selectedIndex;
    if (results[toolIdx]) {
      navigateTo(results[toolIdx].path);
    }
  };

  return (
    <div ref={containerRef} className="relative flex-1 min-w-0">
      <div className="flex min-h-10 items-center gap-2 rounded-full border border-border-default bg-surface-subtle/75 px-3.5 transition-colors focus-within:border-accent focus-within:bg-surface-card focus-within:ring-2 focus-within:ring-accent/20">
        <Search className="h-4 w-4 shrink-0 text-text-muted" aria-hidden="true" />
        <input
          ref={inputRef}
          type="search"
          role="combobox"
          aria-label={t('search.ariaLabel')}
          aria-expanded={open}
          aria-autocomplete="list"
          aria-controls="ogun-address-suggestions"
          aria-activedescendant={
            open && totalOptions > 0 ? `ogun-search-opt-${selectedIndex}` : undefined
          }
          value={activeQuery}
          onFocus={(e) => {
            setOpen(true);
            e.currentTarget.select();
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              setOpen(false);
              if (!isControlled && !isHome) {
                setInternalQuery(location.pathname);
              }
              inputRef.current?.blur();
            } else if (e.key === 'ArrowDown') {
              e.preventDefault();
              setOpen(true);
              setSelectedIndex((i) => Math.min(Math.max(0, totalOptions - 1), i + 1));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setSelectedIndex((i) => Math.max(0, i - 1));
            } else if (e.key === 'Enter') {
              e.preventDefault();
              handleSubmit();
            }
          }}
          placeholder={t('search.placeholder')}
          spellCheck={false}
          autoComplete="off"
          className="min-h-8 w-full min-w-0 bg-transparent py-1 text-sm text-text-primary placeholder:text-text-muted focus:outline-none [&::-webkit-search-cancel-button]:hidden"
        />

        {activeQuery.length > 0 && open ? (
          <button
            type="button"
            aria-label={t('search.clear')}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setQuery('');
              inputRef.current?.focus();
            }}
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-text-muted hover:bg-surface-subtle hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        ) : (
          <kbd className="hidden sm:inline shrink-0 rounded border border-border-default bg-surface-card px-1.5 py-0.5 font-mono text-[10px] text-text-muted">
            ⌘K
          </kbd>
        )}
      </div>

      {open && (
        <div
          id="ogun-address-suggestions"
          role="listbox"
          aria-label={t('search.listboxAria')}
          className="absolute left-0 right-0 top-full z-50 mt-1.5 overflow-hidden rounded-2xl border border-border-default bg-surface-card shadow-lg"
        >
          {totalOptions === 0 ? (
            <div className="px-4 py-6 text-center text-sm text-text-muted">
              {t('search.noMatches', { query: filterText })}
            </div>
          ) : (
            <ul className="max-h-80 overflow-y-auto p-1.5">
              {smartMatch && (
                <li
                  id="ogun-search-opt-0"
                  role="option"
                  aria-selected={selectedIndex === 0}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={openSmartMatch}
                  onMouseEnter={() => setSelectedIndex(0)}
                  className={`mb-1 flex min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-xl border border-accent/35 px-3 py-2 text-start transition-colors ${
                    selectedIndex === 0
                      ? 'bg-accent-soft text-text-primary'
                      : 'bg-accent-soft/40 text-text-primary hover:bg-accent-soft'
                  }`}
                >
                  <ToolIcon name={smartMatch.tool.icon} category={smartMatch.tool.category} size="sm" badge />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <Sparkles className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
                      <p className="truncate text-sm font-semibold">
                        {t('search.openSmartMatch', {
                          label: smartMatch.detectedLabel,
                          tool: getLocalizedToolName(smartMatch.tool),
                        })}
                      </p>
                    </div>
                    <p className="truncate text-xs text-text-muted">{smartMatch.suggestion.reason}</p>
                  </div>
                  <span className="hidden sm:inline-flex shrink-0 items-center gap-1 rounded-md border border-accent/40 bg-surface-card px-2 py-0.5 font-mono text-[11px] text-accent">
                    {t('search.smartBadge')}
                    {selectedIndex === 0 && <CornerDownLeft className="h-3 w-3" aria-hidden="true" />}
                  </span>
                </li>
              )}
              {results.map((tool, rawIdx) => {
                const idx = smartMatch ? rawIdx + 1 : rawIdx;
                const active = idx === selectedIndex;
                return (
                  <li
                    key={tool.id}
                    id={`ogun-search-opt-${idx}`}
                    role="option"
                    aria-selected={active}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => navigateTo(tool.path)}
                    onMouseEnter={() => setSelectedIndex(idx)}
                    className={`flex min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-start transition-colors ${
                      active
                        ? 'bg-accent-soft text-text-primary'
                        : 'text-text-primary hover:bg-surface-subtle'
                    }`}
                  >
                    <ToolIcon name={tool.icon} category={tool.category} size="sm" badge />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{getLocalizedToolName(tool)}</p>
                      <p className="truncate text-xs text-text-muted">
                        {getLocalizedToolDescription(tool)}
                      </p>
                    </div>
                    <span
                      dir="ltr"
                      className="hidden sm:inline-flex shrink-0 items-center gap-1 rounded-md border border-border-default bg-surface-subtle px-2 py-0.5 font-mono text-[11px] text-text-muted"
                    >
                      {tool.path}
                      {active && <CornerDownLeft className="h-3 w-3 text-accent" aria-hidden="true" />}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
