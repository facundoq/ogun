import { FileOutput } from 'lucide-react';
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

const TOOL = getToolById('doc-converter');

const FROM_OPTS = [
  { value: 'markdown', label: 'Markdown' },
  { value: 'html', label: 'HTML' },
  { value: 'txt', label: 'TXT' },
  { value: 'docx', label: 'DOCX' },
] as const;

const TO_OPTS = [
  { value: 'html', label: 'HTML' },
  { value: 'markdown', label: 'Markdown' },
  { value: 'txt', label: 'TXT' },
  { value: 'docx', label: 'DOCX' },
  { value: 'pdf', label: 'PDF' },
] as const;

export default function DocConverterTool() {
  const [from, setFrom] = useState<'markdown' | 'html' | 'txt' | 'docx'>('markdown');
  const [to, setTo] = useState<'html' | 'markdown' | 'txt' | 'docx' | 'pdf'>('html');
  const [textInput, setTextInput] = useState(
    '# Ogun Document Converter\n\nConvert **Markdown**, **HTML**, **TXT**, **DOCX**, and **PDF** 100% locally in Rust WASM.\n\n- Zero server uploads\n- Full offline privacy',
  );
  const [file, setFile] = useState<LoadedFile | null>(null);
  const [result, setResult] = useState<BinaryResult | null>(null);
  const [textOutput, setTextOutput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const handleConvert = async () => {
    setBusy(true);
    setError(null);
    try {
      const bytes = from === 'docx' ? file?.bytes : new TextEncoder().encode(textInput);
      if (!bytes || bytes.byteLength === 0) {
        throw new Error('Provide text input or upload a .docx file.');
      }
      const out = await engines.doc.convertDocument(bytes, from, to);
      setResult(out);
      if (to === 'docx' || to === 'pdf') {
        setTextOutput(
          `Generated ${to.toUpperCase()} binary (${out.bytes.byteLength} bytes). Tap Save or Share to export.`,
        );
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
      primaryLabel={`Convert to ${to.toUpperCase()}`}
      primaryIcon={<FileOutput className="h-4 w-4" />}
      onPrimary={() => void handleConvert()}
      primaryBusy={busy}
      copyValue={to !== 'docx' && to !== 'pdf' && textOutput ? textOutput : null}
      binary={
        result
          ? { bytes: result.bytes, filename: `document.${result.suggestedExt}`, mimeType: result.mimeType }
          : null
      }
    />
  );

  const inputPanel = (
    <OptionGroup
      title="Document Conversion"
      description="Note: Complex Word/ODT layouts export as clean flowing text/paragraphs; for full desktop print fidelity use native print-to-PDF."
    >
      <SegmentedControl label="From" options={FROM_OPTS} value={from} onChange={setFrom} />
      <SegmentedControl label="To" options={TO_OPTS} value={to} onChange={setTo} />
      {from === 'docx' ? (
        <FileDropzone accept=".docx" label="Drop a Word (.docx) file" file={file} onFile={setFile} onClear={() => setFile(null)} />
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
          items={[{ label: 'Format', value: to.toUpperCase(), tone: 'success' }]}
        />
      )}
      <TextWorkbench
        singlePane
        readOnlyInput
        inputLabel={`Output (${to.toUpperCase()})`}
        inputValue={textOutput}
        downloadFilename={`document.${to === 'markdown' ? 'md' : to}`}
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
