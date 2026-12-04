import { Check, ClipboardPaste, Copy, Download, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { copyText, saveFile } from '../../platform';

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
}

export function TextWorkbench({
  inputLabel = 'Input',
  outputLabel = 'Output',
  inputValue,
  onInputChange,
  outputValue,
  placeholder = 'Type or paste text here...',
  readOnlyInput = false,
  downloadFilename = 'output.txt',
  rows = 8,
  singlePane = false,
}: TextWorkbenchProps) {
  const [copied, setCopied] = useState(false);

  const lineCount = inputValue.length === 0 ? 0 : inputValue.split(/\r?\n/).length;
  const byteLen = new TextEncoder().encode(inputValue).length;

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
      <div className="flex flex-col rounded-2xl border border-border-default bg-surface-card overflow-hidden">
        <div className="flex items-center justify-between gap-2 border-b border-border-default px-3.5 py-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-text-muted">
            {inputLabel}
          </span>
          <div className="flex items-center gap-1">
            {!readOnlyInput && onInputChange && (
              <>
                <button
                  type="button"
                  onClick={() => void handlePaste()}
                  className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-text-muted hover:bg-surface-subtle hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <ClipboardPaste className="h-3.5 w-3.5" />
                  Paste
                </button>
                <button
                  type="button"
                  onClick={() => onInputChange('')}
                  className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-text-muted hover:bg-surface-subtle hover:text-status-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Clear
                </button>
              </>
            )}
          </div>
        </div>
        <textarea
          value={inputValue}
          readOnly={readOnlyInput}
          onChange={(e) => onInputChange?.(e.target.value)}
          placeholder={placeholder}
          rows={rows}
          spellCheck={false}
          className="w-full flex-1 resize-y bg-surface-subtle/40 p-3.5 font-mono text-sm text-text-primary placeholder:text-text-muted/70 focus:outline-none"
        />
        <div className="flex items-center justify-between border-t border-border-default px-3.5 py-1.5 font-mono text-[11px] tabular-nums text-text-muted">
          <span>{lineCount} lines</span>
          <span>
            {inputValue.length} chars · {byteLen} B
          </span>
        </div>
      </div>

      {!singlePane && outputValue !== undefined && (
        <div className="flex flex-col rounded-2xl border border-border-default bg-surface-card overflow-hidden">
          <div className="flex items-center justify-between gap-2 border-b border-border-default px-3.5 py-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-text-muted">
              {outputLabel}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => void handleCopyOutput()}
                className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-text-muted hover:bg-surface-subtle hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                {copied ? (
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
              <button
                type="button"
                onClick={handleDownload}
                className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-text-muted hover:bg-surface-subtle hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <Download className="h-3.5 w-3.5" />
                Save
              </button>
            </div>
          </div>
          <textarea
            value={outputValue}
            readOnly
            rows={rows}
            spellCheck={false}
            className="w-full flex-1 resize-y bg-surface-subtle/40 p-3.5 font-mono text-sm text-text-primary focus:outline-none"
          />
          <div className="flex items-center justify-between border-t border-border-default px-3.5 py-1.5 font-mono text-[11px] tabular-nums text-text-muted">
            <span>{outputValue.length === 0 ? 0 : outputValue.split(/\r?\n/).length} lines</span>
            <span>{outputValue.length} chars</span>
          </div>
        </div>
      )}
    </div>
  );
}
