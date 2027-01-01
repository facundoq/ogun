import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActionBar,
  ErrorBanner,
  OptionGroup,
  SegmentedControl,
  TextWorkbench,
  ToolShell,
} from '../../components/ui';
import { engines } from '../../engines';
import {
  formatCslJsonAsStyle,
  isFormattedCitationStyle,
  type FormattedCitationStyle,
} from '../../engines/citationStyles';
import { useToolHandoff } from '../../platform';
import { getToolById } from '../../registry/tools';

const TOOL = getToolById('doc-citations');

type SourceFormat = 'bibtex' | 'ris' | 'csljson';
type TargetFormat = SourceFormat | FormattedCitationStyle;

const SOURCE_OPTIONS: { value: SourceFormat; label: string }[] = [
  { value: 'bibtex', label: 'BibTeX' },
  { value: 'ris', label: 'RIS' },
  { value: 'csljson', label: 'CSL-JSON' },
];

const TARGET_OPTIONS: { value: TargetFormat; label: string }[] = [
  { value: 'apa', label: 'APA' },
  { value: 'chicago', label: 'Chicago' },
  { value: 'ieee', label: 'IEEE' },
  { value: 'mla', label: 'MLA' },
  { value: 'harvard', label: 'Harvard' },
  { value: 'vancouver', label: 'Vancouver' },
  { value: 'ris', label: 'RIS' },
  { value: 'csljson', label: 'CSL-JSON' },
  { value: 'bibtex', label: 'BibTeX' },
];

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

function getDownloadFilename(to: TargetFormat): string {
  if (to === 'csljson') return 'citations.json';
  if (to === 'bibtex') return 'citations.bib';
  if (to === 'ris') return 'citations.ris';
  return `citations-${to}.txt`;
}

export default function DocCitationsTool() {
  const { t } = useTranslation('tools-docs');
  const [from, setFrom] = useState<SourceFormat>('bibtex');
  const [to, setTo] = useState<TargetFormat>('apa');
  const [input, setInput] = useState(SAMPLE_BIB);
  const [output, setOutput] = useState('');
  const [error, setError] = useState<unknown>(null);

  useToolHandoff('doc-citations', {
    onText: (incoming) => {
      if (/^TY\s+-\s+/m.test(incoming)) setFrom('ris');
      else if (incoming.trim().startsWith('[') || incoming.trim().startsWith('{')) setFrom('csljson');
      else setFrom('bibtex');
      setInput(incoming);
    },
    onFiles: (files) => {
      if (!files[0]) return;
      const decoded = new TextDecoder('utf-8', { fatal: false }).decode(files[0].bytes);
      if (files[0].name.toLowerCase().endsWith('.ris') || /^TY\s+-\s+/m.test(decoded)) {
        setFrom('ris');
      } else {
        setFrom('bibtex');
      }
      setInput(decoded);
    },
  });

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      if (!input.trim()) {
        setOutput('');
        setError(null);
        return;
      }
      try {
        setError(null);
        let converted: string;
        if (isFormattedCitationStyle(to)) {
          const cslJson =
            from === 'csljson'
              ? input
              : await engines.doc.convertCitations(input, from, 'csljson');
          if (cancelled) return;
          converted = await formatCslJsonAsStyle(cslJson, to);
        } else {
          converted = await engines.doc.convertCitations(input, from, to);
        }
        if (cancelled) return;
        setOutput(converted);
      } catch (err) {
        if (cancelled) return;
        setError(err);
      }
    }, 90);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [from, to, input]);

  const inputPanel = (
    <OptionGroup title={t('docCitations.title')}>
      <SegmentedControl label={t('docCitations.from')} options={SOURCE_OPTIONS} value={from} onChange={setFrom} />
      <SegmentedControl label={t('docCitations.to')} options={TARGET_OPTIONS} value={to} onChange={setTo} />
      <TextWorkbench
        singlePane
        inputLabel={t('docCitations.sourceCitations')}
        inputValue={input}
        onInputChange={setInput}
        rows={10}
      />
    </OptionGroup>
  );

  const outputPanel = (
    <>
      <ErrorBanner error={error} onDismiss={() => setError(null)} />
      {output && (
        <>
          <TextWorkbench
            singlePane
            readOnlyInput
            inputLabel={t('docCitations.convertedCitations')}
            inputValue={output}
            downloadFilename={getDownloadFilename(to)}
            rows={11}
          />
          <ActionBar copyValue={output} />
        </>
      )}
    </>
  );

  return (
    <ToolShell
      tool={TOOL}
      cliCommand={
        isFormattedCitationStyle(to) ? undefined : TOOL.cliTemplate({ from, to })
      }
      inputPanel={inputPanel}
      outputPanel={outputPanel}
    />
  );
}
