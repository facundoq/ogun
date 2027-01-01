import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActionBar,
  ErrorBanner,
  OptionGroup,
  ResultStatBar,
  TextWorkbench,
  ToggleField,
  ToolShell,
} from '../../components/ui';
import { engines, type BibtexCleanResult } from '../../engines';
import { useToolHandoff } from '../../platform';
import { getToolById } from '../../registry/tools';

const TOOL = getToolById('doc-bibtex');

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

export default function DocBibtexTool() {
  const { t } = useTranslation('tools-docs');
  const [sort, setSort] = useState(true);
  const [dedupe, setDedupe] = useState(true);
  const [input, setInput] = useState(SAMPLE_BIB);
  const [output, setOutput] = useState('');
  const [cleanMeta, setCleanMeta] = useState<BibtexCleanResult | null>(null);
  const [error, setError] = useState<unknown>(null);

  useToolHandoff('doc-bibtex', {
    onText: (incoming) => setInput(incoming),
    onFiles: (files) => {
      if (files[0]) setInput(new TextDecoder('utf-8', { fatal: false }).decode(files[0].bytes));
    },
  });

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      if (!input.trim()) {
        setOutput('');
        setCleanMeta(null);
        setError(null);
        return;
      }
      try {
        setError(null);
        const res = await engines.doc.cleanBibtex(input, sort, dedupe);
        if (cancelled) return;
        setCleanMeta(res);
        setOutput(res.formatted);
      } catch (err) {
        if (cancelled) return;
        setError(err);
      }
    }, 90);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [sort, dedupe, input]);

  const inputPanel = (
    <OptionGroup title={t('docBibtex.title')}>
      <ToggleField label={t('docBibtex.sortEntries')} checked={sort} onChange={setSort} />
      <ToggleField label={t('docBibtex.dedupeKeys')} checked={dedupe} onChange={setDedupe} />
      <TextWorkbench singlePane inputLabel={t('docBibtex.rawInput')} inputValue={input} onInputChange={setInput} rows={10} />
    </OptionGroup>
  );

  const outputPanel = (
    <>
      <ErrorBanner error={error} onDismiss={() => setError(null)} />
      {cleanMeta && (
        <>
          <ResultStatBar
            items={[
              { label: t('docBibtex.entries'), value: String(cleanMeta.entryCount), tone: 'success' },
              { label: t('docBibtex.duplicatesRemoved'), value: String(cleanMeta.duplicatesRemoved) },
              {
                label: t('docBibtex.warnings'),
                value: String(cleanMeta.issues.length),
                tone: cleanMeta.issues.length > 0 ? 'warning' : 'success',
              },
            ]}
          />
          {cleanMeta.issues.length > 0 && (
            <OptionGroup title={t('docBibtex.validationIssues')}>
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
      {output && (
        <>
          <TextWorkbench
            singlePane
            readOnlyInput
            inputLabel={t('docBibtex.cleanedOutput')}
            inputValue={output}
            downloadFilename="cleaned.bib"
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
      cliCommand={TOOL.cliTemplate({ sort, dedupe })}
      inputPanel={inputPanel}
      outputPanel={outputPanel}
    />
  );
}
