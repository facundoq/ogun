import { ArrowRight, Search, Workflow } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useInRouterContext, useLocation, useNavigate } from 'react-router-dom';
import { getLocalizedCategoryLabel, getLocalizedToolName } from '../../i18n';
import { setPendingHandoff } from '../../platform/handoff';
import type { ToolChainRouteState } from '../../platform/toolChain';
import { CATEGORY_LABELS, getToolById } from '../../registry/tools';
import {
  DATA_TYPE_LABELS,
  getCompatibleTargetTools,
  getPrimaryOutput,
  getToolIdByPath,
  inferDataTypeFromMime,
  type ToolDataType,
} from '../../registry/toolSpecs';
import { type WorkflowArtifact } from '../../workflows/types';
import { OgunLoader, OgunLogoMark } from './OgunLogo';
import { ToolIcon } from './ToolIcon';

export interface OpenWithBinaryPayload {
  bytes: Uint8Array;
  filename: string;
  mimeType: string;
}

export interface OpenWithToolMenuProps {
  sourceToolId?: string;
  dataType?: ToolDataType;
  binary?: OpenWithBinaryPayload | null;
  text?: string | null;
  getBinary?: () => Promise<OpenWithBinaryPayload | null> | OpenWithBinaryPayload | null;
  getText?: () => Promise<string | null> | string | null;
  compact?: boolean;
  disabled?: boolean;
  label?: string;
  placement?: 'bottom' | 'top';
  align?: 'left' | 'right';
  size?: 'sm' | 'md';
  borderless?: boolean;
}

export function OpenWithToolMenu(props: OpenWithToolMenuProps) {
  const inRouter = useInRouterContext();
  if (!inRouter) return null;
  return <OpenWithToolMenuInner {...props} />;
}

