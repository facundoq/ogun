import { useEffect, useState } from 'react';
import {
  ActionBar,
  ErrorBanner,
  OptionGroup,
  SegmentedControl,
  SliderField,
  TextWorkbench,
  ToggleField,
  ToolShell,
} from '../../components/ui';
import { engines } from '../../engines';
import { getToolById } from '../../registry/tools';

const TOOL = getToolById('text-utilities');

type SubTool = 'lines' | 'replace' | 'slug' | 'diacritics' | 'lorem' | 'mdtable';

export default function TextUtilitiesTool() {
  const [sub, setSub] = useState<SubTool>('lines');
  const [input, setInput] = useState('banana\napple\nbanana\ncherry\n  date  \n');
  const [output, setOutput] = useState('');
  const [error, setError] = useState<unknown>(null);

  // Line options
  const [dedupe, setDedupe] = useState(true);
  const [trim, setTrim] = useState(true);
  const [removeEmpty, setRemoveEmpty] = useState(true);
  const [sort, setSort] = useState<'none' | 'asc' | 'desc' | 'numeric' | 'reverse' | 'shuffle'>('asc');

  // Replace options
  const [find, setFind] = useState('banana');
  const [replace, setReplace] = useState('mango');
  const [isRegex, setIsRegex] = useState(false);

  // Lorem / Fake options
  const [loremMode, setLoremMode] = useState<'paragraphs' | 'sentences' | 'words' | 'fakejson'>('paragraphs');
  const [loremCount, setLoremCount] = useState(3);

  useEffect(() => {
    const timer = setTimeout(async () => {
      try {
        setError(null);
        if (sub === 'lines') {
          setOutput(
            await engines.text.transformLines(input, {
              deduplicate: dedupe,
              trim,
              removeEmpty,
              sort,
            }),
          );
        } else if (sub === 'replace') {
          const r = await engines.text.findAndReplace(input, {
            find,
            replace,
            isRegex,
            caseInsensitive: false,
          });
          setOutput(r.output);
        } else if (sub === 'slug') {
          const slugged = await engines.text.sanitizeSlug(input);
          const safeFile = await engines.text.sanitizeFilename(input);
          setOutput(`URL Slug:\n${slugged}\n\nSafe Filename:\n${safeFile}`);
        } else if (sub === 'diacritics') {
          setOutput(await engines.text.stripDiacritics(input, 'ascii'));
        } else if (sub === 'lorem') {
          if (loremMode === 'fakejson') {
            setOutput(await engines.text.generateFakeJson(loremCount));
          } else {
            setOutput(await engines.text.generateLorem(loremCount, loremMode));
          }
        } else if (sub === 'mdtable') {
          const trimmed = input.trim();
          if (!trimmed) {
            setOutput('');
          } else if (trimmed.startsWith('|')) {
            setOutput(await engines.text.formatMarkdownTable(trimmed));
          } else {
            setOutput(await engines.text.csvToMarkdownTable(trimmed, ','));
          }
        }
      } catch (err) {
        setError(err);
      }
    }, 90);
    return () => clearTimeout(timer);
  }, [sub, input, dedupe, trim, removeEmpty, sort, find, replace, isRegex, loremMode, loremCount]);

  const inputPanel = (
    <OptionGroup title="Writing & Line Utility">
      <SegmentedControl
        options={[
          { value: 'lines', label: 'Lines' },
          { value: 'replace', label: 'Find/Replace' },
          { value: 'slug', label: 'Slug' },
          { value: 'diacritics', label: 'Accents' },
          { value: 'lorem', label: 'Lorem/Fake' },
          { value: 'mdtable', label: 'MD Table' },
        ]}
        value={sub}
        onChange={(next) => {
          setSub(next);
          if (next === 'slug' || next === 'diacritics') {
            setInput('Café & Crème Brûlée — Report 2026!.pdf');
          } else if (next === 'mdtable') {
            setInput('Name,Role,Location\nAda,Engineer,London\nAlan,Mathematician,Manchester');
          }
        }}
      />

      {sub === 'lines' && (
        <>
          <ToggleField label="Deduplicate lines" checked={dedupe} onChange={setDedupe} />
          <ToggleField label="Trim whitespace" checked={trim} onChange={setTrim} />
          <ToggleField label="Remove empty lines" checked={removeEmpty} onChange={setRemoveEmpty} />
          <SegmentedControl
            label="Sort Order"
            options={[
              { value: 'none', label: 'Keep' },
              { value: 'asc', label: 'A→Z' },
              { value: 'desc', label: 'Z→A' },
              { value: 'numeric', label: 'Num' },
              { value: 'reverse', label: 'Rev' },
            ]}
            value={sort}
            onChange={setSort}
          />
        </>
      )}

      {sub === 'replace' && (
        <>
          <input
            type="text"
            value={find}
            onChange={(e) => setFind(e.target.value)}
            placeholder="Find..."
            className="min-h-11 rounded-xl border border-border-default bg-surface-subtle px-3 font-mono text-xs text-text-primary focus:border-accent focus:outline-none"
          />
          <input
            type="text"
            value={replace}
            onChange={(e) => setReplace(e.target.value)}
            placeholder="Replace with..."
            className="min-h-11 rounded-xl border border-border-default bg-surface-subtle px-3 font-mono text-xs text-text-primary focus:border-accent focus:outline-none"
          />
          <ToggleField label="Regular Expression" checked={isRegex} onChange={setIsRegex} />
        </>
      )}

      {sub === 'lorem' && (
        <>
          <SegmentedControl
            label="Generator"
            options={[
              { value: 'paragraphs', label: 'Paragraphs' },
              { value: 'sentences', label: 'Sentences' },
              { value: 'words', label: 'Words' },
              { value: 'fakejson', label: 'Mock JSON' },
            ]}
            value={loremMode}
            onChange={setLoremMode}
          />
          <SliderField
            label="Count"
            value={loremCount}
            min={1}
            max={50}
            defaultValue={3}
            onChange={setLoremCount}
          />
        </>
      )}

      {sub !== 'lorem' && (
        <TextWorkbench singlePane inputLabel="Input" inputValue={input} onInputChange={setInput} rows={7} />
      )}
    </OptionGroup>
  );

  const outputPanel = (
    <>
      <ErrorBanner error={error} onDismiss={() => setError(null)} />
      <TextWorkbench
        singlePane
        readOnlyInput
        inputLabel="Output"
        inputValue={output}
        downloadFilename={`${sub}.txt`}
        rows={10}
      />
      <ActionBar copyValue={output} />
    </>
  );

  return (
    <ToolShell
      tool={TOOL}
      cliCommand={TOOL.cliTemplate({ sub })}
      inputPanel={inputPanel}
      outputPanel={outputPanel}
    />
  );
}
