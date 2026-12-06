import { Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  ActionBar,
  ErrorBanner,
  OptionGroup,
  ResultStatBar,
  SegmentedControl,
  SliderField,
  TextWorkbench,
  ToggleField,
  ToolShell,
} from '../../components/ui';
import { engines } from '../../engines';
import { getToolById } from '../../registry/tools';

const FORMATTER_TOOL = getToolById('text-formatter');
const SVGO_TOOL = getToolById('design-svgo');

type Lang =
  | 'json'
  | 'yaml'
  | 'xml'
  | 'sql'
  | 'csv'
  | 'javascript'
  | 'typescript'
  | 'html'
  | 'css';

const LANG_OPTIONS = [
  { value: 'json', label: 'JSON' },
  { value: 'yaml', label: 'YAML' },
  { value: 'xml', label: 'XML' },
  { value: 'sql', label: 'SQL' },
  { value: 'javascript', label: 'JS' },
  { value: 'typescript', label: 'TS' },
  { value: 'html', label: 'HTML' },
  { value: 'css', label: 'CSS' },
  { value: 'csv', label: 'CSV' },
] as const;

const SAMPLES: Partial<Record<Lang, string>> = {
  json: '{"ogun":{"offline":true,"engines":["rust-wasm","cli"],"tools":67}}',
  sql: 'select id, name, email from users where active = 1 order by created_at desc limit 10',
  javascript: 'export function greet(name){const msg="Hello, "+name;return msg.trim()}',
};

const SAMPLE_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><!-- editor comment --><g><rect x="4" y="4" width="56" height="56" rx="8" fill="#ea580c"/></g></svg>';

export function TextFormatterTool() {
  const [lang, setLang] = useState<Lang>('json');
  const [input, setInput] = useState(SAMPLES.json ?? '');
  const [output, setOutput] = useState('');
  const [minify, setMinify] = useState(false);
  const [indent, setIndent] = useState(2);
  const [stats, setStats] = useState<{ before: number; after: number; ms: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const runFormat = async () => {
    setBusy(true);
    setError(null);
    const start = performance.now();
    try {
      const before = new TextEncoder().encode(input).byteLength;
      let res: string;
      if (['javascript', 'typescript', 'html', 'css', 'sql'].includes(lang) && !minify) {
        res = await engines.text.formatCodeJs(input, lang, indent);
      } else {
        const rustLang = ['json', 'yaml', 'xml', 'sql', 'csv'].includes(lang) ? lang : 'json';
        res = await engines.text.formatRust(input, rustLang, minify, indent);
      }
      setOutput(res);
      setStats({
        before,
        after: new TextEncoder().encode(res).byteLength,
        ms: performance.now() - start,
      });
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const actions = (
    <ActionBar
      primaryLabel={minify ? 'Minify' : 'Format'}
      primaryIcon={<Sparkles className="h-4 w-4" />}
      onPrimary={() => void runFormat()}
      primaryBusy={busy}
      copyValue={output || null}
    />
  );

  return (
    <ToolShell
      tool={FORMATTER_TOOL}
      layout="stacked"
      cliCommand={FORMATTER_TOOL.cliTemplate({ lang, minify })}
      inputPanel={
        <OptionGroup title="Formatter Settings">
          <SegmentedControl
            label="Language"
            options={LANG_OPTIONS}
            value={lang}
            onChange={(next) => {
              setLang(next);
              if (SAMPLES[next]) setInput(SAMPLES[next]!);
            }}
          />
          <SliderField
            label="Indent Spaces"
            value={indent}
            min={2}
            max={8}
            step={2}
            defaultValue={2}
            onChange={setIndent}
          />
          {['json', 'xml', 'sql'].includes(lang) && (
            <ToggleField label="Minify output" checked={minify} onChange={setMinify} />
          )}
          <div className="hidden lg:block">{actions}</div>
        </OptionGroup>
      }
      outputPanel={
        <>
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          {stats && (
            <ResultStatBar beforeBytes={stats.before} afterBytes={stats.after} durationMs={stats.ms} />
          )}
          <TextWorkbench
            inputLabel={`Source (${lang.toUpperCase()})`}
            outputLabel="Formatted Output"
            inputValue={input}
            onInputChange={setInput}
            outputValue={output}
            downloadFilename={`formatted.${lang === 'javascript' ? 'js' : lang === 'typescript' ? 'ts' : lang}`}
            rows={12}
          />
        </>
      }
      mobileActionBar={actions}
    />
  );
}

export function DesignSvgoTool() {
  const [input, setInput] = useState(SAMPLE_SVG);
  const [multipass, setMultipass] = useState(true);
  const [output, setOutput] = useState('');
  const [stats, setStats] = useState<{ before: number; after: number; ms: number } | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    const timer = setTimeout(async () => {
      if (!input.trim()) {
        setOutput('');
        setStats(null);
        return;
      }
      const start = performance.now();
      try {
        setError(null);
        const before = new TextEncoder().encode(input).byteLength;
        const opt = await engines.text.optimizeSvg(input, multipass);
        setOutput(opt.data);
        setStats({
          before,
          after: new TextEncoder().encode(opt.data).byteLength,
          ms: performance.now() - start,
        });
      } catch (err) {
        setError(err);
      }
    }, 100);
    return () => clearTimeout(timer);
  }, [input, multipass]);

  const actions = <ActionBar copyValue={output || null} />;

  return (
    <ToolShell
      tool={SVGO_TOOL}
      layout="stacked"
      cliCommand={SVGO_TOOL.cliTemplate()}
      inputPanel={
        <OptionGroup title="SVGO Optimizer Options">
          <ToggleField
            label="Multipass optimization"
            description="Run SVGO passes repeatedly until size converges"
            checked={multipass}
            onChange={setMultipass}
          />
          <div className="hidden lg:block">{actions}</div>
        </OptionGroup>
      }
      outputPanel={
        <>
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          {stats && (
            <ResultStatBar
              beforeBytes={stats.before}
              afterBytes={stats.after}
              durationMs={stats.ms}
            />
          )}
          <TextWorkbench
            inputLabel="Source SVG"
            outputLabel="Optimized SVG"
            inputValue={input}
            onInputChange={setInput}
            outputValue={output}
            downloadFilename="optimized.svg"
            rows={12}
          />
        </>
      }
      mobileActionBar={actions}
    />
  );
}

export default TextFormatterTool;
