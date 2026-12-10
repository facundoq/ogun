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
import { useToolHandoff } from '../../platform';
import { getToolById } from '../../registry/tools';

const LINES_TOOL = getToolById('text-lines');
const REPLACE_TOOL = getToolById('text-replace');
const SLUG_TOOL = getToolById('text-slug');
const ACCENTS_TOOL = getToolById('text-accents');
const LOREM_TOOL = getToolById('text-lorem');
const MD_TABLE_TOOL = getToolById('text-md-table');

export function TextLinesTool() {
  const [input, setInput] = useState('banana\napple\nbanana\ncherry\n  date  \n');
  const [dedupe, setDedupe] = useState(true);
  const [trim, setTrim] = useState(true);
  const [removeEmpty, setRemoveEmpty] = useState(true);
  const [sort, setSort] = useState<'none' | 'asc' | 'desc' | 'numeric' | 'reverse' | 'shuffle'>('asc');
  const [output, setOutput] = useState('');
  const [error, setError] = useState<unknown>(null);

  useToolHandoff('text-lines', {
    onText: (incoming) => setInput(incoming),
  });

  useEffect(() => {
    const timer = setTimeout(async () => {
      try {
        setError(null);
        setOutput(
          await engines.text.transformLines(input, {
            deduplicate: dedupe,
            trim,
            removeEmpty,
            sort,
          }),
        );
      } catch (err) {
        setError(err);
      }
    }, 90);
    return () => clearTimeout(timer);
  }, [input, dedupe, trim, removeEmpty, sort]);

  return (
    <ToolShell
      tool={LINES_TOOL}
      cliCommand={LINES_TOOL.cliTemplate({ dedupe, sort })}
      inputPanel={
        <OptionGroup title="Line Options">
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
          <TextWorkbench
            singlePane
            inputLabel="Input Lines"
            inputValue={input}
            onInputChange={setInput}
            rows={7}
          />
        </OptionGroup>
      }
      outputPanel={
        <>
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          {output && (
            <>
              <TextWorkbench
                singlePane
                readOnlyInput
                inputLabel="Processed Lines"
                inputValue={output}
                downloadFilename="lines.txt"
                rows={10}
              />
              <ActionBar copyValue={output} />
            </>
          )}
        </>
      }
    />
  );
}

export function TextReplaceTool() {
  const [input, setInput] = useState('banana\napple\nbanana\ncherry\n');
  const [find, setFind] = useState('banana');
  const [replace, setReplace] = useState('mango');
  const [isRegex, setIsRegex] = useState(false);
  const [caseInsensitive, setCaseInsensitive] = useState(false);
  const [output, setOutput] = useState('');
  const [error, setError] = useState<unknown>(null);

  useToolHandoff('text-replace', {
    onText: (incoming) => setInput(incoming),
  });

  useEffect(() => {
    const timer = setTimeout(async () => {
      try {
        setError(null);
        const r = await engines.text.findAndReplace(input, {
          find,
          replace,
          isRegex,
          caseInsensitive,
        });
        setOutput(r.output);
      } catch (err) {
        setError(err);
      }
    }, 90);
    return () => clearTimeout(timer);
  }, [input, find, replace, isRegex, caseInsensitive]);

  return (
    <ToolShell
      tool={REPLACE_TOOL}
      cliCommand={REPLACE_TOOL.cliTemplate()}
      inputPanel={
        <OptionGroup title="Find & Replace">
          <input
            type="text"
            aria-label="Find text or pattern"
            value={find}
            onChange={(e) => setFind(e.target.value)}
            placeholder="Find..."
            className="min-h-11 rounded-xl border border-border-default bg-surface-subtle px-3 font-mono text-xs text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
          />
          <input
            type="text"
            aria-label="Replacement text"
            value={replace}
            onChange={(e) => setReplace(e.target.value)}
            placeholder="Replace with..."
            className="min-h-11 rounded-xl border border-border-default bg-surface-subtle px-3 font-mono text-xs text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
          />
          <ToggleField label="Regular Expression" checked={isRegex} onChange={setIsRegex} />
          <ToggleField
            label="Case Insensitive"
            checked={caseInsensitive}
            onChange={setCaseInsensitive}
          />
          <TextWorkbench
            singlePane
            inputLabel="Source Text"
            inputValue={input}
            onInputChange={setInput}
            rows={7}
          />
        </OptionGroup>
      }
      outputPanel={
        <>
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          {output && (
            <>
              <TextWorkbench
                singlePane
                readOnlyInput
                inputLabel="Replaced Output"
                inputValue={output}
                downloadFilename="replaced.txt"
                rows={10}
              />
              <ActionBar copyValue={output} />
            </>
          )}
        </>
      }
    />
  );
}

