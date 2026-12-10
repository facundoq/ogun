import { useEffect, useRef, useState } from 'react';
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
import { useToolHandoff } from '../../platform';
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
  const [textInput, setTextInput] = useState(
    'name,role,year\nAda Lovelace,Mathematician,1843\nAlan Turing,Computer Scientist,1936\n',
  );
  const [file, setFile] = useState<LoadedFile | null>(null);
  const [result, setResult] = useState<BinaryResult | null>(null);
  const [textOutput, setTextOutput] = useState('');
  const [error, setError] = useState<unknown>(null);
  const runIdRef = useRef(0);

  useToolHandoff('doc-data-converter', {
    onText: (incoming, hint) => {
      if (hint && ['csv', 'tsv', 'json', 'yaml', 'toml', 'xml'].includes(hint)) {
        setFrom(hint as Format);
        if (hint === 'json') setTo('yaml');
        else if (hint === 'yaml') setTo('json');
      }
      setTextInput(incoming);
    },
    onFiles: (files) => {
      const f = files[0];
      if (!f) return;
      const ext = f.name.split('.').pop()?.toLowerCase();
      if (ext === 'xlsx' || ext === 'xls' || ext === 'ods') {
        setFrom('xlsx');
        setTo('csv');
        setFile(f);
      } else {
        const map: Record<string, Format> = {
          csv: 'csv',
          tsv: 'tsv',
          json: 'json',
          yaml: 'yaml',
          yml: 'yaml',
          toml: 'toml',
          xml: 'xml',
        };
        if (ext && map[ext]) {
          setFrom(map[ext]);
          if (map[ext] === 'json') setTo('yaml');
        }
        setTextInput(new TextDecoder('utf-8', { fatal: false }).decode(f.bytes));
      }
    },
  });

  useEffect(() => {
    const id = ++runIdRef.current;
    const timer = setTimeout(async () => {
      const inputBytes = from === 'xlsx' ? file?.bytes : new TextEncoder().encode(textInput);
      if (!inputBytes || inputBytes.byteLength === 0) {
        setResult(null);
        setTextOutput('');
        setError(null);
        return;
      }
      try {
        setError(null);
        const out = await engines.doc.convertStructuredData(inputBytes, from, to);
        if (runIdRef.current !== id) return;
        setResult(out);
        if (to === 'xlsx') {
          setTextOutput(
            `Generated Excel spreadsheet (${out.bytes.byteLength} bytes). Use Save to download.`,
          );
        } else {
          setTextOutput(new TextDecoder().decode(out.bytes));
        }
      } catch (err) {
        if (runIdRef.current !== id) return;
        setResult(null);
        setError(err);
      }
    }, 150);
    return () => clearTimeout(timer);
  }, [from, to, textInput, file]);

  return (
    <ToolShell
      tool={TOOL}
      cliCommand={TOOL.cliTemplate({ from, to })}
      inputPanel={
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
            <TextWorkbench
              singlePane
              inputLabel={`Input (${from.toUpperCase()})`}
              inputValue={textInput}
              onInputChange={setTextInput}
              rows={8}
            />
          )}
        </OptionGroup>
      }
      outputPanel={
        <>
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          {result && (
            <ResultStatBar
              beforeBytes={Number(result.stats.inputBytes ?? 0)}
              afterBytes={result.bytes.byteLength}
              items={[{ label: 'Output', value: to.toUpperCase(), tone: 'success' }]}
            />
          )}
          {(result || textOutput) && (
            <>
              <TextWorkbench
                singlePane
                readOnlyInput
                inputLabel={`Output (${to.toUpperCase()})`}
                inputValue={textOutput}
                downloadFilename={`converted.${to}`}
                rows={11}
              />
              <ActionBar
                copyValue={to !== 'xlsx' && textOutput ? textOutput : null}
                binary={
                  result
                    ? {
                        bytes: result.bytes,
                        filename: `converted.${result.suggestedExt}`,
                        mimeType: result.mimeType,
                      }
                    : null
                }
              />
            </>
          )}
        </>
      }
    />
  );
}