function OpenWithToolMenuInner({
  sourceToolId,
  dataType,
  binary,
  text,
  getBinary,
  getText,
  compact = false,
  disabled = false,
  label,
  placement = 'bottom',
  align,
  size = 'md',
  borderless = false,
}: OpenWithToolMenuProps) {
  const { t } = useTranslation(['common', 'registry']);
  const location = useLocation();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState('');
  const [busy, setBusy] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const resolvedSourceToolId = sourceToolId ?? getToolIdByPath(location.pathname);

  const effectiveType: ToolDataType = useMemo(() => {
    if (dataType && dataType !== 'none') return dataType;
    if (binary) return inferDataTypeFromMime(binary.mimeType, binary.filename);
    if (text !== undefined && text !== null) return 'text';
    if (getText) return 'text';
    if (resolvedSourceToolId) {
      const out = getPrimaryOutput(resolvedSourceToolId);
      if (out) return out.type;
    }
    return 'file';
  }, [dataType, binary, text, getText, resolvedSourceToolId]);

  const compatibleTools = useMemo(() => {
    if (effectiveType === 'none' || effectiveType === 'interact') return [];
    return getCompatibleTargetTools(effectiveType, resolvedSourceToolId);
  }, [effectiveType, resolvedSourceToolId]);

  const filteredTools = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return compatibleTools;
    return compatibleTools.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        getLocalizedToolName(t).toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        getLocalizedCategoryLabel(t.category, CATEGORY_LABELS[t.category]).toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q),
    );
  }, [compatibleTools, filter]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  useEffect(() => {
    if (open) {
      setFilter('');
      setTimeout(() => searchInputRef.current?.focus(), 0);
    }
  }, [open]);

  if (compatibleTools.length === 0) return null;

  const resolveArtifact = async (): Promise<WorkflowArtifact | null> => {
    if (getBinary || binary) {
      const resolvedBinary = getBinary ? await getBinary() : binary;
      if (!resolvedBinary) return null;
      return {
        kind: 'file',
        dataType:
          dataType && dataType !== 'none'
            ? dataType
            : inferDataTypeFromMime(resolvedBinary.mimeType, resolvedBinary.filename),
        file: {
          name: resolvedBinary.filename,
          size: resolvedBinary.bytes.byteLength,
          type: resolvedBinary.mimeType,
          bytes: resolvedBinary.bytes,
        },
      };
    }

    if (getText || (text !== undefined && text !== null)) {
      const resolvedText = getText ? await getText() : text;
      if (resolvedText === null || resolvedText === undefined) return null;
      return {
        kind: 'text',
        dataType: dataType && dataType !== 'none' ? dataType : 'text',
        text: resolvedText,
      };
    }

    return null;
  };

  const handleOpenWithTool = async (targetToolId: string, targetPath: string) => {
    if (busy) return;
    setBusy(true);
    try {
      const artifact = await resolveArtifact();
      if (!artifact) {
        setOpen(false);
        return;
      }

      if (artifact.kind === 'file') {
        setPendingHandoff({
          targetToolId,
          files: [artifact.file],
          source: 'tool-chain',
        });
      } else if (artifact.kind === 'text') {
        setPendingHandoff({
          targetToolId,
          text: artifact.text,
          source: 'tool-chain',
        });
      }

      setOpen(false);
      const chainState: ToolChainRouteState = {
        ogunToolChain: true,
        fromPath: location.pathname,
        fromToolId: resolvedSourceToolId,
        fromToolName: resolvedSourceToolId ? getToolById(resolvedSourceToolId).name : undefined,
      };
      navigate(targetPath, { state: chainState });
    } finally {
      setBusy(false);
    }
  };

  const handleOpenInWorkflows = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const artifact = await resolveArtifact();
      setOpen(false);
      navigate('/workflows', {
        state: {
          draftSourceToolId: resolvedSourceToolId,
          draftDataType: effectiveType,
          draftInput: artifact,
        },
      });
    } finally {
      setBusy(false);
    }
  };

  const buttonAriaLabel = label ?? t('actions.openWithAria');

  return (
    <div ref={containerRef} className="relative inline-block text-start">
      <button
        type="button"
        disabled={disabled || busy}
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={buttonAriaLabel}
        title={t('actions.openWithTitle', { type: DATA_TYPE_LABELS[effectiveType] })}
        className={
          compact
            ? 'inline-flex min-h-9 items-center justify-center gap-1 rounded-lg px-2 text-text-muted transition-colors hover:bg-surface-subtle hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:pointer-events-none disabled:opacity-45'
            : borderless
              ? 'inline-flex min-h-9 items-center justify-center gap-1 rounded-lg bg-surface-subtle px-2.5 text-text-primary transition-colors hover:bg-surface-subtle/80 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:pointer-events-none disabled:opacity-45'
              : size === 'sm'
                ? 'inline-flex h-8 shrink-0 items-center justify-center gap-1 rounded-lg border border-border-default bg-surface-subtle px-2 text-text-primary transition-colors hover:border-border-strong hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:pointer-events-none disabled:opacity-45'
                : 'inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-border-default bg-surface-card px-3 text-text-primary transition-colors hover:border-accent hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:pointer-events-none disabled:opacity-45'
        }
      >
        {busy ? (
          <OgunLoader size="xs" />
        ) : (
          <OgunLogoMark
            className={
              compact || borderless || size === 'sm'
                ? 'h-4 w-4 rounded-sm'
                : 'h-4.5 w-4.5 rounded-sm'
            }
          />
        )}
        <ArrowRight
          className={`${compact || borderless || size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4'} shrink-0 rtl:rotate-180`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          role="menu"
          aria-label={t('actions.compatibleToolsAria')}
          className={`absolute ${
            placement === 'top' ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
          } z-50 w-72 max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-border-default bg-surface-card shadow-lg ${
            align === 'right'
              ? 'right-0'
              : align === 'left'
                ? 'left-0'
                : compact
                  ? 'right-0'
                  : 'left-0 sm:left-auto sm:right-0'
          }`}
        >
          <div className="border-b border-border-default bg-surface-subtle/60 px-3 py-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                {t('actions.openTypeWith', { type: DATA_TYPE_LABELS[effectiveType] })}
              </span>
              <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[10px] font-semibold text-accent">
                {compatibleTools.length}
              </span>
            </div>
            {compatibleTools.length > 5 && (
              <div className="relative mt-2">
                <Search
                  className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-text-muted"
                  aria-hidden="true"
                />
                <input
                  ref={searchInputRef}
                  type="search"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                  placeholder={t('actions.filterTools')}
                  aria-label={t('actions.filterToolsAria')}
                  className="w-full rounded-lg border border-border-default bg-surface-card py-1.5 ps-8 pe-2.5 text-xs text-text-primary placeholder:text-text-muted focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
                />
              </div>
            )}
          </div>

          <div className="max-h-64 overflow-y-auto p-1.5">
            {filteredTools.length === 0 ? (
              <p className="px-3 py-4 text-center text-xs text-text-muted">
                {t('actions.noCompatibleMatch', { filter })}
              </p>
            ) : (
              filteredTools.map((target) => (
                <button
                  key={target.id}
                  type="button"
                  role="menuitem"
                  onClick={() => void handleOpenWithTool(target.id, target.path)}
                  className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-start text-xs transition-colors hover:bg-surface-subtle focus-visible:bg-surface-subtle focus-visible:outline-none"
                >
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent">
                    <ToolIcon name={target.icon} className="h-3.5 w-3.5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-text-primary">
                      {getLocalizedToolName(target)}
                    </span>
                    <span className="block truncate text-[11px] text-text-muted">
                      {getLocalizedCategoryLabel(target.category, CATEGORY_LABELS[target.category])}
                    </span>
                  </span>
                </button>
              ))
            )}
          </div>

          <div className="border-t border-border-default bg-surface-subtle/50 p-1.5">
            <button
              type="button"
              role="menuitem"
              onClick={() => void handleOpenInWorkflows()}
              className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-start text-xs font-semibold text-accent transition-colors hover:bg-accent-soft/70 focus-visible:bg-accent-soft/70 focus-visible:outline-none"
            >
              <Workflow className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{t('actions.openInWorkflows')}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
