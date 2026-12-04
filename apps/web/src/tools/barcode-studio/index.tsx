import { useEffect, useState } from 'react';
import {
  ActionBar,
  ErrorBanner,
  FileDropzone,
  OptionGroup,
  ResultStatBar,
  SegmentedControl,
  SliderField,
  ToolShell,
  type LoadedFile,
} from '../../components/ui';
import { engines, type BarcodeGenerated, type DecodedBarcode } from '../../engines';
import { getToolById } from '../../registry/tools';

const TOOL = getToolById('barcode-studio');

export default function BarcodeStudioTool() {
  const [mode, setMode] = useState<'generate' | 'scan'>('generate');
  const [format, setFormat] = useState<'qr' | 'code128' | 'ean13' | 'upca' | 'datamatrix'>('qr');
  const [content, setContent] = useState('https://ogun.local');
  const [scale, setScale] = useState(6);
  const [generated, setGenerated] = useState<BarcodeGenerated | null>(null);
  const [scanFile, setScanFile] = useState<LoadedFile | null>(null);
  const [decoded, setDecoded] = useState<DecodedBarcode | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    if (mode !== 'generate') return;
    const timer = setTimeout(async () => {
      if (!content.trim()) {
        setGenerated(null);
        return;
      }
      try {
        setError(null);
        const res = await engines.util.generateBarcode(content, { format, scale, margin: 2 });
        setGenerated(res);
      } catch (err) {
        setGenerated(null);
        setError(err);
      }
    }, 100);
    return () => clearTimeout(timer);
  }, [mode, format, content, scale]);

  const handleScanFile = async (f: LoadedFile) => {
    setScanFile(f);
    setError(null);
    try {
      setDecoded(await engines.util.decodeBarcode(f.bytes));
    } catch (err) {
      setDecoded(null);
      setError(err);
    }
  };

  const inputPanel = (
    <OptionGroup title="Barcode & QR Studio">
      <SegmentedControl
        options={[
          { value: 'generate', label: 'Generate' },
          { value: 'scan', label: 'Decode Image' },
        ]}
        value={mode}
        onChange={setMode}
      />

      {mode === 'generate' ? (
        <>
          <SegmentedControl
            label="Symbology"
            options={[
              { value: 'qr', label: 'QR' },
              { value: 'code128', label: 'Code 128' },
              { value: 'ean13', label: 'EAN-13' },
              { value: 'upca', label: 'UPC-A' },
              { value: 'datamatrix', label: 'DataMatrix' },
            ]}
            value={format}
            onChange={(next) => {
              setFormat(next);
              if (next === 'ean13') setContent('4006381333931');
              else if (next === 'upca') setContent('036000291452');
              else if (next === 'code128') setContent('OGUN-2026');
              else if (next === 'qr') setContent('https://ogun.local');
            }}
          />
          <input
            type="text"
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="URL, text, or numeric barcode..."
            className="min-h-11 rounded-xl border border-border-default bg-surface-subtle px-3.5 font-mono text-sm text-text-primary focus:border-accent focus:outline-none"
          />
          <SliderField label="Module Scale" value={scale} min={2} max={12} defaultValue={6} unit="px" onChange={setScale} />
        </>
      ) : (
        <FileDropzone
          accept="image/*"
          label="Drop an image containing a QR code or barcode"
          file={scanFile}
          onFile={(f) => void handleScanFile(f)}
          onClear={() => {
            setScanFile(null);
            setDecoded(null);
          }}
        />
      )}
    </OptionGroup>
  );

  const outputPanel = (
    <>
      <ErrorBanner error={error} onDismiss={() => setError(null)} />
      {mode === 'generate' && generated && (
        <>
          <ResultStatBar
            items={[
              { label: 'Format', value: format.toUpperCase() },
              { label: 'PNG Size', value: `${generated.width}×${generated.height}` },
            ]}
          />
          <div className="flex flex-col items-center gap-4 rounded-2xl border border-border-default bg-surface-card p-6">
            <div
              className="max-w-full overflow-auto rounded-xl border border-border-default bg-surface-card p-4"
              dangerouslySetInnerHTML={{ __html: generated.svg }}
            />
            <ActionBar
              copyValue={generated.svg}
              binary={{
                bytes: generated.pngBytes,
                filename: `ogun-${format}.png`,
                mimeType: 'image/png',
              }}
            />
          </div>
        </>
      )}

      {mode === 'scan' && decoded && (
        <OptionGroup title="Decoded Payload">
          <ResultStatBar items={[{ label: 'Detected', value: decoded.format, tone: 'success' }]} />
          <p className="break-all rounded-xl border border-border-default bg-surface-subtle p-4 font-mono text-sm text-text-primary">
            {decoded.text}
          </p>
          <ActionBar copyValue={decoded.text} />
        </OptionGroup>
      )}
    </>
  );

  return (
    <ToolShell
      tool={TOOL}
      cliCommand={TOOL.cliTemplate({ format, content })}
      inputPanel={inputPanel}
      outputPanel={outputPanel}
    />
  );
}
