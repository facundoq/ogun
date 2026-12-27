import { AlertTriangle, Plus, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  ActionBar,
  ErrorBanner,
  OptionGroup,
  ResultStatBar,
  SegmentedControl,
  TextWorkbench,
  ToolShell,
} from '../../components/ui';
import { engines, type UserAgentInfo } from '../../engines';
import {
  analyzeUrl,
  decodeHtmlEntities,
  encodeHtmlEntities,
  HTTP_STATUS_CODES,
  rebuildUrlWithParams,
} from '../../engines/urlInspector';
import { useToolHandoff } from '../../platform';
import { getToolById } from '../../registry/tools';

const TOOL = getToolById('net-url');

type Tab = 'url' | 'html' | 'ua' | 'http';

const TABS = [
  { value: 'url', label: 'URL & Punycode' },
  { value: 'html', label: 'HTML Entities' },
  { value: 'ua', label: 'User-Agent' },
  { value: 'http', label: 'HTTP Status' },
] as const;

export default function NetUrlTool() {
  const [tab, setTab] = useState<Tab>('url');
  const [urlInput, setUrlInput] = useState('https://ogun.download/pdf-viewer?page=2&zoom=fit#top');
  const [htmlInput, setHtmlInput] = useState('<div class="note">Ogun &amp; Privacy: 100% local</div>');
  const [htmlMode, setHtmlMode] = useState<'encode' | 'decode'>('encode');
  const [uaInput, setUaInput] = useState(
    typeof navigator !== 'undefined' ? navigator.userAgent : 'Mozilla/5.0 (Linux; Android 14)',
  );
  const [uaInfo, setUaInfo] = useState<UserAgentInfo | null>(null);
  const [uaError, setUaError] = useState<unknown>(null);
  const [httpQuery, setHttpQuery] = useState('');

  useToolHandoff('net-url', {
    onText: (incoming) => {
      const trimmed = incoming.trim();
      if (/^https?:\/\//i.test(trimmed)) {
        setTab('url');
        setUrlInput(trimmed);
      } else {
        setTab('html');
        setHtmlInput(incoming);
      }
    },
  });

  const parsedUrl = useMemo(() => {
    try {
      return { ok: true as const, data: analyzeUrl(urlInput) };
    } catch (e) {
      return { ok: false as const, error: e };
    }
  }, [urlInput]);

  useEffect(() => {
    if (tab !== 'ua' || !uaInput.trim()) return;
    let active = true;
    setUaError(null);
    void engines.util
      .parseUserAgent(uaInput)
      .then((res) => {
        if (active) setUaInfo(res);
      })
      .catch((err: unknown) => {
        if (active) {
          setUaInfo(null);
          setUaError(err);
        }
      });
    return () => {
      active = false;
    };
  }, [tab, uaInput]);

  const htmlOutput =
    htmlMode === 'encode' ? encodeHtmlEntities(htmlInput) : decodeHtmlEntities(htmlInput);

  const filteredStatuses = useMemo(() => {
    const q = httpQuery.trim().toLowerCase();
    if (!q) return HTTP_STATUS_CODES;
    return HTTP_STATUS_CODES.filter(
      (s) =>
        String(s.code).includes(q) ||
        s.label.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q),
    );
  }, [httpQuery]);

  const updateParams = (nextParams: Array<{ key: string; value: string }>) => {
    if (!parsedUrl.ok) return;
    try {
      setUrlInput(rebuildUrlWithParams(parsedUrl.data.href, nextParams));
    } catch {
      // Keep current input if invalid.
    }
  };

  return (
    <ToolShell
      tool={TOOL}
      inputPanel={
        <OptionGroup
          title="Web & Network Inspector"
          description="All parsing runs locally in your browser/device — zero requests sent."
        >
          <SegmentedControl label="Tool" options={TABS} value={tab} onChange={setTab} />
          {tab === 'url' && (
            <TextWorkbench
              singlePane
              inputLabel="URL to Inspect"
              inputValue={urlInput}
              onInputChange={setUrlInput}
              rows={3}
            />
          )}
          {tab === 'html' && (
            <>
              <SegmentedControl
                label="Direction"
                options={[
                  { value: 'encode', label: 'Escape Entities' },
                  { value: 'decode', label: 'Unescape Entities' },
                ]}
                value={htmlMode}
                onChange={setHtmlMode}
              />
              <TextWorkbench
                singlePane
                inputLabel="HTML / Text Input"
                inputValue={htmlInput}
                onInputChange={setHtmlInput}
                rows={6}
              />
            </>
          )}
          {tab === 'ua' && (
            <TextWorkbench
              singlePane
              inputLabel="User-Agent String"
              inputValue={uaInput}
              onInputChange={setUaInput}
              rows={4}
            />
          )}
          {tab === 'http' && (
            <label className="flex flex-col gap-1 text-xs font-medium text-text-muted">
              Search Status Codes
              <input
                type="text"
                value={httpQuery}
                onChange={(e) => setHttpQuery(e.target.value)}
                placeholder="404, timeout, redirect..."
                className="min-h-10 rounded-xl border border-border-default bg-surface-subtle px-3 text-sm text-text-primary"
              />
            </label>
          )}
        </OptionGroup>
      }
      outputPanel={
        <div className="flex flex-col gap-3">
          {tab === 'url' && (
            <>
              {!parsedUrl.ok && <ErrorBanner error={parsedUrl.error} />}
              {parsedUrl.ok && (
                <>
                  {parsedUrl.data.warnings.length > 0 && (
                    <div className="flex flex-col gap-1.5 rounded-xl border border-status-warning/40 bg-status-warning/10 p-3 text-xs text-text-primary">
                      {parsedUrl.data.warnings.map((w, i) => (
                        <p key={i} className="flex items-start gap-2">
                          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-status-warning" />
                          <span>{w}</span>
                        </p>
                      ))}
                    </div>
                  )}
                  <ResultStatBar
                    items={[
                      { label: 'Protocol', value: parsedUrl.data.protocol },
                      { label: 'Host', value: parsedUrl.data.hostname },
                      {
                        label: 'IDN / Homograph',
                        value: parsedUrl.data.isPunycode || parsedUrl.data.hasMixedScripts ? 'Warning' : 'Clean',
                        tone: parsedUrl.data.isPunycode || parsedUrl.data.hasMixedScripts ? 'warning' : 'success',
                      },
                    ]}
                  />
                  <div className="grid grid-cols-1 gap-1.5 rounded-xl border border-border-default bg-surface-card p-3 text-xs sm:grid-cols-2">
                    <div><span className="text-text-muted">Origin:</span> <span className="font-mono text-text-primary">{parsedUrl.data.origin}</span></div>
                    <div><span className="text-text-muted">Port:</span> <span className="font-mono text-text-primary">{parsedUrl.data.port || '(default)'}</span></div>
                    <div><span className="text-text-muted">Path:</span> <span className="break-all font-mono text-text-primary">{parsedUrl.data.pathname}</span></div>
                    <div><span className="text-text-muted">Hash:</span> <span className="break-all font-mono text-text-primary">{parsedUrl.data.hash || '—'}</span></div>
                  </div>
                  <OptionGroup title={`Query Parameters (${parsedUrl.data.params.length})`}>
                    <div className="flex flex-col gap-1.5">
                      {parsedUrl.data.params.map((p, idx) => (
                        <div key={idx} className="flex items-center gap-2">
                          <input
                            type="text"
                            aria-label={`Query key ${idx + 1}`}
                            value={p.key}
                            onChange={(e) =>
                              updateParams(
                                parsedUrl.data.params.map((item, i) =>
                                  i === idx ? { ...item, key: e.target.value } : item,
                                ),
                              )
                            }
                            className="min-h-8 w-1/3 rounded-lg border border-border-default bg-surface-subtle px-2 font-mono text-xs text-text-primary"
                          />
                          <input
                            type="text"
                            aria-label={`Query value ${idx + 1}`}
                            value={p.value}
                            onChange={(e) =>
                              updateParams(
                                parsedUrl.data.params.map((item, i) =>
                                  i === idx ? { ...item, value: e.target.value } : item,
                                ),
                              )
                            }
                            className="min-h-8 flex-1 rounded-lg border border-border-default bg-surface-subtle px-2 font-mono text-xs text-text-primary"
                          />
                          <button
                            type="button"
                            aria-label={`Remove param ${idx + 1}`}
                            onClick={() =>
                              updateParams(parsedUrl.data.params.filter((_, i) => i !== idx))
                            }
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border-default text-text-muted hover:text-status-danger"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                      <button
                        type="button"
                        onClick={() =>
                          updateParams([...parsedUrl.data.params, { key: 'param', value: 'value' }])
                        }
                        className="inline-flex min-h-8 w-fit items-center gap-1 rounded-lg border border-border-default bg-surface-card px-2.5 text-xs hover:border-accent"
                      >
                        <Plus className="h-3.5 w-3.5" /> Add Parameter
                      </button>
                    </div>
                  </OptionGroup>
                  <ActionBar copyValue={parsedUrl.data.href} />
                </>
              )}
            </>
          )}
          {tab === 'html' && (
            <>
              <TextWorkbench
                singlePane
                readOnlyInput
                inputLabel={htmlMode === 'encode' ? 'Escaped HTML Entities' : 'Decoded Text'}
                inputValue={htmlOutput}
                rows={7}
              />
              <ActionBar copyValue={htmlOutput} />
            </>
          )}
          {tab === 'ua' && (
            <>
              <ErrorBanner error={uaError} onDismiss={() => setUaError(null)} />
              {uaInfo && (
                <>
                  <ResultStatBar
                    items={[
                      { label: 'Browser', value: uaInfo.browser },
                      { label: 'OS', value: uaInfo.os },
                      { label: 'Device', value: uaInfo.deviceType },
                    ]}
                  />
                  <ActionBar copyValue={JSON.stringify(uaInfo, null, 2)} />
                </>
              )}
            </>
          )}
          {tab === 'http' && (
            <div className="max-h-96 overflow-auto rounded-xl border border-border-default bg-surface-card">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="sticky top-0 bg-surface-subtle">
                  <tr>
                    <th className="border-b border-border-default px-3 py-2">Code</th>
                    <th className="border-b border-border-default px-3 py-2">Reason</th>
                    <th className="border-b border-border-default px-3 py-2">Description</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredStatuses.map((s) => (
                    <tr key={s.code} className="border-b border-border-default/60 last:border-b-0">
                      <td className="px-3 py-2 font-mono font-semibold text-accent">{s.code}</td>
                      <td className="px-3 py-2 font-medium text-text-primary">{s.label}</td>
                      <td className="px-3 py-2 text-text-muted">{s.description}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      }
    />
  );
}
