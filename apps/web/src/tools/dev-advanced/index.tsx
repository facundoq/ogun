import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActionBar,
  ErrorBanner,
  FileDropzone,
  OptionGroup,
  ResultStatBar,
  SegmentedControl,
  TextWorkbench,
  ToolShell,
  type LoadedFile,
} from '../../components/ui';
import { engines, type BinaryInspectReport, type CodegenTarget } from '../../engines';
import { useToolHandoff } from '../../platform';
import { getToolById } from '../../registry/tools';

const HEX_TOOL = getToolById('dev-hex');
const TYPES_TOOL = getToolById('dev-json-types');

const BYTES_PER_PAGE = 512; // 32 rows × 16 bytes

function formatHexDump(bytes: Uint8Array, offset: number, length: number): string {
  const end = Math.min(bytes.byteLength, offset + length);
  const lines: string[] = [];
  for (let row = offset; row < end; row += 16) {
    const addr = row.toString(16).toUpperCase().padStart(8, '0');
    const hexCols: string[] = [];
    let ascii = '';
    for (let i = 0; i < 16; i++) {
      const idx = row + i;
      if (idx < end) {
        const b = bytes[idx];
        hexCols.push(b.toString(16).toUpperCase().padStart(2, '0'));
        ascii += b >= 0x20 && b <= 0x7e ? String.fromCharCode(b) : '.';
      } else {
        hexCols.push('  ');
        ascii += ' ';
      }
      if (i === 7) hexCols.push('');
    }
    lines.push(`${addr}  ${hexCols.join(' ')}  |${ascii}|`);
  }
  return lines.join('\n');
}

export function DevHexTool() {
  const { t } = useTranslation('tools-dev');
  const [file, setFile] = useState<LoadedFile | null>(null);
  const [textInput, setTextInput] = useState('Ogun offline hex & magic inspector!');
  const [minStringLen, setMinStringLen] = useState(4);
  const [page, setPage] = useState(0);
  const [stringFilter, setStringFilter] = useState('');
  const [report, setReport] = useState<BinaryInspectReport | null>(null);
  const [error, setError] = useState<unknown>(null);

  const bytes = useMemo(
    () => file?.bytes ?? new TextEncoder().encode(textInput),
    [file, textInput],
  );

  useToolHandoff('dev-hex', {
    onFiles: (files) => {
      if (files[0]) {
        setFile(files[0]);
        setPage(0);
      }
    },
    onText: (text) => {
      setFile(null);
      setTextInput(text);
      setPage(0);
    },
  });

  useEffect(() => {
    let active = true;
    const t = window.setTimeout(async () => {
      try {
        if (!active) return;
        setError(null);
        const res = await engines.util.inspectBinary(bytes, minStringLen, 300);
        if (!active) return;
        setReport(res);
      } catch (err) {
        if (active) setError(err);
      }
    }, 100);
    return () => {
      active = false;
      window.clearTimeout(t);
    };
  }, [bytes, minStringLen]);

  const totalPages = Math.max(1, Math.ceil(bytes.byteLength / BYTES_PER_PAGE));
  const safePage = Math.min(page, totalPages - 1);
  const dump = useMemo(
    () => formatHexDump(bytes, safePage * BYTES_PER_PAGE, BYTES_PER_PAGE),
    [bytes, safePage],
  );

  const filteredStrings = useMemo(() => {
    const list = report?.strings ?? [];
    const q = stringFilter.trim().toLowerCase();
    return q ? list.filter((s) => s.toLowerCase().includes(q)) : list;
  }, [report, stringFilter]);

  return (
    <ToolShell
      tool={HEX_TOOL}
      cliCommand={HEX_TOOL.cliTemplate()}
      inputPanel={
        <OptionGroup
          title={t('devAdvanced.hex.inputTitle')}
          description={t('devAdvanced.hex.inputDescription')}
        >
          <FileDropzone
            label={t('devAdvanced.hex.dropzoneLabel')}
            file={file}
            onFile={(f) => {
              setFile(f);
              setPage(0);
            }}
            onClear={() => {
              setFile(null);
              setPage(0);
            }}
          />
          {!file && (
            <TextWorkbench
              singlePane
              inputLabel={t('devAdvanced.hex.textInputLabel')}
              inputValue={textInput}
              onInputChange={(v) => {
                setTextInput(v);
                setPage(0);
              }}
              rows={3}
            />
          )}
          <label className="flex flex-col gap-1 text-xs font-medium text-text-muted">
            {t('devAdvanced.hex.minStringLength', { length: minStringLen })}
            <input
              type="range"
              min={2}
              max={16}
              value={minStringLen}
              onChange={(e) => setMinStringLen(Number(e.target.value))}
            />
          </label>
        </OptionGroup>
      }
      outputPanel={
        <div className="flex flex-col gap-3">
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          {report && (
            <>
              <ResultStatBar
                items={[
                  {
                    label: t('devAdvanced.hex.detectedFormat'),
                    value: report.detectedFormat
                      ? `${report.detectedFormat.format} (.${report.detectedFormat.extension})`
                      : t('devAdvanced.hex.unknown'),
                    tone: report.detectedFormat ? 'success' : 'default',
                  },
                  { label: t('devAdvanced.hex.entropy'), value: `${report.entropyBits.toFixed(2)} / 8.00` },
                  { label: t('devAdvanced.hex.printable'), value: `${Math.round(report.printableRatio * 100)}%` },
                  { label: t('devAdvanced.hex.nulls'), value: String(report.nullByteCount) },
                ]}
              />
              <div className="rounded-xl border border-border-default bg-surface-card p-3">
                <div className="mb-1 flex items-center justify-between text-xs text-text-muted">
                  <span>{t('devAdvanced.hex.shannonEntropy')}</span>
                  <span className="font-medium text-text-primary">{report.entropyLabel}</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-surface-subtle">
                  <div
                    className="h-full bg-accent transition-all"
                    style={{ width: `${Math.min(100, (report.entropyBits / 8) * 100)}%` }}
                  />
                </div>
              </div>
              <div className="flex items-center justify-between gap-2 text-xs text-text-muted">
                <span>
                  {t('devAdvanced.hex.hexDumpPage', {
                    page: safePage + 1,
                    totalPages,
                    offset: (safePage * BYTES_PER_PAGE).toString(16).toUpperCase(),
                  })}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={safePage === 0}
                    onClick={() => setPage((p) => Math.max(0, p - 1))}
                    aria-label={t('devAdvanced.hex.prevPageAria')}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border-default bg-surface-card disabled:opacity-40"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    disabled={safePage >= totalPages - 1}
                    onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                    aria-label={t('devAdvanced.hex.nextPageAria')}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border-default bg-surface-card disabled:opacity-40"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
              <pre className="max-h-72 overflow-auto rounded-xl border border-border-default bg-surface-subtle p-3 font-mono text-[11px] leading-relaxed text-text-primary">
                {dump || t('devAdvanced.hex.empty')}
              </pre>
              <OptionGroup
                title={t('devAdvanced.hex.stringsTitle', { count: filteredStrings.length })}
                description={t('devAdvanced.hex.stringsDescription')}
              >
                <input
                  type="text"
                  value={stringFilter}
                  onChange={(e) => setStringFilter(e.target.value)}
                  placeholder={t('devAdvanced.hex.stringsFilterPlaceholder')}
                  className="min-h-9 rounded-lg border border-border-default bg-surface-subtle px-2.5 text-xs text-text-primary"
                />
                <pre className="max-h-48 overflow-auto rounded-lg border border-border-default bg-surface-canvas p-2.5 font-mono text-xs text-text-primary">
                  {filteredStrings.join('\n') || t('devAdvanced.hex.noStrings')}
                </pre>
              </OptionGroup>
              <ActionBar copyValue={dump} />
            </>
          )}
        </div>
      }
    />
  );
}

