import { Eye, Lock, Unlock } from 'lucide-react';
import pixelmatch from 'pixelmatch';
import { useEffect, useRef, useState } from 'react';
import {
  ActionBar,
  BatchInputList,
  ErrorBanner,
  FileDropzone,
  OptionGroup,
  ResultStatBar,
  SegmentedControl,
  TextWorkbench,
  ToolShell,
  type LoadedFile,
} from '../../components/ui';
import { engines, type BinaryResult } from '../../engines';
import { normalizeImageInput } from '../../engines/imageCodecs';
import { useToolHandoff } from '../../platform';
import { getToolById } from '../../registry/tools';

const COMPARE_TOOL = getToolById('img-compare');
const COLLAGE_TOOL = getToolById('img-collage');
const STEGO_TOOL = getToolById('img-stego');

async function loadHtmlImage(bytes: Uint8Array, mime: string, name?: string): Promise<HTMLImageElement> {
  const norm = await normalizeImageInput(bytes, name, mime);
  const copy = new Uint8Array(norm.bytes.byteLength);
  copy.set(norm.bytes);
  const url = URL.createObjectURL(new Blob([copy.buffer], { type: norm.mimeType }));
  try {
    return await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error(`Failed to decode image ${name ?? ''}`));
      img.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function ImgCompareTool() {
  const [fileA, setFileA] = useState<LoadedFile | null>(null);
  const [fileB, setFileB] = useState<LoadedFile | null>(null);
  const [mode, setMode] = useState<'slider' | 'blink' | 'diff'>('slider');
  const [splitPct, setSplitPct] = useState(50);
  const [opacity, setOpacity] = useState(0.5);
  const [threshold, setThreshold] = useState(0.1);
  const [urlA, setUrlA] = useState<string | null>(null);
  const [urlB, setUrlB] = useState<string | null>(null);
  const [diffResult, setDiffResult] = useState<BinaryResult | null>(null);
  const [diffUrl, setDiffUrl] = useState<string | null>(null);
  const [diffStats, setDiffStats] = useState<{ changed: number; total: number; pct: number } | null>(null);
  const [error, setError] = useState<unknown>(null);
  const diffUrlRef = useRef<string | null>(null);

  const clearDiffState = () => {
    if (diffUrlRef.current) {
      URL.revokeObjectURL(diffUrlRef.current);
      diffUrlRef.current = null;
    }
    setDiffUrl(null);
    setDiffResult(null);
    setDiffStats(null);
  };

  useEffect(() => () => {
    if (diffUrlRef.current) {
      URL.revokeObjectURL(diffUrlRef.current);
      diffUrlRef.current = null;
    }
  }, []);

  useToolHandoff('img-compare', {
    onFiles: (files) => {
      if (files[0]) setFileA(files[0]);
      if (files[1]) setFileB(files[1]);
    },
  });

  useEffect(() => {
    if (!fileA) {
      setUrlA(null);
      return;
    }
    const copy = new Uint8Array(fileA.bytes.byteLength);
    copy.set(fileA.bytes);
    const u = URL.createObjectURL(new Blob([copy.buffer], { type: fileA.type || 'image/png' }));
    setUrlA(u);
    return () => URL.revokeObjectURL(u);
  }, [fileA]);

  useEffect(() => {
    if (!fileB) {
      setUrlB(null);
      return;
    }
    const copy = new Uint8Array(fileB.bytes.byteLength);
    copy.set(fileB.bytes);
    const u = URL.createObjectURL(new Blob([copy.buffer], { type: fileB.type || 'image/png' }));
    setUrlB(u);
    return () => URL.revokeObjectURL(u);
  }, [fileB]);

  useEffect(() => {
    if (!fileA || !fileB || mode !== 'diff') return;
    let active = true;
    const compute = async () => {
      try {
        setError(null);
        const [imgA, imgB] = await Promise.all([
          loadHtmlImage(fileA.bytes, fileA.type, fileA.name),
          loadHtmlImage(fileB.bytes, fileB.type, fileB.name),
        ]);
        const w = Math.max(imgA.naturalWidth || imgA.width, imgB.naturalWidth || imgB.width);
        const h = Math.max(imgA.naturalHeight || imgA.height, imgB.naturalHeight || imgB.height);
        const cA = document.createElement('canvas');
        const cB = document.createElement('canvas');
        const cOut = document.createElement('canvas');
        cA.width = cB.width = cOut.width = w;
        cA.height = cB.height = cOut.height = h;
        const ctxA = cA.getContext('2d');
        const ctxB = cB.getContext('2d');
        const ctxOut = cOut.getContext('2d');
        if (!ctxA || !ctxB || !ctxOut) throw new Error('Canvas 2D context unavailable');
        ctxA.drawImage(imgA, 0, 0, w, h);
        ctxB.drawImage(imgB, 0, 0, w, h);
        const dataA = ctxA.getImageData(0, 0, w, h);
        const dataB = ctxB.getImageData(0, 0, w, h);
        const outImg = ctxOut.createImageData(w, h);
        const changed = pixelmatch(dataA.data, dataB.data, outImg.data, w, h, { threshold });
        ctxOut.putImageData(outImg, 0, 0);
        const blob = await new Promise<Blob | null>((resolve) => cOut.toBlob(resolve, 'image/png'));
        if (!blob || !active) return;
        const bytes = new Uint8Array(await blob.arrayBuffer());
        setDiffStats({ changed, total: w * h, pct: (changed / Math.max(1, w * h)) * 100 });
        setDiffResult({ bytes, mimeType: 'image/png', suggestedExt: 'png', stats: { changed } });
        const nextUrl = URL.createObjectURL(blob);
        if (diffUrlRef.current) URL.revokeObjectURL(diffUrlRef.current);
        diffUrlRef.current = nextUrl;
        setDiffUrl(nextUrl);
      } catch (err) {
        if (active) setError(err);
      }
    };
    void compute();
    return () => {
      active = false;
    };
  }, [fileA, fileB, mode, threshold]);

  return (
    <ToolShell
      tool={COMPARE_TOOL}
      inputPanel={
        <OptionGroup
          title="Images to Compare"
          description="Load two images to inspect with a split slider, blink overlay, or pixelmatch diff heatmap."
        >
          <SegmentedControl
            label="Compare Mode"
            options={[
              { value: 'slider', label: 'Split Slider' },
              { value: 'blink', label: 'Opacity Overlay' },
              { value: 'diff', label: 'Pixel Diff' },
            ]}
            value={mode}
            onChange={setMode}
          />
          <FileDropzone
            accept="image/*,.heic,.heif,.jxl"
            label="Image A (Before / Reference)"
            file={fileA}
            enablePaste={!fileA}
            onFile={(f) => {
              clearDiffState();
              setFileA(f);
            }}
            onClear={() => {
              clearDiffState();
              setFileA(null);
            }}
          />
          <FileDropzone
            accept="image/*,.heic,.heif,.jxl"
            label="Image B (After / Candidate)"
            file={fileB}
            enablePaste={Boolean(fileA) && !fileB}
            onFile={(f) => {
              clearDiffState();
              setFileB(f);
            }}
            onClear={() => {
              clearDiffState();
              setFileB(null);
            }}
          />
          {mode === 'slider' && (
            <label className="flex flex-col gap-1 text-xs font-medium text-text-muted">
              Split Position ({splitPct}%)
              <input type="range" min={0} max={100} value={splitPct} onChange={(e) => setSplitPct(Number(e.target.value))} />
            </label>
          )}
          {mode === 'blink' && (
            <label className="flex flex-col gap-1 text-xs font-medium text-text-muted">
              Image B Opacity ({Math.round(opacity * 100)}%)
              <input type="range" min={0} max={1} step={0.02} value={opacity} onChange={(e) => setOpacity(Number(e.target.value))} />
            </label>
          )}
          {mode === 'diff' && (
            <label className="flex flex-col gap-1 text-xs font-medium text-text-muted">
              Pixel Sensitivity Threshold ({threshold.toFixed(2)})
              <input type="range" min={0} max={1} step={0.02} value={threshold} onChange={(e) => setThreshold(Number(e.target.value))} />
            </label>
          )}
        </OptionGroup>
      }
      outputPanel={
        <div className="flex flex-col gap-3">
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          {mode === 'diff' && diffStats && (
            <ResultStatBar
              items={[
                { label: 'Changed Pixels', value: diffStats.changed.toLocaleString() },
                {
                  label: 'Difference',
                  value: `${diffStats.pct.toFixed(2)}%`,
                  tone: diffStats.pct === 0 ? 'success' : 'warning',
                },
                { label: 'Similarity', value: `${(100 - diffStats.pct).toFixed(2)}%` },
              ]}
            />
          )}
          {urlA && urlB && mode === 'slider' && (
            <div className="relative mx-auto max-h-[32rem] w-full overflow-hidden rounded-2xl border border-border-default bg-surface-subtle">
              <img src={urlB} alt="Image B" className="block max-h-[32rem] w-full object-contain" />
              <div
                className="pointer-events-none absolute inset-0 overflow-hidden"
                style={{ clipPath: `inset(0 ${100 - splitPct}% 0 0)` }}
              >
                <img src={urlA} alt="Image A" className="block max-h-[32rem] w-full object-contain" />
              </div>
              <div
                className="pointer-events-none absolute inset-y-0 w-0.5 bg-accent"
                style={{ left: `${splitPct}%` }}
              />
            </div>
          )}
          {urlA && urlB && mode === 'blink' && (
            <div className="relative mx-auto max-h-[32rem] w-full overflow-hidden rounded-2xl border border-border-default bg-surface-subtle">
              <img src={urlA} alt="Image A" className="block max-h-[32rem] w-full object-contain" />
              <img
                src={urlB}
                alt="Image B overlay"
                style={{ opacity }}
                className="pointer-events-none absolute inset-0 h-full w-full object-contain"
              />
            </div>
          )}
          {mode === 'diff' && diffUrl && (
            <div className="overflow-hidden rounded-2xl border border-border-default bg-surface-subtle p-2">
              <img src={diffUrl} alt="Pixel diff heatmap" className="mx-auto max-h-[32rem] object-contain" />
            </div>
          )}
          {mode === 'diff' && diffResult && (
            <ActionBar
              binary={{
                bytes: diffResult.bytes,
                filename: 'image-diff.png',
                mimeType: 'image/png',
              }}
            />
          )}
        </div>
      }
    />
  );
}

type CollageLayout = 'vertical' | 'horizontal' | 'grid2' | 'grid3' | 'auto';

export function ImgCollageTool() {
  const [files, setFiles] = useState<LoadedFile[]>([]);
  const [layout, setLayout] = useState<CollageLayout>('grid2');
  const [gap, setGap] = useState(12);
  const [padding, setPadding] = useState(16);
  const [bgColor, setBgColor] = useState('#18181b');
  const [format, setFormat] = useState<'png' | 'jpeg' | 'webp'>('png');
  const [result, setResult] = useState<BinaryResult | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const previewUrlRef = useRef<string | null>(null);

  const clearPreviewUrl = () => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setPreviewUrl(null);
  };

  useEffect(() => () => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
  }, []);

  useToolHandoff('img-collage', {
    onFiles: (incoming) => {
      if (incoming.length > 0) setFiles((prev) => [...prev, ...incoming]);
    },
  });

  const handleBuild = async () => {
    if (files.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const imgs = await Promise.all(
        files.map((f) => loadHtmlImage(f.bytes, f.type, f.name)),
      );
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D context unavailable');

      if (layout === 'vertical') {
        const targetW = Math.min(2048, Math.max(...imgs.map((i) => i.naturalWidth || i.width)));
        const heights = imgs.map((i) => Math.round(((i.naturalHeight || i.height) / Math.max(1, i.naturalWidth || i.width)) * targetW));
        canvas.width = targetW + padding * 2;
        canvas.height = heights.reduce((a, b) => a + b, 0) + gap * (imgs.length - 1) + padding * 2;
        ctx.fillStyle = bgColor;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        let y = padding;
        imgs.forEach((img, idx) => {
          ctx.drawImage(img, padding, y, targetW, heights[idx]);
          y += heights[idx] + gap;
        });
      } else if (layout === 'horizontal') {
        const targetH = Math.min(1600, Math.max(...imgs.map((i) => i.naturalHeight || i.height)));
        const widths = imgs.map((i) => Math.round(((i.naturalWidth || i.width) / Math.max(1, i.naturalHeight || i.height)) * targetH));
        canvas.width = widths.reduce((a, b) => a + b, 0) + gap * (imgs.length - 1) + padding * 2;
        canvas.height = targetH + padding * 2;
        ctx.fillStyle = bgColor;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        let x = padding;
        imgs.forEach((img, idx) => {
          ctx.drawImage(img, x, padding, widths[idx], targetH);
          x += widths[idx] + gap;
        });
      } else {
        const cols =
          layout === 'grid2'
            ? 2
            : layout === 'grid3'
              ? 3
              : Math.ceil(Math.sqrt(imgs.length));
        const rows = Math.ceil(imgs.length / cols);
        const cellW = Math.max(240, Math.min(800, Math.round(1600 / cols)));
        const cellH = cellW;
        canvas.width = cols * cellW + (cols - 1) * gap + padding * 2;
        canvas.height = rows * cellH + (rows - 1) * gap + padding * 2;
        ctx.fillStyle = bgColor;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        imgs.forEach((img, idx) => {
          const c = idx % cols;
          const r = Math.floor(idx / cols);
          const x = padding + c * (cellW + gap);
          const y = padding + r * (cellH + gap);
          const iw = img.naturalWidth || img.width;
          const ih = img.naturalHeight || img.height;
          const scale = Math.max(cellW / Math.max(1, iw), cellH / Math.max(1, ih));
          const sw = cellW / scale;
          const sh = cellH / scale;
          ctx.drawImage(img, (iw - sw) / 2, (ih - sh) / 2, sw, sh, x, y, cellW, cellH);
        });
      }

      const mime = format === 'jpeg' ? 'image/jpeg' : format === 'webp' ? 'image/webp' : 'image/png';
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, mime, format === 'png' ? undefined : 0.9),
      );
      if (!blob) throw new Error('Failed to export collage image.');
      const bytes = new Uint8Array(await blob.arrayBuffer());
      setResult({
        bytes,
        mimeType: mime,
        suggestedExt: format === 'jpeg' ? 'jpg' : format,
        stats: { width: canvas.width, height: canvas.height, count: files.length },
      });
      const u = URL.createObjectURL(blob);
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = u;
      setPreviewUrl(u);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <ToolShell
      tool={COLLAGE_TOOL}
      inputPanel={
        <OptionGroup
          title="Collage / Stitch Images"
          description="Combine screenshots vertically, horizontally, or in responsive square grids locally."
        >
          <FileDropzone
            accept="image/*,.heic,.heif,.jxl"
            multiple
            label="Add 2 or more images"
            file={files.length === 1 ? files[0] : null}
            onFile={(f) => setFiles((prev) => [...prev, f])}
            onFiles={(incoming) => setFiles((prev) => [...prev, ...incoming])}
            onClear={() => {
              setFiles([]);
              setResult(null);
              clearPreviewUrl();
            }}
          />
          <BatchInputList
            files={files}
            onRemove={(idx) => setFiles((prev) => prev.filter((_, i) => i !== idx))}
            onClearAll={() => {
              setFiles([]);
              setResult(null);
              clearPreviewUrl();
            }}
          />
          <SegmentedControl
            label="Layout"
            options={[
              { value: 'grid2', label: '2×N Grid' },
              { value: 'grid3', label: '3×N Grid' },
              { value: 'auto', label: 'Auto' },
              { value: 'vertical', label: 'Vertical Stitch' },
              { value: 'horizontal', label: 'Horizontal' },
            ]}
            value={layout}
            onChange={setLayout}
          />
          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <label className="flex flex-col gap-1 text-text-muted">
              Gap ({gap}px)
              <input type="range" min={0} max={48} value={gap} onChange={(e) => setGap(Number(e.target.value))} />
            </label>
            <label className="flex flex-col gap-1 text-text-muted">
              Padding ({padding}px)
              <input type="range" min={0} max={64} value={padding} onChange={(e) => setPadding(Number(e.target.value))} />
            </label>
            <label className="flex flex-col gap-1 text-text-muted">
              Background
              <input type="color" value={bgColor} onChange={(e) => setBgColor(e.target.value)} className="h-9 w-full rounded border border-border-default bg-surface-subtle" />
            </label>
            <SegmentedControl
              label="Format"
              options={[
                { value: 'png', label: 'PNG' },
                { value: 'jpeg', label: 'JPG' },
                { value: 'webp', label: 'WebP' },
              ]}
              value={format}
              onChange={setFormat}
            />
          </div>
        </OptionGroup>
      }
      outputPanel={
        <div className="flex flex-col gap-3">
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          {result && (
            <ResultStatBar
              afterBytes={result.bytes.byteLength}
              items={[
                { label: 'Dimensions', value: `${result.stats.width}×${result.stats.height}` },
                { label: 'Images', value: String(result.stats.count) },
              ]}
            />
          )}
          {previewUrl && (
            <div className="overflow-hidden rounded-2xl border border-border-default bg-surface-subtle p-2">
              <img src={previewUrl} alt="Generated collage" className="mx-auto max-h-[32rem] object-contain" />
            </div>
          )}
          <ActionBar
            primaryLabel="Build Collage"
            primaryIcon={<Eye className="h-4 w-4" />}
            onPrimary={() => void handleBuild()}
            primaryDisabled={files.length === 0}
            primaryBusy={busy}
            binary={
              result
                ? {
                    bytes: result.bytes,
                    filename: `collage.${result.suggestedExt}`,
                    mimeType: result.mimeType,
                  }
                : null
            }
          />
        </div>
      }
    />
  );
}

