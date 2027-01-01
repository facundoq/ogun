import { Archive, Download, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActionBar,
  ErrorBanner,
  FileDropzone,
  OpenWithToolMenu,
  OptionGroup,
  ResultStatBar,
  SegmentedControl,
  ToolShell,
  type LoadedFile,
} from '../../components/ui';
import { engines, type ArchiveReport, type BinaryResult } from '../../engines';
import { formatBytes, sanitizePlatformFilename, saveFile, useToolHandoff } from '../../platform';
import { inferDataTypeFromMime } from '../../registry/toolSpecs';
import { getToolById } from '../../registry/tools';
import { useWorkflowStepOutput } from '../../workflows';

const EXTRACT_TOOL = getToolById('archive-extract');
const CREATE_TOOL = getToolById('archive-create');

export function ArchiveExtractTool() {
  const { t } = useTranslation('tools-dev');
  const [archiveFile, setArchiveFile] = useState<LoadedFile | null>(null);
  const [report, setReport] = useState<ArchiveReport | null>(null);
  const [lastExtracted, setLastExtracted] = useState<{
    bytes: Uint8Array;
    filename: string;
    mimeType: string;
  } | null>(null);
  const [error, setError] = useState<unknown>(null);

  const handleInspect = async (f: LoadedFile) => {
    setArchiveFile(f);
    setLastExtracted(null);
    setError(null);
    try {
      setReport(await engines.archive.inspect(f.bytes, f.name));
    } catch (err) {
      setReport(null);
      setError(err);
    }
  };

  useToolHandoff('archive-extract', {
    onFiles: (files) => {
      if (files[0]) void handleInspect(files[0]);
    },
  });

  useWorkflowStepOutput('archive-extract', () => {
    if (!lastExtracted) return null;
    return {
      kind: 'file',
      dataType: inferDataTypeFromMime(lastExtracted.mimeType, lastExtracted.filename),
      file: {
        name: lastExtracted.filename,
        size: lastExtracted.bytes.byteLength,
        type: lastExtracted.mimeType,
        bytes: lastExtracted.bytes,
      },
    };
  });

  const extractEntryBinary = async (entryPath: string) => {
    if (!archiveFile) return null;
    setError(null);
    try {
      const out = await engines.archive.extract(archiveFile.bytes, entryPath, archiveFile.name);
      const basename = sanitizePlatformFilename(entryPath, 'extracted.bin');
      const payload = { bytes: out.bytes, filename: basename, mimeType: out.mimeType };
      setLastExtracted(payload);
      return payload;
    } catch (err) {
      setError(err);
      return null;
    }
  };

  const handleExtractOne = async (entryPath: string) => {
    const payload = await extractEntryBinary(entryPath);
    if (!payload) return;
    await saveFile(payload.bytes, payload.filename, payload.mimeType);
  };

  return (
    <ToolShell
      tool={EXTRACT_TOOL}
      cliCommand={EXTRACT_TOOL.cliTemplate()}
      inputPanel={
        <OptionGroup title={t('archiveStudio.extract.inputTitle')}>
          <FileDropzone
            accept=".zip,.tar,.gz,.tgz,.7z"
            label={t('archiveStudio.extract.dropzoneLabel')}
            file={archiveFile}
            onFile={(f) => void handleInspect(f)}
            onClear={() => {
              setArchiveFile(null);
              setReport(null);
            }}
          />
        </OptionGroup>
      }
      outputPanel={
        <>
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          {report ? (
            <>
              <ResultStatBar
                beforeBytes={report.totalUncompressedBytes}
                afterBytes={report.archiveBytes}
                items={[
                  { label: t('archiveStudio.extract.format'), value: report.format.toUpperCase() },
                  { label: t('archiveStudio.extract.entries'), value: String(report.entryCount) },
                ]}
              />
              <OptionGroup title={t('archiveStudio.extract.contentsTitle')}>
                <div className="max-h-96 overflow-auto flex flex-col gap-1.5 font-mono text-xs tabular-nums">
                  {report.entries.map((entry) => (
                    <div
                      key={entry.path}
                      className="flex items-center justify-between gap-2 rounded-xl border border-border-default bg-surface-subtle px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium text-text-primary">{entry.path}</p>
                        <p className="text-[11px] text-text-muted">
                          {entry.isDir ? t('archiveStudio.extract.directory') : formatBytes(entry.size)}
                        </p>
                      </div>
                      {!entry.isDir && (
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handleExtractOne(entry.path)}
                            className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-lg border border-border-default bg-surface-card px-2.5 text-xs font-medium text-text-primary hover:border-accent"
                          >
                            <Download className="h-3.5 w-3.5" />
                            {t('archiveStudio.extract.extractButton')}
                          </button>
                          <OpenWithToolMenu
                            sourceToolId="archive-extract"
                            compact
                            getBinary={() => extractEntryBinary(entry.path)}
                          />
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </OptionGroup>
            </>
          ) : null}
        </>
      }
    />
  );
}

export function ArchiveCreateTool() {
  const { t } = useTranslation('tools-dev');
  const [packFiles, setPackFiles] = useState<LoadedFile[]>([]);
  const [packFormat, setPackFormat] = useState<'zip' | '7z' | 'tar' | 'tar.gz'>('zip');
  const [packed, setPacked] = useState<BinaryResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  useToolHandoff('archive-create', {
    onFiles: (files) => {
      if (files.length > 0) setPackFiles(files);
    },
  });

  const handleCreate = async () => {
    if (packFiles.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const out = await engines.archive.create(
        packFiles.map((f) => ({ name: f.name, bytes: f.bytes })),
        packFormat,
      );
      setPacked(out);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const outName = `ogun-archive.${packed?.suggestedExt ?? packFormat}`;
  const actions = (
    <ActionBar
      verticalOnDesktop
      primaryLabel={t('archiveStudio.create.buildButton', { format: packFormat })}
      primaryIcon={<Archive className="h-4 w-4" />}
      onPrimary={() => void handleCreate()}
      primaryDisabled={packFiles.length === 0}
      primaryBusy={busy}
    />
  );

  return (
    <ToolShell
      tool={CREATE_TOOL}
      cliCommand={CREATE_TOOL.cliTemplate({ packFormat })}
      actionBar={actions}
      inputPanel={
        <OptionGroup title={t('archiveStudio.create.inputTitle')}>
          <SegmentedControl
            label={t('archiveStudio.create.formatLabel')}
            options={[
              { value: 'zip', label: '.zip' },
              { value: '7z', label: '.7z' },
              { value: 'tar.gz', label: '.tar.gz' },
              { value: 'tar', label: '.tar' },
            ]}
            value={packFormat}
            onChange={setPackFormat}
          />
          <FileDropzone
            multiple
            label={t('archiveStudio.create.dropzoneLabel')}
            onFile={(f) => setPackFiles((prev) => [...prev, f])}
            onFiles={(fs) => setPackFiles((prev) => [...prev, ...fs])}
          />
          {packFiles.length > 0 && (
            <ul className="flex flex-col gap-1.5 font-mono text-xs">
              {packFiles.map((f, idx) => (
                <li
                  key={`${f.name}-${idx}`}
                  className="flex items-center justify-between rounded-xl border border-border-default bg-surface-subtle px-3 py-2"
                >
                  <span className="truncate">
                    {f.name} ({formatBytes(f.size)})
                  </span>
                  <button
                    type="button"
                    onClick={() => setPackFiles((p) => p.filter((_, i) => i !== idx))}
                    aria-label={t('archiveStudio.create.removeFileAria')}
                    className="text-text-muted hover:text-status-danger"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </OptionGroup>
      }
      outputPanel={
        <>
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          {packed ? (
            <OptionGroup title={t('archiveStudio.create.successTitle')}>
              <ResultStatBar
                beforeBytes={Number(packed.stats.inputBytes ?? 0)}
                afterBytes={packed.bytes.byteLength}
                items={[{ label: t('archiveStudio.create.archiveStat'), value: outName, tone: 'success' }]}
              />
              <ActionBar binary={{ bytes: packed.bytes, filename: outName, mimeType: packed.mimeType }} />
            </OptionGroup>
          ) : null}
        </>
      }
    />
  );
}

export default ArchiveExtractTool;
