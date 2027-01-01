import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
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
import { useToolHandoff } from '../../platform';
import { getToolById } from '../../registry/tools';

const GENERATE_TOOL = getToolById('barcode-generate');
const SCAN_TOOL = getToolById('barcode-scan');

export function BarcodeGenerateTool() {
  const { t } = useTranslation('tools-dev');
  const [format, setFormat] = useState<'qr' | 'code128' | 'ean13' | 'upca' | 'datamatrix'>('qr');
  const [content, setContent] = useState('https://ogun.local');
  const [scale, setScale] = useState(6);
  const [generated, setGenerated] = useState<BarcodeGenerated | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    if (!generated?.svg) {
      setPreviewUrl(null);
      return;
    }
    if (typeof URL.createObjectURL === 'function') {
      const blobUrl = URL.createObjectURL(
        new Blob([generated.svg], { type: 'image/svg+xml;charset=utf-8' }),
      );
      setPreviewUrl(blobUrl);
      return () => {
        if (typeof URL.revokeObjectURL === 'function') {
          URL.revokeObjectURL(blobUrl);
        }
      };
    }
    setPreviewUrl(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(generated.svg)}`);
  }, [generated]);

  useToolHandoff('barcode-generate', {
    onText: (incoming) => {
      setFormat('qr');
      setContent(incoming.trim());
    },
  });

  useEffect(() => {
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
  }, [format, content, scale]);

  return (
    <ToolShell
      tool={GENERATE_TOOL}
      cliCommand={GENERATE_TOOL.cliTemplate({ format, content })}
      inputPanel={
        <OptionGroup title={t('barcodeStudio.generate.settingsTitle')}>
          <SegmentedControl
            label={t('barcodeStudio.generate.symbologyLabel')}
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
              else if (next === 'code128') setContent('ogun-2026');
              else if (next === 'qr') setContent('https://ogun.local');
            }}
          />
          <input
            type="text"
            aria-label={t('barcodeStudio.generate.contentAria')}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder={t('barcodeStudio.generate.contentPlaceholder')}
            className="min-h-11 rounded-xl border border-border-default bg-surface-subtle px-3.5 font-mono text-sm text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
          />
          <SliderField
            label={t('barcodeStudio.generate.moduleScale')}
            value={scale}
            min={2}
            max={12}
            defaultValue={6}
            unit="px"
            onChange={setScale}
          />
        </OptionGroup>
      }
      outputPanel={
        <>
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          {generated && (
            <>
              <ResultStatBar
                items={[
                  { label: t('barcodeStudio.generate.format'), value: format.toUpperCase() },
                  { label: t('barcodeStudio.generate.pngSize'), value: `${generated.width}×${generated.height}` },
                ]}
              />
              <div className="flex flex-col items-center gap-4 rounded-2xl border border-border-default bg-surface-card p-6">
                <div className="max-w-full overflow-auto rounded-xl border border-border-default bg-surface-card p-4">
                  {previewUrl && (
                    <img
                      src={previewUrl}
                      width={generated.width}
                      height={generated.height}
                      alt={t('barcodeStudio.generate.previewAlt', { format: format.toUpperCase() })}
                      className="block h-auto max-w-full"
                    />
                  )}
                </div>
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
        </>
      }
    />
  );
}

export function BarcodeScanTool() {
  const { t } = useTranslation('tools-dev');
  const [scanFile, setScanFile] = useState<LoadedFile | null>(null);
  const [decoded, setDecoded] = useState<DecodedBarcode | null>(null);
  const [error, setError] = useState<unknown>(null);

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

  useToolHandoff('barcode-scan', {
    onFiles: (files) => {
      if (files[0]) void handleScanFile(files[0]);
    },
  });

  return (
    <ToolShell
      tool={SCAN_TOOL}
      cliCommand={SCAN_TOOL.cliTemplate()}
      inputPanel={
        <OptionGroup title={t('barcodeStudio.scan.inputTitle')}>
          <FileDropzone
            accept="image/*"
            label={t('barcodeStudio.scan.dropzoneLabel')}
            file={scanFile}
            onFile={(f) => void handleScanFile(f)}
            onClear={() => {
              setScanFile(null);
              setDecoded(null);
            }}
          />
        </OptionGroup>
      }
      outputPanel={
        <>
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          {decoded && (
            <OptionGroup title={t('barcodeStudio.scan.outputTitle')}>
              <ResultStatBar items={[{ label: t('barcodeStudio.scan.detected'), value: decoded.format, tone: 'success' }]} />
              <p className="break-all rounded-xl border border-border-default bg-surface-subtle p-4 font-mono text-sm text-text-primary">
                {decoded.text}
              </p>
              <ActionBar copyValue={decoded.text} />
            </OptionGroup>
          )}
        </>
      }
    />
  );
}

export default BarcodeGenerateTool;
