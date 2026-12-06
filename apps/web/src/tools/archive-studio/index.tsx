import { Archive, Download, FolderArchive, Trash2 } from 'lucide-react';
import { useState } from 'react';
import {
  ActionBar,
  ErrorBanner,
  FileDropzone,
  OptionGroup,
  ResultStatBar,
  SegmentedControl,
  ToolShell,
  type LoadedFile,
} from '../../components/ui';
import { engines, type ArchiveReport, type BinaryResult } from '../../engines';
import { formatBytes, saveFile } from '../../platform';
import { getToolById } from '../../registry/tools';

const EXTRACT_TOOL = getToolById('archive-extract');
const CREATE_TOOL = getToolById('archive-create');

export function ArchiveExtractTool() {
  const [archiveFile, setArchiveFile] = useState<LoadedFile | null>(null);
  const [report, setReport] = useState<ArchiveReport | null>(null);
  const [error, setError] = useState<unknown>(null);

  const handleInspect = async (f: LoadedFile) => {
    setArchiveFile(f);
    setError(null);
    try {
      setReport(await engines.archive.inspect(f.bytes, f.name));
    } catch (err) {
      setReport(null);
      setError(err);
    }
  };

  const handleExtractOne = async (entryPath: string) => {
    if (!archiveFile) return;
    setError(null);
    try {
      const out = await engines.archive.extract(archiveFile.bytes, entryPath, archiveFile.name);
      const basename = entryPath.split('/').pop() || 'extracted.bin';
      await saveFile(out.bytes, basename, out.mimeType);
    } catch (err) {
      setError(err);
    }
  };

  return (
    <ToolShell
      tool={EXTRACT_TOOL}
      cliCommand={EXTRACT_TOOL.cliTemplate()}
      inputPanel={
        <OptionGroup title="Inspect & Extract Archive">
          <FileDropzone
            accept=".zip,.tar,.gz,.tgz,.7z"
            label="Drop a .zip, .tar, .tar.gz, .gz, or .7z archive"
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
                  { label: 'Format', value: report.format.toUpperCase() },
                  { label: 'Entries', value: String(report.entryCount) },
                ]}
              />
              <OptionGroup title="Archive Contents (Click Extract on Any File)">
                <div className="max-h-96 overflow-auto flex flex-col gap-1.5 font-mono text-xs tabular-nums">
                  {report.entries.map((entry) => (
                    <div
                      key={entry.path}
                      className="flex items-center justify-between gap-2 rounded-xl border border-border-default bg-surface-subtle px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium text-text-primary">{entry.path}</p>
                        <p className="text-[11px] text-text-muted">
                          {entry.isDir ? 'Directory' : formatBytes(entry.size)}
                        </p>
                      </div>
                      {!entry.isDir && (
                        <button
                          type="button"
                          onClick={() => void handleExtractOne(entry.path)}
                          className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-lg border border-border-default bg-surface-card px-2.5 text-xs font-medium text-text-primary hover:border-accent"
                        >
                          <Download className="h-3.5 w-3.5" />
                          Extract
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </OptionGroup>
            </>
          ) : (
            <div className="flex min-h-56 flex-col items-center justify-center gap-2 rounded-2xl border border-border-default bg-surface-card p-8 text-center text-sm text-text-muted">
              <FolderArchive className="h-6 w-6 text-accent" />
              <p>Drop a `.zip`, `.tar`, `.tar.gz`, `.gz`, or `.7z` archive to inspect and extract files.</p>
            </div>
          )}
        </>
      }
    />
  );
}

export function ArchiveCreateTool() {
  const [packFiles, setPackFiles] = useState<LoadedFile[]>([]);
  const [packFormat, setPackFormat] = useState<'zip' | 'tar' | 'tar.gz'>('zip');
  const [packed, setPacked] = useState<BinaryResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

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
      primaryLabel={`Build .${packFormat} Archive`}
      primaryIcon={<Archive className="h-4 w-4" />}
      onPrimary={() => void handleCreate()}
      primaryDisabled={packFiles.length === 0}
      primaryBusy={busy}
      binary={packed ? { bytes: packed.bytes, filename: outName, mimeType: packed.mimeType } : null}
    />
  );

  return (
    <ToolShell
      tool={CREATE_TOOL}
      cliCommand={CREATE_TOOL.cliTemplate({ packFormat })}
      inputPanel={
        <OptionGroup title="Create Archive (.zip / .tar.gz / .tar)">
          <SegmentedControl
            label="Output Archive Format"
            options={[
              { value: 'zip', label: '.zip' },
              { value: 'tar.gz', label: '.tar.gz' },
              { value: 'tar', label: '.tar' },
            ]}
            value={packFormat}
            onChange={setPackFormat}
          />
          <FileDropzone
            label="Add files to pack locally"
            onFile={(f) => setPackFiles((prev) => [...prev, f])}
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
                    aria-label="Remove file"
                    className="text-text-muted hover:text-status-danger"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="hidden lg:block">{actions}</div>
        </OptionGroup>
      }
      outputPanel={
        <>
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          {packed ? (
            <OptionGroup title="Archive Built Successfully">
              <ResultStatBar
                beforeBytes={Number(packed.stats.inputBytes ?? 0)}
                afterBytes={packed.bytes.byteLength}
                items={[{ label: 'Archive', value: outName, tone: 'success' }]}
              />
              <ActionBar binary={{ bytes: packed.bytes, filename: outName, mimeType: packed.mimeType }} />
            </OptionGroup>
          ) : (
            <div className="flex min-h-56 flex-col items-center justify-center gap-2 rounded-2xl border border-border-default bg-surface-card p-8 text-center text-sm text-text-muted">
              <FolderArchive className="h-6 w-6 text-accent" />
              <p>Add one or more files to pack into a `.zip`, `.tar.gz`, or `.tar` archive.</p>
            </div>
          )}
        </>
      }
      mobileActionBar={actions}
    />
  );
}

export default ArchiveExtractTool;