const TARGETS = [
  { value: 'typescript', label: 'TypeScript' },
  { value: 'zod', label: 'Zod' },
  { value: 'rust', label: 'Rust' },
  { value: 'go', label: 'Go' },
  { value: 'python', label: 'Python' },
  { value: 'json-schema', label: 'JSON Schema' },
] as const;

const EXT_MAP: Record<CodegenTarget, string> = {
  typescript: 'ts',
  zod: 'ts',
  rust: 'rs',
  go: 'go',
  python: 'py',
  'json-schema': 'schema.json',
};

const SAMPLE_JSON = `{
  "id": 42,
  "name": "Ada Lovelace",
  "active": true,
  "scores": [98.5, 100],
  "profile": {
    "role": "engineer",
    "website": "https://ogun.download"
  }
}`;

export function DevJsonTypesTool() {
  const { t } = useTranslation('tools-dev');
  const [input, setInput] = useState(SAMPLE_JSON);
  const [target, setTarget] = useState<CodegenTarget>('typescript');
  const [rootName, setRootName] = useState('User');
  const [output, setOutput] = useState('');
  const [error, setError] = useState<unknown>(null);

  useToolHandoff('dev-json-types', {
    onText: (incoming) => setInput(incoming),
    onFiles: (files) => {
      if (files[0]) {
        setInput(new TextDecoder('utf-8', { fatal: false }).decode(files[0].bytes));
      }
    },
  });

  useEffect(() => {
    let active = true;
    const t = window.setTimeout(async () => {
      if (!input.trim()) {
        if (!active) return;
        setOutput('');
        setError(null);
        return;
      }
      try {
        if (!active) return;
        setError(null);
        const code = await engines.doc.jsonToTypes(input, target, rootName || 'Root');
        if (!active) return;
        setOutput(code);
      } catch (err) {
        if (!active) return;
        setOutput('');
        setError(err);
      }
    }, 120);
    return () => {
      active = false;
      window.clearTimeout(t);
    };
  }, [input, target, rootName]);

  return (
    <ToolShell
      tool={TYPES_TOOL}
      cliCommand={TYPES_TOOL.cliTemplate({ target, rootName })}
      inputPanel={
        <OptionGroup
          title={t('devAdvanced.jsonTypes.inputTitle')}
          description={t('devAdvanced.jsonTypes.inputDescription')}
        >
          <SegmentedControl label={t('devAdvanced.jsonTypes.targetLabel')} options={TARGETS} value={target} onChange={setTarget} />
          <label className="flex flex-col gap-1 text-xs font-medium text-text-muted">
            {t('devAdvanced.jsonTypes.rootTypeName')}
            <input
              type="text"
              value={rootName}
              onChange={(e) => setRootName(e.target.value)}
              className="min-h-9 rounded-lg border border-border-default bg-surface-subtle px-2.5 font-mono text-sm text-text-primary"
            />
          </label>
          <TextWorkbench
            singlePane
            inputLabel={t('devAdvanced.jsonTypes.jsonInputLabel')}
            inputValue={input}
            onInputChange={setInput}
            rows={12}
          />
        </OptionGroup>
      }
      outputPanel={
        <div className="flex flex-col gap-3">
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          {output && (
            <>
              <TextWorkbench
                singlePane
                readOnlyInput
                inputLabel={t('devAdvanced.jsonTypes.generatedLabel', { target })}
                inputValue={output}
                downloadFilename={`${(rootName || 'root').toLowerCase()}.${EXT_MAP[target]}`}
                rows={14}
              />
              <ActionBar copyValue={output} />
            </>
          )}
        </div>
      }
    />
  );
}
