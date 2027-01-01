import { Download, FolderOpen, Share2 } from 'lucide-react';
import { useCallback, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  FileDropzone,
  OpenWithToolMenu,
  OptionGroup,
  ToolShell,
  useTheme,
  type LoadedFile,
} from '../../components/ui';
import {
  formatBytes,
  readRawFilesToLoaded,
  saveFile,
  shareFile,
  useToolHandoff,
} from '../../platform';
import { getToolById } from '../../registry/tools';
import { useWorkflowStepOutput } from '../../workflows';
import { PdfReaderFrame } from './PdfReaderFrame';
import type { PdfViewerDocument } from './pdfViewerEngine';

const TOOL = getToolById('pdf-viewer');

export default function PdfViewerTool() {
  const { t } = useTranslation();
  const { fullscreen } = useTheme();
  const [file, setFile] = useState<LoadedFile | null>(null);
  const [doc, setDoc] = useState<PdfViewerDocument | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);
  const [chromeHidden, setChromeHidden] = useState(false);
  const [dragging, setDragging] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadNewFile = useCallback((nextFile: LoadedFile | null) => {
    setFile(nextFile);
    setDoc(null);
    setInfoOpen(false);
    setChromeHidden(false);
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

  const configActions = file ? (
    <div className="flex flex-col items-end gap-1.5">
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          aria-label={t('actions.save')}
          title={t('actions.save')}
          onClick={() => void saveFile(file.bytes, file.name, 'application/pdf')}
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border-default bg-surface-subtle text-text-primary transition-colors hover:border-border-strong hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        </button>

        <button
          type="button"
          aria-label={t('actions.share')}
          title={t('actions.share')}
          onClick={() => void shareFile(file.bytes, file.name, 'application/pdf')}
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border-default bg-surface-subtle text-text-primary transition-colors hover:border-border-strong hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <Share2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        </button>

        <OpenWithToolMenu
          sourceToolId="pdf-viewer"
          dataType="pdf"
          placement="top"
          align="right"
          size="sm"
          binary={{
            bytes: file.bytes,
            filename: file.name,
            mimeType: 'application/pdf',
          }}
        />
      </div>

      <button
        type="button"
        onClick={() => fileInputRef.current?.click()}
        className="inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-border-default bg-surface-subtle px-2.5 text-xs font-medium text-text-primary transition-colors hover:border-border-strong hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <FolderOpen className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{t('pdfViewer.openPdf')}</span>
      </button>
    </div>
  ) : null;

  const infoPanel = file ? (
    <div className="space-y-2.5">
      <div className="flex min-w-0 items-center gap-2">
        <span className="truncate text-xs font-medium text-text-primary sm:text-sm">
          {file.name}
        </span>
        <span className="shrink-0 rounded-md bg-surface-subtle px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-text-muted">
          {formatBytes(file.size)}
        </span>
        {doc && (
          <span className="shrink-0 rounded-md bg-surface-subtle px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-text-muted">
            {t('pdfViewer.pagesCount', { count: doc.numPages })}
          </span>
        )}
      </div>

      {doc && (
        <dl
          aria-label={t('pdfViewer.metadataAria')}
          className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border-default/60 pt-1.5 text-[11px] text-text-muted"
        >
          {doc.metadata.title && (
            <div className="inline-flex items-baseline gap-1 min-w-0">
              <dt className="shrink-0">{t('pdfViewer.metaTitle')}</dt>
              <dd className="max-w-48 truncate font-medium text-text-primary">
                {doc.metadata.title}
              </dd>
            </div>
          )}
          {doc.metadata.author && (
            <div className="inline-flex items-baseline gap-1 min-w-0">
              <dt className="shrink-0">{t('pdfViewer.metaAuthor')}</dt>
              <dd className="max-w-40 truncate font-medium text-text-primary">
                {doc.metadata.author}
              </dd>
            </div>
          )}
          {doc.metadata.subject && (
            <div className="inline-flex items-baseline gap-1 min-w-0">
              <dt className="shrink-0">{t('pdfViewer.metaSubject')}</dt>
              <dd className="max-w-44 truncate font-medium text-text-primary">
                {doc.metadata.subject}
              </dd>
            </div>
          )}
          {doc.metadata.creator && (
            <div className="inline-flex items-baseline gap-1 min-w-0">
              <dt className="shrink-0">{t('pdfViewer.metaCreator')}</dt>
              <dd className="max-w-36 truncate font-medium text-text-primary">
                {doc.metadata.creator}
              </dd>
            </div>
          )}
          {doc.metadata.producer && (
            <div className="inline-flex items-baseline gap-1 min-w-0">
              <dt className="shrink-0">{t('pdfViewer.metaProducer')}</dt>
              <dd className="max-w-36 truncate font-medium text-text-primary">
                {doc.metadata.producer}
              </dd>
            </div>
          )}
          <div className="inline-flex items-baseline gap-1">
            <dt>{t('pdfViewer.metaPages')}</dt>
            <dd className="font-mono font-medium tabular-nums text-text-primary">
              {doc.numPages}
            </dd>
          </div>
          <div className="inline-flex items-baseline gap-1">
            <dt>{t('pdfViewer.metaSize')}</dt>
            <dd className="font-mono font-medium tabular-nums text-text-primary" dir="ltr">
              {formatBytes(file.size)}
            </dd>
          </div>
        </dl>
      )}
    </div>
  ) : null;

  const body = !file ? (
    <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6">
      <OptionGroup
        title={t('pdfViewer.openTitle')}
        description={t('pdfViewer.openDescription')}
      >
        <FileDropzone
          accept="application/pdf,.pdf"
          label={t('pdfViewer.dropLabel')}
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
        aria-label={t('pdfViewer.openAnotherAria')}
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
        configActions={configActions}
        infoPanel={infoPanel}
        infoOpen={infoOpen}
        onInfoOpenChange={setInfoOpen}
        chromeHidden={chromeHidden}
        onChromeHiddenChange={setChromeHidden}
        layoutTrigger={fullscreen}
        testIdPrefix="pdf-viewer"
        onDocumentChange={setDoc}
      />
    </div>
  );

  return (
    <ToolShell
      tool={TOOL}
      layout="studio"
      fixedViewport={Boolean(file)}
      hideAppBar={Boolean(file) && chromeHidden}
      hideFloatingFullscreenExit={Boolean(file) && chromeHidden}
      inputPanel={body}
      outputPanel={null}
    />
  );
}
