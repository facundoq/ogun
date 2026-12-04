import { ArrowRightLeft } from 'lucide-react';
import { useState } from 'react';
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
import { engines, type BinaryResult } from '../../engines';
import { getToolById } from '../../registry/tools';

const TOOL = getToolById('doc-data-converter');

const FORMATS = [
  { value: 'csv', label: 'CSV' },
  { value: 'tsv', label: 'TSV' },
  { value: 'json', label: 'JSON' },
  { value: 'yaml', label: 'YAML' },
  { value: 'toml', label: 'TOML' },
  { value: 'xml', label: 'XML' },
  { value: 'xlsx', label: 'XLSX' },
] as const;

type Format = (typeof FORMATS)[number]['value'];

export default function DocDataConverterTool() {
  const [from, setFrom] = useState<Format>('csv');
  const [to, setTo] = useState<Format>('json');
  const [textInput, setTextInput] = useState('name,role,year\nAda Lovelace,Mathematician,1843\nAlan Turing,Computer Scientist,1936\n');
  const [file, setFile] = useState<LoadedFile | null>(null);
  const [result, setResult] = useState<BinaryResult | null>(null);
  const [textOutput, setTextOutput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const handleConvert = async () => {
    setBusy(true);
    setError(null);
    try {
      const inputBytes = from === 'xlsx' ? file?.bytes : new TextEncoder().encode(textInput);
      if (!inputBytes || inputBytes.byteLength === 0) {
        throw new Error('Provide text input or upload an Excel (.xlsx) file.');
      }
      const out = await engines.doc.convertStructuredData(inputBytes, from, to);
      setResult(out);
      if (to === 'xlsx') {
        setTextOutput(`Generated Excel spreadsheet (${out.bytes.byteLength} bytes). Use Save to download.`);
      } else {
        setTextOutput(new TextDecoder().decode(out.bytes));
      }
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const actions = (
    <ActionBar
      primaryLabel={`Convert ${from.toUpperCase()} → ${to.toUpperCase()}`}
      primaryIcon={<ArrowRightLeft className="h-4 w-4" />}
      onPrimary={() => void handleConvert()}
      primaryBusy={busy}
      copyValue={to !== 'xlsx' && textOutput ? textOutput : null}
      binary={
        result
          ? { bytes: result.bytes, filename: `converted.${result.suggestedExt}`, mimeType: result.mimeType }
          : null
      }
    />
  );

  const inputPanel = (
    <OptionGroup title="Structured Data Conversion">
      <SegmentedControl label="From Format" options={FORMATS} value={from} onChange={setFrom} />
      <SegmentedControl label="To Format" options={FORMATS} value={to} onChange={setTo} />
      {from === 'xlsx' ? (
        <FileDropzone
          accept=".xlsx,.xls,.ods"
          label="Drop an Excel spreadsheet (.xlsx)"
          file={file}
          onFile={setFile}
          onClear={() => setFile(null)}
        />
      ) : (
        <TextWorkbench singlePane inputLabel={`Input (${from.toUpperCase()})`} inputValue={textInput} onInputChange={setTextInput} rows={8} />
      )}
      <div className="hidden lg:block">{actions}</div>
    </OptionGroup>
  );

  const outputPanel = (
    <>
      <ErrorBanner error={error} onDismiss={() => setError(null)} />
      {result && (
        <ResultStatBar
          beforeBytes={Number(result.stats.inputBytes ?? 0)}
          afterBytes={result.bytes.byteLength}
          items={[{ label: 'Output', value: to.toUpperCase(), tone: 'success' }]}
        />
      )}
      <TextWorkbench
        singlePane
        readOnlyInput
        inputLabel={`Output (${to.toUpperCase()})`}
        inputValue={textOutput}
        downloadFilename={`converted.${to}`}
        rows={11}
      />
    </>
  );

  return (
    <ToolShell
      tool={TOOL}
      cliCommand={TOOL.cliTemplate({ from, to })}
      inputPanel={inputPanel}
      outputPanel={outputPanel}
      mobileActionBar={actions}
    />
  );
}