export function ImgStegoTool() {
  const [mode, setMode] = useState<'hide' | 'reveal'>('hide');
  const [file, setFile] = useState<LoadedFile | null>(null);
  const [capacity, setCapacity] = useState<number | null>(null);
  const [message, setMessage] = useState('');
  const [passphrase, setPassphrase] = useState('');
  const [result, setResult] = useState<BinaryResult | null>(null);
  const [revealed, setRevealed] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  const inspectCap = async (f: LoadedFile) => {
    try {
      const cap = await engines.img.stegoCapacity(f.bytes);
      setCapacity(cap);
    } catch {
      setCapacity(null);
    }
  };

  useToolHandoff('img-stego', {
    onFiles: (files) => {
      if (files[0]) {
        setFile(files[0]);
        setResult(null);
        setRevealed('');
        void inspectCap(files[0]);
      }
    },
  });

  const handleRun = async () => {
    if (!file) return;
    setBusy(true);
    setError(null);
    setResult(null);
    setRevealed('');
    try {
      if (mode === 'hide') {
        const plain = new TextEncoder().encode(message);
        if (plain.byteLength === 0) throw new Error('Enter a secret message to hide.');
        const isEnc = passphrase.length > 0;
        const payload = isEnc
          ? (await engines.crypto.encryptBytes(plain, passphrase, 'aes256gcm')).bytes
          : plain;
        const out = await engines.img.embedStego(file.bytes, payload, isEnc);
        setResult(out);
      } else {
        const extracted = await engines.img.extractStego(file.bytes);
        if (extracted.encrypted) {
          if (!passphrase) {
            throw new Error('This PNG contains an encrypted hidden message — enter the passphrase to decrypt.');
          }
          const dec = await engines.crypto.decryptBytes(extracted.payload, passphrase);
          setRevealed(new TextDecoder('utf-8', { fatal: false }).decode(dec.bytes));
        } else {
          setRevealed(new TextDecoder('utf-8', { fatal: false }).decode(extracted.payload));
        }
      }
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <ToolShell
      tool={STEGO_TOOL}
      cliCommand={STEGO_TOOL.cliTemplate()}
      inputPanel={
        <OptionGroup
          title="RGB-LSB PNG Steganography"
          description="Always save and share as lossless PNG — JPEG/WebP recompression destroys hidden LSB bits."
        >
          <SegmentedControl
            label="Mode"
            options={[
              { value: 'hide', label: 'Hide Secret' },
              { value: 'reveal', label: 'Reveal Secret' },
            ]}
            value={mode}
            onChange={(m) => {
              setMode(m);
              setError(null);
              setResult(null);
              setRevealed('');
            }}
          />
          <FileDropzone
            accept="image/png,image/*"
            label={mode === 'hide' ? 'Drop carrier image' : 'Drop stego PNG image'}
            file={file}
            onFile={(f) => {
              setFile(f);
              setResult(null);
              setRevealed('');
              void inspectCap(f);
            }}
            onClear={() => {
              setFile(null);
              setCapacity(null);
              setResult(null);
              setRevealed('');
              setError(null);
            }}
          />
          {capacity !== null && mode === 'hide' && (
            <p className="text-xs text-text-muted">
              Max RGB-LSB capacity: <strong className="font-mono text-text-primary">{capacity.toLocaleString()} bytes</strong>
            </p>
          )}
          {mode === 'hide' && (
            <TextWorkbench
              singlePane
              inputLabel="Secret Message"
              inputValue={message}
              onInputChange={setMessage}
              rows={5}
            />
          )}
          <label className="flex flex-col gap-1 text-xs font-medium text-text-muted">
            Optional AES-256-GCM Passphrase
            <input
              type="password"
              value={passphrase}
              onChange={(e) => setPassphrase(e.target.value)}
              placeholder={mode === 'hide' ? 'Leave empty for plaintext LSB' : 'Required only if encrypted'}
              className="min-h-10 rounded-xl border border-border-default bg-surface-subtle px-3 text-sm text-text-primary"
            />
          </label>
        </OptionGroup>
      }
      outputPanel={
        <div className="flex flex-col gap-3">
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          {result && (
            <ResultStatBar
              afterBytes={result.bytes.byteLength}
              items={[
                { label: 'Payload', value: `${result.stats.payloadBytes} B`, tone: 'success' },
                { label: 'Encrypted', value: result.stats.encrypted ? 'AES-256-GCM' : 'No' },
              ]}
            />
          )}
          {revealed && (
            <TextWorkbench
              singlePane
              readOnlyInput
              inputLabel="Revealed Secret Message"
              inputValue={revealed}
              rows={7}
            />
          )}
          <ActionBar
            primaryLabel={mode === 'hide' ? 'Embed into PNG' : 'Extract Hidden Message'}
            primaryIcon={mode === 'hide' ? <Lock className="h-4 w-4" /> : <Unlock className="h-4 w-4" />}
            onPrimary={() => void handleRun()}
            primaryDisabled={!file}
            primaryBusy={busy}
            copyValue={revealed || null}
            binary={
              result
                ? {
                    bytes: result.bytes,
                    filename: 'stego-output.png',
                    mimeType: 'image/png',
                  }
                : null
            }
          />
        </div>
      }
    />
  );
}
