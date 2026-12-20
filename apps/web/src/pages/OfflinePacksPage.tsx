import { CheckCircle2, CloudDownload, Cpu, HardDrive, RefreshCw, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { AppFooter, ErrorBanner, GlobalAppBar } from '../components/ui';
import { formatBytes } from '../platform';
import { usePageSeo } from '../platform/seo';
import {
  AI_MODEL_CATALOG,
  clearAllCachedModels,
  deleteCachedModel,
  downloadModel,
  downloadToolPlugin,
  formatModelSize,
  HAS_BUNDLED_OFFLINE_ASSETS,
  isModelBundled,
  listCachedModelIds,
  PRELOAD_UPDATED_EVENT,
  TOOL_PLUGIN_CACHE,
  TOOL_PLUGIN_CACHE_PREFIX,
  TOOL_PLUGIN_GLUE_CACHE_PREFIX,
  TOOL_PLUGINS,
  type OnDemandModelSpec,
  type ToolPluginSpec,
} from '../platform/modelCache';

interface PackStatus {
  cached: boolean;
  bytes: number | null;
}

export default function OfflinePacksPage() {
  usePageSeo({
    title: 'Tool Plugins & Offline AI Models — Ogun Tools',
    description:
      'Manage cached per-domain Rust WebAssembly tool plugins, Tesseract OCR language packs, FFmpeg WASM, and local ONNX AI models for 100% offline use.',
    path: '/offline',
  });

  const [statuses, setStatuses] = useState<Record<string, PackStatus>>({});
  const [cachedModels, setCachedModels] = useState<Record<string, boolean>>({});
  const [modelProgress, setModelProgress] = useState<{ id: string; loaded: number; total: number } | null>(null);
  const [busyDomain, setBusyDomain] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);

  const inspectCaches = useCallback(async () => {
    const next: Record<string, PackStatus> = {};
    if (typeof caches === 'undefined') {
      for (const pack of TOOL_PLUGINS) {
        next[pack.domain] = { cached: false, bytes: null };
      }
      setStatuses(next);
      return;
    }

    const cache = await caches.open(TOOL_PLUGIN_CACHE);
    for (const pack of TOOL_PLUGINS) {
      const found = await cache.match(pack.wasmUrl);
      if (found) {
        const lenHeader = found.headers.get('content-length');
        let bytes = lenHeader ? Number(lenHeader) : null;
        if (!bytes) {
          try {
            const buf = await found.clone().arrayBuffer();
            bytes = buf.byteLength;
          } catch {
            bytes = null;
          }
        }
        next[pack.domain] = { cached: true, bytes };
      } else {
        next[pack.domain] = { cached: false, bytes: null };
      }
    }
    setStatuses(next);
    const models = await listCachedModelIds();
    setCachedModels(models);
  }, []);

  useEffect(() => {
    void inspectCaches();
    const onPreloadUpdate = () => void inspectCaches();
    window.addEventListener(PRELOAD_UPDATED_EVENT, onPreloadUpdate);
    return () => window.removeEventListener(PRELOAD_UPDATED_EVENT, onPreloadUpdate);
  }, [inspectCaches]);

  const downloadPack = async (pack: ToolPluginSpec) => {
    setBusyDomain(pack.domain);
    setError(null);
    try {
      const ok = await downloadToolPlugin(pack);
      if (!ok) {
        throw new Error(`Plugin '${pack.label}' is not built or unavailable right now.`);
      }
      await inspectCaches();
    } catch (err) {
      setError(err);
    } finally {
      setBusyDomain(null);
    }
  };

  const downloadAll = async () => {
    setBusyDomain('all');
    setError(null);
    try {
      for (const pack of TOOL_PLUGINS) {
        await downloadToolPlugin(pack);
      }
      await inspectCaches();
    } catch (err) {
      setError(err);
    } finally {
      setBusyDomain(null);
    }
  };

  const clearAll = async () => {
    setBusyDomain('clear');
    setError(null);
    try {
      if (typeof caches !== 'undefined') {
        const keys = await caches.keys();
        await Promise.all(
          keys
            .filter(
              (k) =>
                k.startsWith(TOOL_PLUGIN_CACHE_PREFIX) ||
                k.startsWith(TOOL_PLUGIN_GLUE_CACHE_PREFIX),
            )
            .map((k) => caches.delete(k)),
        );
      }
      await inspectCaches();
    } catch (err) {
      setError(err);
    } finally {
      setBusyDomain(null);
    }
  };

  const handleDownloadModel = async (spec: OnDemandModelSpec) => {
    setBusyDomain(`model:${spec.id}`);
    setModelProgress({ id: spec.id, loaded: 0, total: spec.approxBytes });
    setError(null);
    try {
      await downloadModel(spec, (loaded, total) => {
        setModelProgress({ id: spec.id, loaded, total });
      });
      await inspectCaches();
    } catch (err) {
      setError(err);
    } finally {
      setBusyDomain(null);
      setModelProgress(null);
    }
  };

  const handleDeleteModel = async (spec: OnDemandModelSpec) => {
    setBusyDomain(`model:${spec.id}`);
    setError(null);
    try {
      await deleteCachedModel(spec);
      await inspectCaches();
    } catch (err) {
      setError(err);
    } finally {
      setBusyDomain(null);
    }
  };

  const handleClearModels = async () => {
    setBusyDomain('clear-models');
    setError(null);
    try {
      await clearAllCachedModels();
      await inspectCaches();
    } catch (err) {
      setError(err);
    } finally {
      setBusyDomain(null);
    }
  };

  const cachedCount = Object.values(statuses).filter((s) => s.cached).length;
  const totalBytes = Object.values(statuses).reduce((sum, s) => sum + (s.bytes ?? 0), 0);

  return (
    <div className="min-h-dvh flex flex-col bg-surface-canvas text-text-primary">
      <GlobalAppBar showBack />

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-4xl flex-1 px-4 py-6 sm:px-6 sm:py-8 focus:outline-none"
      >
        <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <HardDrive className="h-5 w-5 text-accent" />
              <h1 className="text-xl sm:text-2xl font-semibold tracking-tight">
                Tool Plugins
              </h1>
            </div>
            <p className="mt-1 text-sm text-text-muted">
              Per-domain local engines that preload automatically in the background on the web so
              every tool works instantaneously offline.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void downloadAll()}
              disabled={busyDomain !== null}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-accent px-4 text-sm font-semibold text-accent-foreground hover:opacity-90 disabled:opacity-50"
            >
              <CloudDownload className="h-4 w-4" />
              {busyDomain === 'all' ? 'Downloading...' : 'Download All for Offline Use'}
            </button>
            <button
              type="button"
              onClick={() => void clearAll()}
              disabled={busyDomain !== null}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border-default bg-surface-card px-3.5 text-sm font-medium text-text-primary hover:border-border-strong hover:text-status-danger disabled:opacity-50"
            >
              <Trash2 className="h-4 w-4" />
              Clear Cache
            </button>
          </div>
        </div>

        <ErrorBanner error={error} onDismiss={() => setError(null)} />

        <div className="mb-4 flex items-center justify-between rounded-xl border border-border-default bg-surface-subtle px-4 py-2.5 font-mono text-xs tabular-nums">
          <span>
            Cached: {cachedCount} / {TOOL_PLUGINS.length} plugins
          </span>
          <span>Storage used: {formatBytes(totalBytes)}</span>
        </div>

        <div className="flex flex-col gap-3">
          {TOOL_PLUGINS.map((pack) => {
            const st = statuses[pack.domain];
            const isCached = Boolean(st?.cached);
            return (
              <div
                key={pack.domain}
                className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-2xl border border-border-default bg-surface-card p-4"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm font-semibold text-text-primary">{pack.label}</h2>
                    {isCached && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-surface-subtle px-2 py-0.5 font-mono text-[11px] font-medium text-status-success">
                        <CheckCircle2 className="h-3 w-3" />
                        Cached {st?.bytes ? `· ${formatBytes(st.bytes)}` : ''}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-text-muted">{pack.description}</p>
                </div>

                <button
                  type="button"
                  onClick={() => void downloadPack(pack)}
                  disabled={busyDomain !== null}
                  className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-border-default bg-surface-subtle px-3.5 text-xs font-semibold text-text-primary hover:border-border-strong disabled:opacity-50"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${busyDomain === pack.domain ? 'animate-spin' : ''}`}
                  />
                  {isCached ? 'Refresh' : 'Download'}
                </button>
              </div>
            );
          })}
        </div>

        {/* On-Demand AI & Media Models */}
        <section className="mt-10">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex items-center gap-2">
                <Cpu className="h-5 w-5 text-accent" />
                <h2 className="text-lg font-semibold tracking-tight">
                  On-Demand AI & Media Models
                </h2>
              </div>
              <p className="mt-1 text-sm text-text-muted">
                {HAS_BUNDLED_OFFLINE_ASSETS
                  ? 'All Tesseract OCR language packs, the FFmpeg WASM core, and the AI Background Removal ONNX model are bundled inside this app for 100% offline use with zero third-party CDNs.'
                  : 'All OCR language packs, the FFmpeg WASM core, and the AI Background Removal ONNX model are self-hosted by Ogun Tools (zero third-party CDNs) and stay cached locally for offline use.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleClearModels()}
              disabled={busyDomain !== null}
              className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl border border-border-default bg-surface-card px-3.5 text-sm font-medium text-text-primary hover:border-border-strong hover:text-status-danger disabled:opacity-50"
            >
              <Trash2 className="h-4 w-4" />
              Clear Models
            </button>
          </div>

          <div className="flex flex-col gap-3">
            {AI_MODEL_CATALOG.map((model) => {
              const bundled = isModelBundled(model);
              const isCached = Boolean(cachedModels[model.id]);
              const activeProg = modelProgress?.id === model.id ? modelProgress : null;
              const pct =
                activeProg && activeProg.total > 0
                  ? Math.min(100, Math.round((activeProg.loaded / activeProg.total) * 100))
                  : 0;
              return (
                <div
                  key={model.id}
                  className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-2xl border border-border-default bg-surface-card p-4"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-semibold text-text-primary">{model.name}</h3>
                      <span className="rounded-full bg-surface-subtle px-2 py-0.5 font-mono text-[11px] text-text-muted">
                        {formatModelSize(model)}
                      </span>
                      {(bundled || isCached) && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-surface-subtle px-2 py-0.5 font-mono text-[11px] font-medium text-status-success">
                          <CheckCircle2 className="h-3 w-3" />
                          {bundled ? 'Bundled Offline' : 'Cached Offline'}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-text-muted">{model.description}</p>
                    {activeProg && (
                      <div className="mt-2 flex items-center gap-2">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-subtle">
                          <div
                            className="h-full bg-accent transition-all"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <span className="font-mono text-[11px] text-text-muted tabular-nums">
                          {pct}%
                        </span>
                      </div>
                    )}
                  </div>

                  {!bundled && (
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleDownloadModel(model)}
                        disabled={busyDomain !== null}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-border-default bg-surface-subtle px-3.5 text-xs font-semibold text-text-primary hover:border-border-strong disabled:opacity-50"
                      >
                        <CloudDownload className="h-3.5 w-3.5" />
                        {isCached ? 'Re-download' : `Download (${formatModelSize(model)})`}
                      </button>
                      {isCached && (
                        <button
                          type="button"
                          onClick={() => void handleDeleteModel(model)}
                          disabled={busyDomain !== null}
                          aria-label={`Delete ${model.name}`}
                          className="inline-flex min-h-11 items-center justify-center rounded-xl border border-border-default bg-surface-card px-3 text-xs text-text-muted hover:text-status-danger disabled:opacity-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </main>
      <AppFooter />
    </div>
  );
}
