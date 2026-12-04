import { Sparkles } from 'lucide-react';
import { useState } from 'react';
import {
  ActionBar,
  ErrorBanner,
  OptionGroup,
  ResultStatBar,
  SegmentedControl,
  TextWorkbench,
  ToggleField,
  ToolShell,
} from '../../components/ui';
import { engines, type BibtexCleanResult } from '../../engines';
import { getToolById } from '../../registry/tools';

const TOOL = getToolById('doc-citations');

const SAMPLE_BIB = `@article{turing1950,
  author = {Alan Turing},
  title = {Computing Machinery and Intelligence},
  journal = {Mind},
  year = {1950}
}
@book{knuth1968,
  author = {Donald E. Knuth},
  title = {The Art of Computer Programming},
  publisher = {Addison-Wesley},
  year = {1968}
}`;

export default function DocCitationsTool() {
  const [mode, setMode] = useState<'clean' | 'convert'>('clean');
  const [from, setFrom] = useState<'bibtex' | 'ris' | 'csljson'>('bibtex');
  const [to, setTo] = useState<'bibtex' | 'ris' | 'csljson'>('ris');
  const [sort, setSort] = useState(true);
  const [dedupe, setDedupe] = useState(true);
  const [input, setInput] = useState(SAMPLE_BIB);
  const [output, setOutput] = useState('');
  const [cleanMeta, setCleanMeta] = useState<BibtexCleanResult | null>(null);
  const [error, setError] = useState<unknown>(null);

  const handleRun = async () => {
    setError(null);
    try {
      if (mode === 'clean') {
        const res = await engines.doc.cleanBibtex(input, sort, dedupe);
        setCleanMeta(res);
        setOutput(res.formatted);
      } else {
        setCleanMeta(null);
        setOutput(await engines.doc.convertCitations(input, from, to));
      }
    } catch (err) {
      setError(err);
    }
  };

  const actions = (
    <ActionBar
      primaryLabel={mode === 'clean' ? 'Clean & Validate BibTeX' : `Convert ${from.toUpperCase()} → ${to.toUpperCase()}`}
      primaryIcon={<Sparkles className="h-4 w-4" />}
      onPrimary={() => void handleRun()}
      copyValue={output || null}
    />
  );

  const inputPanel = (
    <OptionGroup title="Academic Citations Suite">
      <SegmentedControl
        options={[
          { value: 'clean', label: 'BibTeX Cleaner' },
          { value: 'convert', label: 'Convert Format' },
        ]}
        value={mode}
        onChange={setMode}
      />
      {mode === 'clean' ? (
        <>
          <ToggleField label="Sort entries alphabetically by key" checked={sort} onChange={setSort} />
          <ToggleField label="Deduplicate identical citation keys" checked={dedupe} onChange={setDedupe} />
        </>
      ) : (
        <>
          <SegmentedControl
            label="From"
            options={[
              { value: 'bibtex', label: 'BibTeX' },
              { value: 'ris', label: 'RIS' },
              { value: 'csljson', label: 'CSL-JSON' },
            ]}
            value={from}
            onChange={setFrom}
          />
          <SegmentedControl
            label="To"
            options={[
              { value: 'bibtex', label: 'BibTeX' },
              { value: 'ris', label: 'RIS' },
              { value: 'csljson', label: 'CSL-JSON' },
            ]}
            value={to}
            onChange={setTo}
          />
        </>
      )}
      <TextWorkbench singlePane inputLabel="Bibliography Input" inputValue={input} onInputChange={setInput} rows={9} />
      <div className="hidden lg:block">{actions}</div>
    </OptionGroup>
  );

  const outputPanel = (
    <>
      <ErrorBanner error={error} onDismiss={() => setError(null)} />
      {cleanMeta && (
        <>
          <ResultStatBar
            items={[
              { label: 'Entries', value: String(cleanMeta.entryCount), tone: 'success' },
              { label: 'Duplicates Removed', value: String(cleanMeta.duplicatesRemoved) },
              {
                label: 'Warnings',
                value: String(cleanMeta.issues.length),
                tone: cleanMeta.issues.length > 0 ? 'warning' : 'success',
              },
            ]}
          />
          {cleanMeta.issues.length > 0 && (
            <OptionGroup title="Validation Issues">
              <ul className="flex flex-col gap-1.5 font-mono text-xs text-status-warning">
                {cleanMeta.issues.map((issue, idx) => (
                  <li key={idx}>
                    [{issue.key}] {issue.message}
                  </li>
                ))}
              </ul>
            </OptionGroup>
          )}
        </>
      )}
      <TextWorkbench
        singlePane
        readOnlyInput
        inputLabel="Formatted / Converted Citations"
        inputValue={output}
        downloadFilename={mode === 'clean' ? 'cleaned.bib' : `citations.${to === 'csljson' ? 'json' : to === 'bibtex' ? 'bib' : 'ris'}`}
        rows={11}
      />
    </>
  );

  return (
    <ToolShell
      tool={TOOL}
      cliCommand={TOOL.cliTemplate({ mode, from, to })}
      inputPanel={inputPanel}
      outputPanel={outputPanel}
      mobileActionBar={actions}
    />
  );
}
