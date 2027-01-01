import { FileDown, Search } from 'lucide-react';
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
import { engines } from '../../engines';
import { extractMarkdownHeadings, sanitizeMarkdownHtml } from '../../engines/markdownSanitize';
import { saveFile, useToolHandoff } from '../../platform';
import { getToolById } from '../../registry/tools';

const MD_TOOL = getToolById('doc-markdown');
const EXPLORER_TOOL = getToolById('doc-explorer');

const INITIAL_MD = `# Ogun Notes

Write **Markdown** offline with live sanitized preview and one-click export.

## Highlights

- Zero server uploads
- Safe HTML preview via DOMPurify
- Export to HTML, PDF, or DOCX

\`\`\`ts
console.log('100% local');
\`\`\`
`;

export function DocMarkdownTool() {
  const { t } = useTranslation('tools-docs');
  const [markdown, setMarkdown] = useState(INITIAL_MD);
  const [previewHtml, setPreviewHtml] = useState('');
  const [busyExport, setBusyExport] = useState(false);
  const [error, setError] = useState<unknown>(null);

  useToolHandoff('doc-markdown', {
    onText: (incoming) => setMarkdown(incoming),
    onFiles: (files) => {
      if (files[0]) {
        setMarkdown(new TextDecoder('utf-8', { fatal: false }).decode(files[0].bytes));
      }
    },
  });

  useEffect(() => {
    let active = true;
    const t = window.setTimeout(async () => {
      try {
        if (!active) return;
        setError(null);
        const bytes = new TextEncoder().encode(markdown);
        const out = await engines.doc.convertDocument(bytes, 'markdown', 'html');
        if (!active) return;
        const rawHtml = new TextDecoder().decode(out.bytes);
        setPreviewHtml(sanitizeMarkdownHtml(rawHtml));
      } catch (err) {
        if (active) setError(err);
      }
    }, 100);
    return () => {
      active = false;
      window.clearTimeout(t);
    };
  }, [markdown]);

  const headings = useMemo(() => extractMarkdownHeadings(markdown), [markdown]);
  const wordCount = useMemo(
    () => (markdown.trim() ? markdown.trim().split(/\s+/).length : 0),
    [markdown],
  );

  const insertSnippet = (snippet: string) => {
    setMarkdown((prev) => `${prev}${prev.endsWith('\n') || !prev ? '' : '\n'}${snippet}`);
  };

  const exportDoc = async (format: 'html' | 'pdf' | 'docx') => {
    setBusyExport(true);
    setError(null);
    try {
      const bytes = new TextEncoder().encode(markdown);
      const out = await engines.doc.convertDocument(bytes, 'markdown', format);
      await saveFile(out.bytes, `document.${out.suggestedExt || format}`, out.mimeType);
    } catch (err) {
      setError(err);
    } finally {
      setBusyExport(false);
    }
  };

  return (
    <ToolShell
      tool={MD_TOOL}
      inputPanel={
        <OptionGroup
          title={t('docAdvanced.markdown.title')}
          description={t('docAdvanced.markdown.description')}
        >
          <div className="flex flex-wrap gap-1.5">
            {[
              [t('docAdvanced.markdown.snippetH2'), '## Section Heading\n'],
              [t('docAdvanced.markdown.snippetBold'), '**bold text**'],
              [t('docAdvanced.markdown.snippetItalic'), '_italic text_'],
              [t('docAdvanced.markdown.snippetCode'), '```text\ncode\n```\n'],
              [t('docAdvanced.markdown.snippetLink'), '[label](https://ogun.download)'],
              [t('docAdvanced.markdown.snippetTable'), '| Col A | Col B |\n| --- | --- |\n| 1 | 2 |\n'],
              [t('docAdvanced.markdown.snippetTask'), '- [ ] Todo item\n'],
            ].map(([label, snip]) => (
              <button
                key={label}
                type="button"
                onClick={() => insertSnippet(snip)}
                className="min-h-8 rounded-lg border border-border-default bg-surface-subtle px-2.5 text-xs font-medium text-text-primary hover:border-accent"
              >
                {label}
              </button>
            ))}
          </div>
          <TextWorkbench
            singlePane
            inputLabel={t('docAdvanced.markdown.inputLabel', {
              words: wordCount,
              headings: headings.length,
            })}
            inputValue={markdown}
            onInputChange={setMarkdown}
            downloadFilename="notes.md"
            rows={15}
          />
          {headings.length > 0 && (
            <details className="rounded-xl border border-border-default bg-surface-subtle px-3 py-2 text-xs">
              <summary className="cursor-pointer font-semibold text-text-muted">
                {t('docAdvanced.markdown.outline', { count: headings.length })}
              </summary>
              <ul className="mt-2 flex flex-col gap-1">
                {headings.map((h, i) => (
                  <li
                    key={`${h.text}-${i}`}
                    style={{ paddingLeft: `${(h.level - 1) * 12}px` }}
                    className="truncate text-text-primary"
                  >
                    {h.text}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </OptionGroup>
      }
      outputPanel={
        <div className="flex flex-col gap-3">
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          <div className="flex flex-wrap items-center gap-2">
            {(['html', 'pdf', 'docx'] as const).map((fmt) => (
              <button
                key={fmt}
                type="button"
                disabled={busyExport}
                onClick={() => void exportDoc(fmt)}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border-default bg-surface-card px-3 text-xs font-semibold text-text-primary hover:border-accent disabled:opacity-45"
              >
                <FileDown className="h-3.5 w-3.5" />
                {t('docAdvanced.markdown.exportFormat', { format: fmt.toUpperCase() })}
              </button>
            ))}
          </div>
          <div
            aria-label={t('docAdvanced.markdown.previewAria')}
            className="prose prose-sm max-h-[34rem] max-w-none overflow-auto rounded-2xl border border-border-default bg-surface-card p-5 text-text-primary dark:prose-invert"
            dangerouslySetInnerHTML={{ __html: previewHtml }}
          />
          <ActionBar copyValue={previewHtml} />
        </div>
      }
    />
  );
}

type ExplorerTab = 'table' | 'tree' | 'jsonpath' | 'flatten';

const SAMPLE_DATA = `[
  { "id": 1, "name": "Ada", "role": "Engineer", "meta": { "team": "Core", "level": 5 } },
  { "id": 2, "name": "Grace", "role": "Architect", "meta": { "team": "Compiler", "level": 6 } },
  { "id": 3, "name": "Linus", "role": "Maintainer", "meta": { "team": "Kernel", "level": 6 } }
]`;

function JsonTreeNode({ label, value, depth = 0 }: { label: string; value: unknown; depth?: number }) {
  const isObj = value !== null && typeof value === 'object';
  if (!isObj) {
    return (
      <div className="font-mono text-xs" style={{ paddingLeft: `${depth * 14}px` }}>
        <span className="text-text-muted">{label}:</span>{' '}
        <span className="text-text-primary">{JSON.stringify(value)}</span>
      </div>
    );
  }
  const entries = Array.isArray(value)
    ? value.map((v, i) => [String(i), v] as const)
    : Object.entries(value as Record<string, unknown>);
  return (
    <details open={depth < 2} style={{ paddingLeft: `${depth * 14}px` }} className="font-mono text-xs">
      <summary className="cursor-pointer text-text-primary">
        <span className="text-text-muted">{label}</span>{' '}
        <span className="text-[11px] text-accent">
          {Array.isArray(value) ? `[${entries.length}]` : `{${entries.length}}`}
        </span>
      </summary>
      <div className="mt-0.5 flex flex-col gap-0.5">
        {entries.slice(0, 100).map(([k, v]) => (
          <JsonTreeNode key={k} label={k} value={v} depth={1} />
        ))}
      </div>
    </details>
  );
}

export function DocExplorerTool() {
  const { t } = useTranslation('tools-docs');
  const [rawJson, setRawJson] = useState(SAMPLE_DATA);
  const [file, setFile] = useState<LoadedFile | null>(null);
  const [tab, setTab] = useState<ExplorerTab>('table');
  const [filter, setFilter] = useState('');
  const [sortCol, setSortCol] = useState<string | null>(null);
  const [sortAsc, setSortAsc] = useState(true);
  const [jpQuery, setJpQuery] = useState('$[*].name');
  const [jpResult, setJpResult] = useState('');
  const [jpCount, setJpCount] = useState<number | null>(null);
  const [flatCsv, setFlatCsv] = useState('');
  const [error, setError] = useState<unknown>(null);

  const loadStructuredFile = async (f: LoadedFile) => {
    setFile(f);
    setError(null);
    const ext = f.name.split('.').pop()?.toLowerCase() ?? 'json';
    try {
      if (ext === 'json') {
        setRawJson(new TextDecoder('utf-8', { fatal: false }).decode(f.bytes));
      } else {
        const mapped = ext === 'yml' ? 'yaml' : ext;
        const out = await engines.doc.convertStructuredData(f.bytes, mapped, 'json');
        setRawJson(new TextDecoder().decode(out.bytes));
      }
    } catch (err) {
      setError(err);
    }
  };

  useToolHandoff('doc-explorer', {
    onText: (incoming) => {
      setFile(null);
      setRawJson(incoming);
    },
    onFiles: (files) => {
      if (files[0]) void loadStructuredFile(files[0]);
    },
  });

  const parsedValue = useMemo<{ ok: boolean; value: unknown; err?: string }>(() => {
    try {
      return { ok: true, value: JSON.parse(rawJson) };
    } catch (e) {
      return { ok: false, value: null, err: e instanceof Error ? e.message : String(e) };
    }
  }, [rawJson]);

  const tableRows = useMemo(() => {
    if (!parsedValue.ok) return { columns: [] as string[], rows: [] as Array<Record<string, string>> };
    const arr = Array.isArray(parsedValue.value)
      ? parsedValue.value
      : [parsedValue.value];
    const normalized = arr.map((item) => {
      if (item && typeof item === 'object' && !Array.isArray(item)) {
        const out: Record<string, string> = {};
        for (const [k, v] of Object.entries(item as Record<string, unknown>)) {
          out[k] = v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
        }
        return out;
      }
      return { value: String(item) };
    });
    const cols = Array.from(new Set(normalized.flatMap((r) => Object.keys(r))));
    const q = filter.trim().toLowerCase();
    let rows = q
      ? normalized.filter((r) => cols.some((c) => (r[c] ?? '').toLowerCase().includes(q)))
      : normalized;
    if (sortCol) {
      rows = rows.slice().sort((a, b) => {
        const cmp = (a[sortCol] ?? '').localeCompare(b[sortCol] ?? '', undefined, { numeric: true });
        return sortAsc ? cmp : -cmp;
      });
    }
    return { columns: cols, rows };
  }, [parsedValue, filter, sortCol, sortAsc]);

  useEffect(() => {
    if (tab !== 'jsonpath' || !parsedValue.ok) return;
    let active = true;
    const t = window.setTimeout(async () => {
      try {
        if (!active) return;
        setError(null);
        const res = await engines.doc.queryJsonpath(rawJson, jpQuery);
        if (!active) return;
        setJpResult(res.matchesJson);
        setJpCount(res.matchCount);
      } catch (err) {
        if (!active) return;
        setJpResult('');
        setJpCount(null);
        setError(err);
      }
    }, 150);
    return () => {
      active = false;
      window.clearTimeout(t);
    };
  }, [tab, rawJson, jpQuery, parsedValue.ok]);

  useEffect(() => {
    if (tab !== 'flatten' || !parsedValue.ok) return;
    let active = true;
    const t = window.setTimeout(async () => {
      try {
        if (!active) return;
        setError(null);
        const csv = await engines.doc.flattenJsonToCsv(rawJson);
        if (!active) return;
        setFlatCsv(csv);
      } catch (err) {
        if (!active) return;
        setFlatCsv('');
        setError(err);
      }
    }, 150);
    return () => {
      active = false;
      window.clearTimeout(t);
    };
  }, [tab, rawJson, parsedValue.ok]);

  const explorerTabs = useMemo(
    () =>
      [
        { value: 'table', label: t('docAdvanced.explorer.tabTable') },
        { value: 'tree', label: t('docAdvanced.explorer.tabTree') },
        { value: 'jsonpath', label: t('docAdvanced.explorer.tabJsonpath') },
        { value: 'flatten', label: t('docAdvanced.explorer.tabFlatten') },
      ] as const,
    [t],
  );

  return (
    <ToolShell
      tool={EXPLORER_TOOL}
      inputPanel={
        <OptionGroup
          title={t('docAdvanced.explorer.title')}
          description={t('docAdvanced.explorer.description')}
        >
          <FileDropzone
            accept=".json,.csv,.tsv,.xlsx,.yaml,.yml,.toml"
            label={t('docAdvanced.explorer.dropFile')}
            file={file}
            onFile={(f) => void loadStructuredFile(f)}
            onClear={() => setFile(null)}
          />
          <TextWorkbench
            singlePane
            inputLabel={t('docAdvanced.explorer.activeJson')}
            inputValue={rawJson}
            onInputChange={(v) => {
              setFile(null);
              setRawJson(v);
            }}
            rows={10}
          />
        </OptionGroup>
      }
      outputPanel={
        <div className="flex flex-col gap-3">
          <SegmentedControl label={t('docAdvanced.explorer.viewLabel')} options={explorerTabs} value={tab} onChange={setTab} />
          <ErrorBanner
            error={
              error ??
              (!parsedValue.ok
                ? new Error(t('docAdvanced.explorer.invalidJson', { message: parsedValue.err }))
                : null)
            }
            onDismiss={() => setError(null)}
          />
          {parsedValue.ok && tab === 'table' && (
            <>
              <div className="flex items-center gap-2">
                <Search className="h-4 w-4 text-text-muted" />
                <input
                  type="text"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                  placeholder={t('docAdvanced.explorer.filterPlaceholder')}
                  className="min-h-9 flex-1 rounded-lg border border-border-default bg-surface-subtle px-2.5 text-xs text-text-primary"
                />
              </div>
              <ResultStatBar
                items={[
                  { label: t('docAdvanced.explorer.rows'), value: String(tableRows.rows.length) },
                  { label: t('docAdvanced.explorer.columns'), value: String(tableRows.columns.length) },
                ]}
              />
              <div className="max-h-96 overflow-auto rounded-xl border border-border-default bg-surface-card">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="sticky top-0 bg-surface-subtle">
                    <tr>
                      {tableRows.columns.map((col) => (
                        <th key={col} className="border-b border-border-default px-3 py-2 font-semibold text-text-primary">
                          <button
                            type="button"
                            onClick={() => {
                              if (sortCol === col) setSortAsc((v) => !v);
                              else {
                                setSortCol(col);
                                setSortAsc(true);
                              }
                            }}
                            className="hover:text-accent"
                          >
                            {col} {sortCol === col ? (sortAsc ? '↑' : '↓') : ''}
                          </button>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {tableRows.rows.slice(0, 200).map((row, idx) => (
                      <tr key={idx} className="border-b border-border-default/60 last:border-b-0">
                        {tableRows.columns.map((col) => (
                          <td key={col} className="px-3 py-1.5 font-mono text-text-primary">
                            {row[col]}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
          {parsedValue.ok && tab === 'tree' && (
            <div className="max-h-[28rem] overflow-auto rounded-xl border border-border-default bg-surface-card p-3">
              <JsonTreeNode label="root" value={parsedValue.value} />
            </div>
          )}
          {parsedValue.ok && tab === 'jsonpath' && (
            <>
              <label className="flex flex-col gap-1 text-xs font-medium text-text-muted">
                {t('docAdvanced.explorer.jsonpathLabel')}
                <input
                  type="text"
                  value={jpQuery}
                  onChange={(e) => setJpQuery(e.target.value)}
                  placeholder={t('docAdvanced.explorer.jsonpathPlaceholder')}
                  className="min-h-10 rounded-xl border border-border-default bg-surface-subtle px-3 font-mono text-sm text-text-primary"
                />
              </label>
              {jpCount !== null && (
                <ResultStatBar items={[{ label: t('docAdvanced.explorer.matches'), value: String(jpCount), tone: jpCount > 0 ? 'success' : 'default' }]} />
              )}
              <TextWorkbench
                singlePane
                readOnlyInput
                inputLabel={t('docAdvanced.explorer.jsonpathResults')}
                inputValue={jpResult}
                downloadFilename="jsonpath-matches.json"
                rows={10}
              />
              <ActionBar copyValue={jpResult} />
            </>
          )}
          {parsedValue.ok && tab === 'flatten' && (
            <>
              <TextWorkbench
                singlePane
                readOnlyInput
                inputLabel={t('docAdvanced.explorer.flattenedCsv')}
                inputValue={flatCsv}
                downloadFilename="flattened.csv"
                rows={11}
              />
              <ActionBar copyValue={flatCsv} />
            </>
          )}
        </div>
      }
    />
  );
}
