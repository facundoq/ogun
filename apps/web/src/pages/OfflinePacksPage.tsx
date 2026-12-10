import { CheckCircle2, CloudDownload, Cpu, HardDrive, RefreshCw, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { AppFooter, ErrorBanner, GlobalAppBar } from '../components/ui';
import { formatBytes } from '../platform';
import {
  AI_MODEL_CATALOG,
  clearAllCachedModels,
  deleteCachedModel,
  downloadModel,
  formatModelSize,
  HAS_BUNDLED_OFFLINE_ASSETS,
  isModelBundled,
  listCachedModelIds,
  type OnDemandModelSpec,
} from '../platform/modelCache';

interface WasmPackInfo {
  domain: string;
  label: string;
  description: string;
  wasmUrl: string;
  jsUrl: string;
}

const BASE = import.meta.env.BASE_URL;

const WASM_PACKS: WasmPackInfo[] = [
  {
    domain: 'crypto',
    label: 'Crypto & Security',
    description: 'Hashes, UUID/ULID/NanoID, Passwords, JWT, Base64/58, AES-GCM/Age, SSH Keygen',
    wasmUrl: `${BASE}wasm/crypto/ogun_wasm_crypto_bg.wasm`,
    jsUrl: `${BASE}wasm/crypto/ogun_wasm_crypto.js`,
  },
  {
    domain: 'gif',
    label: 'GIF & Animation Studio',
    description: 'Frame inspector, reverse, speed/FPS, sprite sheets, optimizer, filters, and framing',
    wasmUrl: `${BASE}wasm/gif/ogun_wasm_gif_bg.wasm`,
    jsUrl: `${BASE}wasm/gif/ogun_wasm_gif.js`,
  },
  {
    domain: 'img',
    label: 'Image & Graphics Studio',
    description: 'Convert, compress, resize, filters, chroma key, EXIF strip, colors, and favicon packs',
    wasmUrl: `${BASE}wasm/img/ogun_wasm_img_bg.wasm`,
    jsUrl: `${BASE}wasm/img/ogun_wasm_img.js`,
  },
  {
    domain: 'pdf',
    label: 'PDF Powerhouse',
    description: 'Merge, split, rotate, compress, watermark/page numbers, image extract, and img→PDF',
    wasmUrl: `${BASE}wasm/pdf/ogun_wasm_pdf_bg.wasm`,
    jsUrl: `${BASE}wasm/pdf/ogun_wasm_pdf.js`,
  },
  {
    domain: 'archive',
    label: 'Archive Studio (.zip / .tar.gz / .7z)',
    description: 'Inspect file trees, selectively extract files, and build .zip/.tar/.tar.gz archives',
    wasmUrl: `${BASE}wasm/archive/ogun_wasm_archive_bg.wasm`,
    jsUrl: `${BASE}wasm/archive/ogun_wasm_archive.js`,
  },
  {
    domain: 'text',
    label: 'Text, Regex, Diff & Cron',
    description: 'Unicode stats, case converter, diff, regex AST, cron, lines, formatters',
    wasmUrl: `${BASE}wasm/text/ogun_wasm_text_bg.wasm`,
    jsUrl: `${BASE}wasm/text/ogun_wasm_text.js`,
  },
  {
    domain: 'util',
    label: 'Calculators, Network & Barcodes',
    description: 'Scientific/programmer calc, units, dates/TZ, chmod, CIDR, WCAG, QR/Barcodes',
    wasmUrl: `${BASE}wasm/util/ogun_wasm_util_bg.wasm`,
    jsUrl: `${BASE}wasm/util/ogun_wasm_util.js`,
  },
  {
    domain: 'doc',
    label: 'Documents, Spreadsheets & Citations',
    description: 'CSV/JSON/YAML/TOML/XML/XLSX, BibTeX/RIS/CSL-JSON, Markdown/HTML/DOCX/PDF',
    wasmUrl: `${BASE}wasm/doc/ogun_wasm_doc_bg.wasm`,
    jsUrl: `${BASE}wasm/doc/ogun_wasm_doc.js`,
  },
];

interface PackStatus {
  cached: boolean;
  bytes: number | null;
}

const PACK_CACHE = 'ogun-wasm-packs';
const GLUE_CACHE = 'ogun-wasm-glue';

export default function OfflinePacksPage() {
  const [statuses, setStatuses] = useState<Record<string, PackStatus>>({});
  const [cachedModels, setCachedModels] = useState<Record<string, boolean>>({});
  const [modelProgress, setModelProgress] = useState<{ id: string; loaded: number; total: number } | null>(null);
  const [busyDomain, setBusyDomain] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);

  const inspectCaches = useCallback(async () => {
    const next: Record<string, PackStatus> = {};
    if (typeof caches === 'undefined') {
      for (const pack of WASM_PACKS) {
        next[pack.domain] = { cached: false, bytes: null };
      }
      setStatuses(next);
      return;
    }

    const cacheNames = await caches.keys();
    for (const pack of WASM_PACKS) {
      let found: Response | undefined;
      for (const name of cacheNames) {
        const cache = await caches.open(name);
        const match = await cache.match(pack.wasmUrl);
        if (match) {
          found = match;
          break;
        }
      }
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
  }, [inspectCaches]);

  const downloadPack = async (pack: WasmPackInfo) => {
    setBusyDomain(pack.domain);
    setError(null);
    try {
      const [wasmRes, jsRes] = await Promise.all([fetch(pack.wasmUrl), fetch(pack.jsUrl)]);
      if (!wasmRes.ok || !jsRes.ok) {
        throw new Error(`Pack '${pack.label}' is not built or unavailable right now.`);
      }
      if (typeof caches !== 'undefined') {
        const wasmCache = await caches.open(PACK_CACHE);
        const glueCache = await caches.open(GLUE_CACHE);
        await wasmCache.put(pack.wasmUrl, wasmRes.clone());
        await glueCache.put(pack.jsUrl, jsRes.clone());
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
      for (const pack of WASM_PACKS) {
        const [wasmRes, jsRes] = await Promise.all([fetch(pack.wasmUrl), fetch(pack.jsUrl)]);
        if (wasmRes.ok && jsRes.ok && typeof caches !== 'undefined') {
          const wasmCache = await caches.open(PACK_CACHE);
          const glueCache = await caches.open(GLUE_CACHE);
          await wasmCache.put(pack.wasmUrl, wasmRes.clone());
          await glueCache.put(pack.jsUrl, jsRes.clone());
        }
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
        await caches.delete(PACK_CACHE);
        await caches.delete(GLUE_CACHE);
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
                Offline WASM Packs
              </h1>
            </div>
            <p className="mt-1 text-sm text-text-muted">
              Pre-download per-domain Rust WebAssembly engines so every tool works on flights and
              offline devices.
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
            Cached: {cachedCount} / {WASM_PACKS.length} packs
          </span>
          <span>Storage used: {formatBytes(totalBytes)}</span>
        </div>

        <div className="flex flex-col gap-3">
          {WASM_PACKS.map((pack) => {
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
                  ? 'All Tesseract OCR language packs and the FFmpeg WASM core are bundled inside this app for 100% offline use. Neural AI models remain opt-in and cache locally on demand.'
                  : 'Larger OCR language packs, neural AI models, and FFmpeg WASM cores are opt-in, show exact sizes upfront, and stay cached locally for offline use.'}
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
