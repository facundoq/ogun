import { Check, Copy, Download, Share2 } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useInRouterContext, useLocation } from 'react-router-dom';
import { copyText, saveFile, shareFile } from '../../platform';
import { scheduleRecordRecentOutput } from '../../platform/recentFiles';
import {
  getToolIdByPath,
  inferDataTypeFromMime,
  type ToolDataType,
} from '../../registry/toolSpecs';
import { getToolById } from '../../registry/tools';
import { registerWorkflowStepOutput } from '../../workflows/session';
import { OgunLoader } from './OgunLogo';
import { OpenWithToolMenu } from './OpenWithToolMenu';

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
  sourceToolId?: string;
  outputDataType?: ToolDataType;
  extra?: ReactNode;
  verticalOnDesktop?: boolean;
  menuPlacement?: 'bottom' | 'top';
  registerWorkflowOutput?: boolean;
}

function ActionBarWorkflowSync({
  sourceToolId,
  binary,
  copyValue,
  outputDataType,
}: {
  sourceToolId?: string;
  binary?: ActionBarBinary | null;
  copyValue?: string | null;
  outputDataType?: ToolDataType;
}) {
  const location = useLocation();
  const resolvedToolId = sourceToolId ?? getToolIdByPath(location.pathname);
  const latestRef = useRef({ binary, copyValue, outputDataType });
  latestRef.current = { binary, copyValue, outputDataType };
  const hasBinary = Boolean(binary);
  const hasCopy = Boolean(copyValue);

  useEffect(() => {
    if (!resolvedToolId || (!hasBinary && !hasCopy)) return;
    registerWorkflowStepOutput(resolvedToolId, () => {
      const cur = latestRef.current;
      if (cur.binary) {
        return {
          kind: 'file',
          dataType:
            cur.outputDataType && cur.outputDataType !== 'none'
              ? cur.outputDataType
              : inferDataTypeFromMime(cur.binary.mimeType, cur.binary.filename),
          file: {
            name: cur.binary.filename,
            size: cur.binary.bytes.byteLength,
            type: cur.binary.mimeType,
            bytes: cur.binary.bytes,
          },
        };
      }
      if (cur.copyValue) {
        return {
          kind: 'text',
          dataType:
            cur.outputDataType && cur.outputDataType !== 'none' ? cur.outputDataType : 'text',
          text: cur.copyValue,
        };
      }
      return null;
    });
    return () => {
      registerWorkflowStepOutput(resolvedToolId, null);
    };
  }, [resolvedToolId, hasBinary, hasCopy]);

  useEffect(() => {
    if (!resolvedToolId || !binary || binary.bytes.byteLength === 0) return;
    const tool = getToolById(resolvedToolId);
    scheduleRecordRecentOutput({
      toolId: tool.id,
      toolName: tool.name,
      toolPath: tool.path,
      output: binary,
    });
  }, [resolvedToolId, binary?.bytes, binary?.filename, binary?.mimeType]);

  return null;
}

export function ActionBar({
  primaryLabel,
  primaryIcon,
  onPrimary,
  primaryDisabled,
  primaryBusy,
  binary,
  copyValue,
  sourceToolId,
  outputDataType,
  extra,
  verticalOnDesktop = false,
  menuPlacement = 'bottom',
  registerWorkflowOutput = true,
}: ActionBarProps) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const inRouter = useInRouterContext();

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
      {registerWorkflowOutput && inRouter && (binary || copyValue) ? (
        <ActionBarWorkflowSync
          sourceToolId={sourceToolId}
          binary={binary}
          copyValue={copyValue}
          outputDataType={outputDataType}
        />
      ) : null}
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
          <span>{primaryBusy ? t('actions.working') : primaryLabel}</span>
        </button>
      )}

      {binary && (
        <>
          <button
            type="button"
            aria-label={t('actions.save')}
            title={t('actions.save')}
            onClick={() => void saveFile(binary.bytes, binary.filename, binary.mimeType)}
            className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-border-default bg-surface-card text-text-primary hover:border-border-strong hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface-canvas ${
              verticalOnDesktop ? 'lg:w-full' : ''
            }`}
          >
            <Download className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label={t('actions.share')}
            title={t('actions.share')}
            onClick={() => void shareFile(binary.bytes, binary.filename, binary.mimeType)}
            className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-border-default bg-surface-card text-text-primary hover:border-border-strong hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface-canvas ${
              verticalOnDesktop ? 'lg:w-full' : ''
            }`}
          >
            <Share2 className="h-4 w-4" aria-hidden="true" />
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
              <span className="text-status-success">{t('actions.copied')}</span>
            </>
          ) : (
            <>
              <Copy className="h-4 w-4" />
              <span>{t('actions.copy')}</span>
            </>
          )}
        </button>
      )}

      {binary ? (
        <OpenWithToolMenu
          sourceToolId={sourceToolId}
          binary={binary}
          dataType={outputDataType}
          placement={menuPlacement}
        />
      ) : copyValue ? (
        <OpenWithToolMenu
          sourceToolId={sourceToolId}
          text={copyValue}
          dataType={outputDataType ?? 'text'}
          placement={menuPlacement}
        />
      ) : null}

      {extra}
    </div>
  );
}
