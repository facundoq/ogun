import { Search, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import {
  getLocalizedCategoryLabel,
  getLocalizedToolDescription,
  getLocalizedToolName,
} from '../../i18n';
import { CATEGORY_LABELS, getRecentToolIds, searchTools } from '../../registry/tools';
import { ToolIcon } from './ToolIcon';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
}

export function CommandPalette({ open, onClose }: CommandPaletteProps) {
  const { t, i18n } = useTranslation(['ui', 'registry']);
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const navigate = useNavigate();

  const results = useMemo(() => {
    const matched = searchTools(query);
    if (query.trim().length > 0) return matched;
    const recents = new Set(getRecentToolIds());
    return [...matched].sort((a, b) => Number(recents.has(b.id)) - Number(recents.has(a.id)));
  }, [query, i18n.language]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [open]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  if (!open) return null;

  const openTool = (path: string) => {
    onClose();
    navigate(path);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('commandPalette.dialogAria')}
      className="fixed inset-0 z-50 flex items-start justify-center bg-surface-canvas/75 px-4 pt-16 sm:pt-24 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-border-default bg-surface-card shadow-sm"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 border-b border-border-default px-4 py-3 focus-within:ring-2 focus-within:ring-inset focus-within:ring-accent/40">
          <Search className="h-4 w-4 text-text-muted" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            aria-label={t('commandPalette.inputAria')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                onClose();
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setSelectedIndex((i) => Math.min(results.length - 1, i + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setSelectedIndex((i) => Math.max(0, i - 1));
              } else if (e.key === 'Enter' && results[selectedIndex]) {
                e.preventDefault();
                openTool(results[selectedIndex].path);
              }
            }}
            placeholder={t('commandPalette.placeholder')}
            className="w-full bg-transparent text-sm text-text-primary placeholder:text-text-muted focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label={t('commandPalette.close')}
            className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg text-text-muted hover:bg-surface-subtle hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <ul className="max-h-80 overflow-y-auto p-2">
          {results.length === 0 ? (
            <li className="px-3 py-8 text-center text-sm text-text-muted">
              {t('commandPalette.noMatches', { query })}
            </li>
          ) : (
            results.map((tool, idx) => {
              const active = idx === selectedIndex;
              return (
                <li key={tool.id}>
                  <button
                    type="button"
                    onClick={() => openTool(tool.path)}
                    onMouseEnter={() => setSelectedIndex(idx)}
                    className={`flex min-h-12 w-full items-center gap-3 rounded-xl px-3 py-2 text-start transition-colors ${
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
                    <span className="rounded-lg border border-border-default bg-surface-subtle px-2 py-0.5 font-mono text-[11px] uppercase text-text-muted">
                      {getLocalizedCategoryLabel(tool.category, CATEGORY_LABELS[tool.category])}
                    </span>
                  </button>
                </li>
              );
            })
          )}
        </ul>
      </div>
    </div>
  );
}
