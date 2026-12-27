import { ChevronUp, FolderOpen, Info } from 'lucide-react';
import { useCallback, useRef, useState } from 'react';
import {
  ActionBar,
  FileDropzone,
  OptionGroup,
  ToolShell,
  useTheme,
  type LoadedFile,
} from '../../components/ui';
import { formatBytes, readRawFilesToLoaded, useToolHandoff } from '../../platform';
import { getToolById } from '../../registry/tools';
import { useWorkflowStepOutput } from '../../workflows';
import { PdfReaderFrame } from './PdfReaderFrame';
import type { PdfViewerDocument } from './pdfViewerEngine';

const TOOL = getToolById('pdf-viewer');

export default function PdfViewerTool() {
  const { fullscreen } = useTheme();
  const [file, setFile] = useState<LoadedFile | null>(null);
  const [doc, setDoc] = useState<PdfViewerDocument | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [dragging, setDragging] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadNewFile = useCallback((nextFile: LoadedFile | null) => {
    setFile(nextFile);
    setDoc(null);
    setDetailsOpen(false);
  }, []);

  useToolHandoff('pdf-viewer', {
    onFiles: (files) => {
      if (files[0]) loadNewFile(files[0]);
    },
  });

  useWorkflowStepOutput('pdf-viewer', () =>
    file ? { kind: 'file', dataType: 'pdf', file } : null,
  );

  const handleOpenRawFiles = async (raw: FileList | File[]) => {
    const loaded = await readRawFilesToLoaded(raw);
    if (loaded[0]) {
      loadNewFile(loaded[0]);
    }
  };

  const body = !file ? (
    <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6">
      <OptionGroup
        title="Open a PDF Document"
        description="Read, zoom, search, and inspect PDFs 100% locally in your browser or device — then save, share, or hand off to any other Ogun PDF tool."
      >
        <FileDropzone
          accept="application/pdf,.pdf"
          label="Drop a PDF file or browse"
          file={null}
          onFile={(f) => loadNewFile(f)}
          onClear={() => loadNewFile(null)}
        />
      </OptionGroup>
    </div>
  ) : (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setDragging(false);
        }
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
          void handleOpenRawFiles(e.dataTransfer.files);
        }
      }}
      className={`flex flex-1 min-h-0 flex-col overflow-hidden ${
        dragging ? 'ring-2 ring-inset ring-accent' : ''
      }`}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf,.pdf"
        aria-label="Open another PDF file"
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            void handleOpenRawFiles(e.target.files);
          }
          e.target.value = '';
        }}
      />

      <PdfReaderFrame
        bytes={file.bytes}
        title={file.name}
        embedded={false}
        defaultViewMode="single"
        defaultFitMode="page"
        globalKeyboardShortcuts
        showFullscreenToggle
        layoutTrigger={`${detailsOpen}:${fullscreen}`}
        testIdPrefix="pdf-viewer"
        onDocumentChange={setDoc}
      />

      {/* 3. Collapsible Bottom Document Details & Actions Pane */}
      <section
        data-testid="pdf-viewer-details"
        aria-label="PDF details and actions"
        className="shrink-0 border-t border-border-default bg-surface-card pb-[env(safe-area-inset-bottom)]"
      >
        <div className="mx-auto max-w-6xl">
          <button
            type="button"
            data-testid="pdf-viewer-details-toggle"
            aria-expanded={detailsOpen}
            aria-controls="pdf-viewer-details-panel"
            title={detailsOpen ? 'Collapse PDF details and actions' : 'Expand PDF details and actions'}
            onClick={() => setDetailsOpen((prev) => !prev)}
            className="flex min-h-10 w-full items-center justify-between gap-2 px-3 py-1.5 text-left transition-colors hover:bg-surface-subtle/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent sm:px-4"
          >
            <div className="flex min-w-0 items-center gap-2">
              <Info className="h-3.5 w-3.5 shrink-0 text-text-muted" aria-hidden="true" />
              <span className="truncate text-xs font-medium text-text-primary sm:text-sm">
                {file.name}
              </span>
              <span className="shrink-0 rounded-md bg-surface-subtle px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-text-muted">
                {formatBytes(file.size)}
              </span>
              {doc && (
                <span className="shrink-0 rounded-md bg-surface-subtle px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-text-muted">
                  {doc.numPages} {doc.numPages === 1 ? 'page' : 'pages'}
                </span>
              )}
            </div>
            <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-text-muted">
              <span>{detailsOpen ? 'Hide' : 'Details'}</span>
              <ChevronUp
                className={`h-4 w-4 transition-transform ${detailsOpen ? 'rotate-180' : ''}`}
                aria-hidden="true"
              />
            </span>
          </button>

          {detailsOpen && (
            <div
              id="pdf-viewer-details-panel"
              data-testid="pdf-viewer-details-panel"
              className="space-y-2 border-t border-border-default/70 px-3 py-2.5 sm:px-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border-default bg-surface-subtle px-2.5 text-xs font-medium text-text-primary transition-colors hover:border-border-strong hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Open PDF</span>
                </button>

                <ActionBar
                  sourceToolId="pdf-viewer"
                  outputDataType="pdf"
                  menuPlacement="top"
                  registerWorkflowOutput={false}
                  binary={{
                    bytes: file.bytes,
                    filename: file.name,
                    mimeType: 'application/pdf',
                  }}
                />
              </div>

              {doc && (
                <dl
                  aria-label="PDF metadata"
                  className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border-default/60 pt-1.5 text-[11px] text-text-muted"
                >
                  {doc.metadata.title && (
                    <div className="inline-flex items-baseline gap-1 min-w-0">
                      <dt className="shrink-0">Title:</dt>
                      <dd className="max-w-48 truncate font-medium text-text-primary">
                        {doc.metadata.title}
                      </dd>
                    </div>
                  )}
                  {doc.metadata.author && (
                    <div className="inline-flex items-baseline gap-1 min-w-0">
                      <dt className="shrink-0">Author:</dt>
                      <dd className="max-w-40 truncate font-medium text-text-primary">
                        {doc.metadata.author}
                      </dd>
                    </div>
                  )}
                  {doc.metadata.subject && (
                    <div className="inline-flex items-baseline gap-1 min-w-0">
                      <dt className="shrink-0">Subject:</dt>
                      <dd className="max-w-44 truncate font-medium text-text-primary">
                        {doc.metadata.subject}
                      </dd>
                    </div>
                  )}
                  {doc.metadata.creator && (
                    <div className="inline-flex items-baseline gap-1 min-w-0">
                      <dt className="shrink-0">Creator:</dt>
                      <dd className="max-w-36 truncate font-medium text-text-primary">
                        {doc.metadata.creator}
                      </dd>
                    </div>
                  )}
                  {doc.metadata.producer && (
                    <div className="inline-flex items-baseline gap-1 min-w-0">
                      <dt className="shrink-0">Producer:</dt>
                      <dd className="max-w-36 truncate font-medium text-text-primary">
                        {doc.metadata.producer}
                      </dd>
                    </div>
                  )}
                  <div className="inline-flex items-baseline gap-1">
                    <dt>Pages:</dt>
                    <dd className="font-mono font-medium tabular-nums text-text-primary">
                      {doc.numPages}
                    </dd>
                  </div>
                  <div className="inline-flex items-baseline gap-1">
                    <dt>Size:</dt>
                    <dd className="font-mono font-medium tabular-nums text-text-primary">
                      {formatBytes(file.size)}
                    </dd>
                  </div>
                </dl>
              )}
            </div>
          )}
        </div>
      </section>
    </div>
  );

  return (
    <ToolShell
      tool={TOOL}
      layout="studio"
      fixedViewport={Boolean(file)}
      hideFloatingFullscreenExit={Boolean(doc)}
      inputPanel={body}
      outputPanel={null}
    />
  );
}
