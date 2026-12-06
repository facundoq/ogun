import { Check, Copy, Download, Share2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { copyText, saveFile, shareFile } from '../../platform';
import { OgunLoader } from './OgunLogo';

export interface ActionBarBinary {
  bytes: Uint8Array;
  filename: string;
  mimeType: string;
}

interface ActionBarProps {
  primaryLabel?: string;
  primaryIcon?: ReactNode;
  onPrimary?: () => void;
  primaryDisabled?: boolean;
  primaryBusy?: boolean;
  binary?: ActionBarBinary | null;
  copyValue?: string | null;
  extra?: ReactNode;
  verticalOnDesktop?: boolean;
}

export function ActionBar({
  primaryLabel,
  primaryIcon,
  onPrimary,
  primaryDisabled,
  primaryBusy,
  binary,
  copyValue,
  extra,
  verticalOnDesktop = false,
}: ActionBarProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    if (!copyValue) return;
    const ok = await copyText(copyValue);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  return (
    <div
      className={`flex flex-wrap items-center gap-2.5 ${
        verticalOnDesktop ? 'lg:flex-col lg:items-stretch lg:w-44' : ''
      }`}
    >
      {primaryLabel && onPrimary && (
        <button
          type="button"
          onClick={onPrimary}
          disabled={primaryDisabled || primaryBusy}
          className={`inline-flex min-h-11 flex-1 sm:flex-none items-center justify-center gap-2 rounded-xl bg-accent px-5 py-2.5 text-center text-sm font-semibold text-accent-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface-canvas ${
            verticalOnDesktop ? 'lg:w-full lg:px-4' : ''
          }`}
        >
          {primaryBusy ? <OgunLoader size="xs" /> : primaryIcon}
          <span>{primaryBusy ? 'Working...' : primaryLabel}</span>
        </button>
      )}

      {binary && (
        <>
          <button
            type="button"
            onClick={() => void saveFile(binary.bytes, binary.filename, binary.mimeType)}
            className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border-default bg-surface-card px-4 py-2.5 text-sm font-medium text-text-primary hover:border-border-strong hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface-canvas ${
              verticalOnDesktop ? 'lg:w-full' : ''
            }`}
          >
            <Download className="h-4 w-4" />
            Save
          </button>
          <button
            type="button"
            onClick={() => void shareFile(binary.bytes, binary.filename, binary.mimeType)}
            className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border-default bg-surface-card px-4 py-2.5 text-sm font-medium text-text-primary hover:border-border-strong hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface-canvas ${
              verticalOnDesktop ? 'lg:w-full' : ''
            }`}
          >
            <Share2 className="h-4 w-4" />
            Share
          </button>
        </>
      )}

      {copyValue && (
        <button
          type="button"
          onClick={() => void handleCopy()}
          className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border-default bg-surface-card px-4 py-2.5 text-sm font-medium text-text-primary hover:border-border-strong hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface-canvas ${
            verticalOnDesktop ? 'lg:w-full' : ''
          }`}
        >
          {copied ? (
            <>
              <Check className="h-4 w-4 text-status-success" />
              <span className="text-status-success">Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-4 w-4" />
              <span>Copy</span>
            </>
          )}
        </button>
      )}

      {extra}
    </div>
  );
}