export function TextSlugTool() {
  const [input, setInput] = useState('Café & Crème Brûlée — Report 2026!.pdf');
  const [slug, setSlug] = useState('');
  const [safeFilename, setSafeFilename] = useState('');
  const [error, setError] = useState<unknown>(null);

  useToolHandoff('text-slug', {
    onText: (incoming) => setInput(incoming.trim()),
  });

  useEffect(() => {
    const timer = setTimeout(async () => {
      try {
        setError(null);
        const [slugged, safeFile] = await Promise.all([
          engines.text.sanitizeSlug(input),
          engines.text.sanitizeFilename(input),
        ]);
        setSlug(slugged);
        setSafeFilename(safeFile);
      } catch (err) {
        setError(err);
      }
    }, 90);
    return () => clearTimeout(timer);
  }, [input]);

  const combinedOutput = `URL Slug:\n${slug}\n\nSafe Filename:\n${safeFilename}`;

  return (
    <ToolShell
      tool={SLUG_TOOL}
      cliCommand={SLUG_TOOL.cliTemplate()}
      inputPanel={
        <OptionGroup title="Title or Path Input">
          <TextWorkbench
            singlePane
            inputLabel="Input"
            inputValue={input}
            onInputChange={setInput}
            rows={5}
          />
        </OptionGroup>
      }
      outputPanel={
        <>
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          <OptionGroup title="URL Slug">
            <p className="break-all rounded-xl border border-border-default bg-surface-subtle p-3.5 font-mono text-sm text-accent">
              {slug || '—'}
            </p>
            <ActionBar copyValue={slug || null} />
          </OptionGroup>
          <OptionGroup title="Safe Filename">
            <p className="break-all rounded-xl border border-border-default bg-surface-subtle p-3.5 font-mono text-sm text-text-primary">
              {safeFilename || '—'}
            </p>
            <ActionBar copyValue={safeFilename || null} />
          </OptionGroup>
          <TextWorkbench
            singlePane
            readOnlyInput
            inputLabel="Combined Output"
            inputValue={combinedOutput}
            downloadFilename="slug.txt"
            rows={5}
          />
        </>
      }
    />
  );
}

export function TextAccentsTool() {
  const [input, setInput] = useState('Café & Crème Brûlée — Niño, Über, Łódź, Façade!');
  const [output, setOutput] = useState('');
  const [error, setError] = useState<unknown>(null);

  useToolHandoff('text-accents', {
    onText: (incoming) => setInput(incoming),
  });

  useEffect(() => {
    const timer = setTimeout(async () => {
      try {
        setError(null);
        setOutput(await engines.text.stripDiacritics(input, 'ascii'));
      } catch (err) {
        setError(err);
      }
    }, 90);
    return () => clearTimeout(timer);
  }, [input]);

  return (
    <ToolShell
      tool={ACCENTS_TOOL}
      cliCommand={ACCENTS_TOOL.cliTemplate()}
      inputPanel={
        <OptionGroup title="Unicode Input">
          <TextWorkbench
            singlePane
            inputLabel="Input with Accents / Diacritics"
            inputValue={input}
            onInputChange={setInput}
            rows={8}
          />
        </OptionGroup>
      }
      outputPanel={
        <>
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          {output && (
            <>
              <TextWorkbench
                singlePane
                readOnlyInput
                inputLabel="ASCII Output"
                inputValue={output}
                downloadFilename="ascii.txt"
                rows={10}
              />
              <ActionBar copyValue={output} />
            </>
          )}
        </>
      }
    />
  );
}

export function TextLoremTool() {
  const [loremMode, setLoremMode] = useState<'paragraphs' | 'sentences' | 'words' | 'fakejson'>(
    'paragraphs',
  );
  const [loremCount, setLoremCount] = useState(3);
  const [output, setOutput] = useState('');
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    const timer = setTimeout(async () => {
      try {
        setError(null);
        if (loremMode === 'fakejson') {
          setOutput(await engines.text.generateFakeJson(loremCount));
        } else {
          setOutput(await engines.text.generateLorem(loremCount, loremMode));
        }
      } catch (err) {
        setError(err);
      }
    }, 90);
    return () => clearTimeout(timer);
  }, [loremMode, loremCount]);

  return (
    <ToolShell
      tool={LOREM_TOOL}
      cliCommand={LOREM_TOOL.cliTemplate({ count: loremCount })}
      inputPanel={
        <OptionGroup title="Placeholder Generator">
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
        </OptionGroup>
      }
      outputPanel={
        <>
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          <TextWorkbench
            singlePane
            readOnlyInput
            inputLabel={loremMode === 'fakejson' ? 'Mock JSON Dataset' : 'Generated Text'}
            inputValue={output}
            downloadFilename={loremMode === 'fakejson' ? 'mock-data.json' : 'lorem.txt'}
            rows={12}
          />
          <ActionBar copyValue={output} />
        </>
      }
    />
  );
}

export function TextMdTableTool() {
  const [input, setInput] = useState(
    'Name,Role,Location\nAda,Engineer,London\nAlan,Mathematician,Manchester',
  );
  const [output, setOutput] = useState('');
  const [error, setError] = useState<unknown>(null);

  useToolHandoff('text-md-table', {
    onText: (incoming) => setInput(incoming),
  });

  useEffect(() => {
    const timer = setTimeout(async () => {
      try {
        setError(null);
        const trimmed = input.trim();
        if (!trimmed) {
          setOutput('');
        } else if (trimmed.startsWith('|')) {
          setOutput(await engines.text.formatMarkdownTable(trimmed));
        } else {
          setOutput(await engines.text.csvToMarkdownTable(trimmed, ','));
        }
      } catch (err) {
        setError(err);
      }
    }, 90);
    return () => clearTimeout(timer);
  }, [input]);

  return (
    <ToolShell
      tool={MD_TABLE_TOOL}
      cliCommand={MD_TABLE_TOOL.cliTemplate()}
      inputPanel={
        <OptionGroup
          title="CSV or Markdown Table Input"
          description="Paste CSV rows to convert, or an existing pipe-delimited Markdown table to realign."
        >
          <TextWorkbench
            singlePane
            inputLabel="CSV / Markdown Input"
            inputValue={input}
            onInputChange={setInput}
            rows={8}
          />
        </OptionGroup>
      }
      outputPanel={
        <>
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          {output && (
            <>
              <TextWorkbench
                singlePane
                readOnlyInput
                inputLabel="Aligned Markdown Table"
                inputValue={output}
                downloadFilename="table.md"
                rows={10}
              />
              <ActionBar copyValue={output} />
            </>
          )}
        </>
      }
    />
  );
}

export default TextLinesTool;
