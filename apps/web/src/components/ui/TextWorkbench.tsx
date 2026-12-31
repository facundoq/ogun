import { Check, ClipboardPaste, Copy, Download, Trash2 } from 'lucide-react';
import { Fragment, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { copyText, saveFile } from '../../platform';
import { OpenWithToolMenu } from './OpenWithToolMenu';

export interface TextErrorLocation {
  /** 1-based line number */
  line: number;
  /** Optional 1-based column number (when omitted, highlights the full offending line) */
  column?: number;
}

export function extractErrorLocation(error: unknown): TextErrorLocation | null {
  if (!error) return null;
  const msg =
    error instanceof Error
      ? error.message
      : typeof error === 'object' &&
          'message' in error &&
          typeof (error as { message: unknown }).message === 'string'
        ? (error as { message: string }).message
        : String(error);

  const atLineCol = msg.match(/\bat\s+line\s+(\d+),?\s*column\s+(\d+)/i);
  if (atLineCol) {
    return { line: Number(atLineCol[1]), column: Number(atLineCol[2]) };
  }
  const sqlLineCol = msg.match(/\bLine:\s*(\d+),\s*Column:\s*(\d+)/i);
  if (sqlLineCol) {
    return { line: Number(sqlLineCol[1]), column: Number(sqlLineCol[2]) };
  }
  const parenLineCol = msg.match(/(?:\(|<input>:)(\d+):(\d+)\)?/);
  if (parenLineCol) {
    return { line: Number(parenLineCol[1]), column: Number(parenLineCol[2]) };
  }
  const lineOnly = msg.match(/\bline[:\s]+(\d+)/i);
  if (lineOnly) {
    return { line: Number(lineOnly[1]) };
  }
  return null;
}

function getOffendingTokenLength(lineText: string, colIdx: number): number {
  const rest = lineText.slice(colIdx);
  const wordMatch = rest.match(/^[A-Za-z0-9_$-]+/);
  if (wordMatch) return wordMatch[0].length;
  return 1;
}

interface TextWorkbenchProps {
  inputLabel?: string;
  outputLabel?: string;
  inputValue: string;
  onInputChange?: (value: string) => void;
  outputValue?: string;
  placeholder?: string;
  readOnlyInput?: boolean;
  downloadFilename?: string;
  rows?: number;
  singlePane?: boolean;
  /** Optional error location to highlight in red inside the source editor */
  errorLocation?: TextErrorLocation | null;
}

export function TextWorkbench({
  inputLabel,
  outputLabel,
  inputValue,
  onInputChange,
  outputValue,
  placeholder,
  readOnlyInput = false,
  downloadFilename = 'output.txt',
  rows = 8,
  singlePane = false,
  errorLocation = null,
}: TextWorkbenchProps) {
  const { t } = useTranslation('ui');
  const resolvedInputLabel = inputLabel ?? t('textWorkbench.inputLabel');
  const resolvedOutputLabel = outputLabel ?? t('textWorkbench.outputLabel');
  const resolvedPlaceholder = placeholder ?? t('textWorkbench.placeholder');
  const [copied, setCopied] = useState(false);
  const backdropRef = useRef<HTMLDivElement | null>(null);
  const inputId = useId();
  const outputId = useId();

  const lines = inputValue.split('\n');
  const lineCount = inputValue.length === 0 ? 0 : inputValue.split(/\r?\n/).length;
  const byteLen = new TextEncoder().encode(inputValue).length;
  const hasHighlight = Boolean(errorLocation && inputValue.length > 0);
  const clampedLineIdx = errorLocation
    ? Math.max(0, Math.min(errorLocation.line - 1, Math.max(0, lines.length - 1)))
    : -1;

  const handlePaste = async () => {
    if (!onInputChange || !navigator.clipboard?.readText) return;
    try {
      const text = await navigator.clipboard.readText();
      onInputChange(text);
    } catch {
      // clipboard permission may be denied
    }
  };

  const handleCopyOutput = async () => {
    const val = outputValue ?? inputValue;
    if (!val) return;
    const ok = await copyText(val);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  const handleDownload = () => {
    const val = outputValue ?? inputValue;
    const bytes = new TextEncoder().encode(val);
    void saveFile(bytes, downloadFilename, 'text/plain;charset=utf-8');
  };

  return (
    <div className={`grid gap-4 ${singlePane ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-2'}`}>
      <div
        className={`flex flex-col rounded-2xl border bg-surface-card overflow-hidden transition-colors focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/40 ${
          hasHighlight ? 'border-status-danger/60' : 'border-border-default'
        }`}
      >
        <div className="flex items-center justify-between gap-2 border-b border-border-default px-3.5 py-2">
          <label
            htmlFor={inputId}
            className="text-xs font-semibold uppercase tracking-wider text-text-muted"
          >
            {resolvedInputLabel}
          </label>
          <div className="flex items-center gap-1">
            {!readOnlyInput && onInputChange && (
              <>
                <button
                  type="button"
                  onClick={() => void handlePaste()}
                  className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-text-muted hover:bg-surface-subtle hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <ClipboardPaste className="h-3.5 w-3.5" />
                  {t('textWorkbench.paste')}
                </button>
                <button
                  type="button"
                  onClick={() => onInputChange('')}
                  className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-text-muted hover:bg-surface-subtle hover:text-status-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {t('textWorkbench.clear')}
                </button>
              </>
            )}
          </div>
        </div>
        <div className="relative flex flex-1 bg-surface-subtle/40">
          {hasHighlight && errorLocation && (
            <div
              ref={backdropRef}
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 select-none overflow-hidden p-3.5 font-mono text-sm leading-6 whitespace-pre-wrap break-words text-transparent"
            >
              {lines.map((lineText, idx) => {
                const suffix = idx < lines.length - 1 ? '\n' : '';
                if (idx !== clampedLineIdx) {
                  return (
                    <Fragment key={idx}>
                      {lineText}
                      {suffix}
                    </Fragment>
                  );
                }

                if (errorLocation.column === undefined) {
                  return (
                    <Fragment key={idx}>
                      <mark
                        data-testid="error-highlight"
                        className="rounded-[2px] bg-status-danger/25 text-transparent underline decoration-status-danger decoration-wavy underline-offset-2"
                      >
                        {lineText || '\u00A0'}
                      </mark>
                      {suffix}
                    </Fragment>
                  );
                }

                const colIdx = Math.max(0, Math.min(errorLocation.column - 1, lineText.length));
                if (colIdx >= lineText.length) {
                  return (
                    <Fragment key={idx}>
                      <span className="bg-status-danger/12 text-transparent">{lineText}</span>
                      <mark
                        data-testid="error-highlight"
                        className="rounded-[2px] bg-status-danger/35 text-transparent underline decoration-status-danger decoration-wavy underline-offset-2"
                      >
                        {'\u00A0'}
                      </mark>
                      {suffix}
                    </Fragment>
                  );
                }

                const len = getOffendingTokenLength(lineText, colIdx);
                const before = lineText.slice(0, colIdx);
                const offending = lineText.slice(colIdx, colIdx + len);
                const after = lineText.slice(colIdx + len);
                return (
                  <Fragment key={idx}>
                    {before && <span className="bg-status-danger/12 text-transparent">{before}</span>}
                    <mark
                      data-testid="error-highlight"
                      className="rounded-[2px] bg-status-danger/30 text-transparent underline decoration-status-danger decoration-wavy underline-offset-2"
                    >
                      {offending}
                    </mark>
                    {after && <span className="bg-status-danger/12 text-transparent">{after}</span>}
                    {suffix}
                  </Fragment>
                );
              })}
              {'\n'}
            </div>
          )}
          <textarea
            id={inputId}
            value={inputValue}
            readOnly={readOnlyInput}
            onChange={(e) => onInputChange?.(e.target.value)}
            onScroll={(e) => {
              if (backdropRef.current) {
                backdropRef.current.scrollTop = e.currentTarget.scrollTop;
                backdropRef.current.scrollLeft = e.currentTarget.scrollLeft;
              }
            }}
            placeholder={resolvedPlaceholder}
            rows={rows}
            spellCheck={false}
            className="relative z-10 w-full flex-1 resize-y bg-transparent p-3.5 font-mono text-sm leading-6 text-text-primary placeholder:text-text-muted focus:outline-none"
          />
        </div>
        <div className="flex items-center justify-between gap-2 border-t border-border-default px-3.5 py-1.5 font-mono text-[11px] tabular-nums text-text-muted">
          <span>
            {t('textWorkbench.lines', { count: lineCount })}
            {hasHighlight && errorLocation && (
              <span className="ms-2 font-semibold text-status-danger">
                ·{' '}
                {errorLocation.column !== undefined
                  ? t('textWorkbench.errorAtLineCol', {
                      line: errorLocation.line,
                      column: errorLocation.column,
                    })
                  : t('textWorkbench.errorAtLine', { line: errorLocation.line })}
              </span>
            )}
          </span>
          <span>
            {t('textWorkbench.chars', { count: inputValue.length })} · {byteLen} B
          </span>
        </div>
      </div>

      {!singlePane && outputValue !== undefined && (
        <div className="flex flex-col rounded-2xl border border-border-default bg-surface-card overflow-hidden transition-colors focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/40">
          <div className="flex items-center justify-between gap-2 border-b border-border-default px-3.5 py-2">
            <label
              htmlFor={outputId}
              className="text-xs font-semibold uppercase tracking-wider text-text-muted"
            >
              {resolvedOutputLabel}
            </label>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => void handleCopyOutput()}
                className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-text-muted hover:bg-surface-subtle hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-status-success" />
                    <span className="text-status-success">{t('textWorkbench.copied')}</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    {t('textWorkbench.copy')}
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleDownload}
                aria-label={t('textWorkbench.save')}
                title={t('textWorkbench.save')}
                className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg text-text-muted hover:bg-surface-subtle hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <Download className="h-3.5 w-3.5" />
              </button>
              {outputValue ? (
                <OpenWithToolMenu text={outputValue} dataType="text" compact />
              ) : null}
            </div>
          </div>
          <textarea
            id={outputId}
            value={outputValue}
            readOnly
            rows={rows}
            spellCheck={false}
            className="w-full flex-1 resize-y bg-surface-subtle/40 p-3.5 font-mono text-sm text-text-primary focus:outline-none"
          />
          <span role="status" aria-live="polite" className="sr-only">
            {copied ? t('textWorkbench.copiedStatus') : ''}
          </span>
          <div className="flex items-center justify-between border-t border-border-default px-3.5 py-1.5 font-mono text-[11px] tabular-nums text-text-muted">
            <span>
              {t('textWorkbench.lines', {
                count: outputValue.length === 0 ? 0 : outputValue.split(/\r?\n/).length,
              })}
            </span>
            <span>{t('textWorkbench.chars', { count: outputValue.length })}</span>
          </div>
        </div>
      )}
    </div>
  );
}
