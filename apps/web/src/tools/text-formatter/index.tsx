import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ErrorBanner,
  extractErrorLocation,
  OptionGroup,
  ResultStatBar,
  SegmentedControl,
  SliderField,
  TextWorkbench,
  ToggleField,
  ToolShell,
} from '../../components/ui';
import { engines } from '../../engines';
import { useToolHandoff } from '../../platform';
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

const LANG_KEYS: readonly Lang[] = [
  'json',
  'yaml',
  'xml',
  'sql',
  'javascript',
  'typescript',
  'html',
  'css',
  'csv',
];

const SAMPLES: Record<Lang, string> = {
  json: '{"ogun":{"offline":true,"engines":["rust-wasm","cli"],"tools":67}}',
  yaml: 'ogun:\n  offline: true\n  engines:\n    - rust-wasm\n    - cli\n  tools: 70\n',
  xml: '<ogun offline="true"><engine>rust-wasm</engine><engine>cli</engine></ogun>',
  sql: 'select id, name, email from users where active = 1 order by created_at desc limit 10',
  javascript: 'export function greet(name){const msg="Hello, "+name;return msg.trim()}',
  typescript:
    'export function greet(name:string):string{const msg:string="Hello, "+name;return msg.trim()}',
  html: '<section class="card"><h1>ogun</h1><p>Offline utilities</p></section>',
  css: '.card{display:flex;gap:12px;padding:16px;border-radius:12px}',
  csv: 'name,role,offline\nOgun,Suite,true\nCLI,Native,true',
};

const SAMPLE_VALUES = new Set(Object.values(SAMPLES));
const MINIFIABLE_LANGS: readonly Lang[] = ['json', 'xml', 'sql'];
const JS_FORMATTER_LANGS: readonly Lang[] = ['javascript', 'typescript', 'html', 'css', 'yaml'];

const SAMPLE_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><!-- editor comment --><g><rect x="4" y="4" width="56" height="56" rx="8" fill="#ea580c"/></g></svg>';

export function TextFormatterTool() {
  const { t } = useTranslation('tools-text');
  const [lang, setLang] = useState<Lang>('json');
  const [input, setInput] = useState(SAMPLES.json ?? '');
  const [output, setOutput] = useState('');
  const [minify, setMinify] = useState(false);
  const [indent, setIndent] = useState(2);
  const [stats, setStats] = useState<{ before: number; after: number; ms: number } | null>(null);
  const [error, setError] = useState<unknown>(null);
  const runIdRef = useRef(0);

  useToolHandoff('text-formatter', {
    onText: (incoming, hint) => {
      if (
        hint &&
        ['json', 'yaml', 'xml', 'sql', 'csv', 'javascript', 'typescript', 'html', 'css'].includes(hint)
      ) {
        setLang(hint as Lang);
      }
      setInput(incoming);
    },
    onFiles: (files) => {
      const f = files[0];
      if (!f) return;
      const ext = f.name.split('.').pop()?.toLowerCase();
      const map: Record<string, Lang> = {
        json: 'json',
        yaml: 'yaml',
        yml: 'yaml',
        xml: 'xml',
        sql: 'sql',
        csv: 'csv',
        js: 'javascript',
        ts: 'typescript',
        html: 'html',
        css: 'css',
      };
      if (ext && map[ext]) setLang(map[ext]);
      setInput(new TextDecoder('utf-8', { fatal: false }).decode(f.bytes));
    },
  });

  useEffect(() => {
    const id = ++runIdRef.current;
    const timer = setTimeout(async () => {
      if (!input.trim()) {
        setOutput('');
        setStats(null);
        setError(null);
        return;
      }
      const start = performance.now();
      try {
        setError(null);
        const before = new TextEncoder().encode(input).byteLength;
        const canMinify = MINIFIABLE_LANGS.includes(lang);
        const effectiveMinify = canMinify && minify;
        let res: string;
        if (JS_FORMATTER_LANGS.includes(lang)) {
          res = await engines.text.formatCodeJs(input, lang, indent);
        } else {
          res = await engines.text.formatRust(input, lang, effectiveMinify, indent);
        }
        if (runIdRef.current !== id) return;
        setOutput(res);
        setStats({
          before,
          after: new TextEncoder().encode(res).byteLength,
          ms: performance.now() - start,
        });
      } catch (err) {
        if (runIdRef.current !== id) return;
        setOutput('');
        setStats(null);
        setError(err);
      }
    }, 120);
    return () => clearTimeout(timer);
  }, [lang, input, minify, indent]);

  const errorLocation = useMemo(
    () => (error ? (extractErrorLocation(error) ?? { line: 1 }) : null),
    [error],
  );
  const langOptions = useMemo(
    () => LANG_KEYS.map((value) => ({ value, label: t(`textFormatter.languages.${value}`) })),
    [t],
  );
  const showOutput = !error && output.length > 0;

  return (
    <ToolShell
      tool={FORMATTER_TOOL}
      layout="stacked"
      cliCommand={FORMATTER_TOOL.cliTemplate({ lang, minify })}
      inputPanel={
        <OptionGroup title={t('textFormatter.formatterSettings')}>
          <SegmentedControl
            label={t('textFormatter.language')}
            options={langOptions}
            value={lang}
            onChange={(next) => {
              setLang(next);
              if (!MINIFIABLE_LANGS.includes(next)) {
                setMinify(false);
              }
              if (!input.trim() || SAMPLE_VALUES.has(input)) {
                setInput(SAMPLES[next]);
              }
            }}
          />
          <SliderField
            label={t('textFormatter.indentSpaces')}
            value={indent}
            min={2}
            max={8}
            step={2}
            defaultValue={2}
            onChange={setIndent}
          />
          {MINIFIABLE_LANGS.includes(lang) && (
            <ToggleField label={t('textFormatter.minifyOutput')} checked={minify} onChange={setMinify} />
          )}
        </OptionGroup>
      }
      outputPanel={
        <>
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          {!error && stats && (
            <ResultStatBar beforeBytes={stats.before} afterBytes={stats.after} durationMs={stats.ms} />
          )}
          <TextWorkbench
            inputLabel={t('textFormatter.sourceLabel', { lang: lang.toUpperCase() })}
            outputLabel={minify ? t('textFormatter.minifiedOutput') : t('textFormatter.formattedOutput')}
            inputValue={input}
            onInputChange={setInput}
            outputValue={showOutput ? output : undefined}
            singlePane={!showOutput}
            errorLocation={errorLocation}
            downloadFilename={`formatted.${lang === 'javascript' ? 'js' : lang === 'typescript' ? 'ts' : lang}`}
            rows={12}
          />
        </>
      }
    />
  );
}

export function DesignSvgoTool() {
  const { t } = useTranslation('tools-text');
  const [input, setInput] = useState(SAMPLE_SVG);
  const [multipass, setMultipass] = useState(true);
  const [output, setOutput] = useState('');
  const [stats, setStats] = useState<{ before: number; after: number; ms: number } | null>(null);
  const [error, setError] = useState<unknown>(null);

  useToolHandoff('design-svgo', {
    onText: (incoming) => setInput(incoming),
    onFiles: (files) => {
      if (files[0]) {
        setInput(new TextDecoder('utf-8', { fatal: false }).decode(files[0].bytes));
      }
    },
  });

  useEffect(() => {
    const timer = setTimeout(async () => {
      if (!input.trim()) {
        setOutput('');
        setStats(null);
        setError(null);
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
        setOutput('');
        setStats(null);
        setError(err);
      }
    }, 100);
    return () => clearTimeout(timer);
  }, [input, multipass]);

  const errorLocation = useMemo(
    () => (error ? (extractErrorLocation(error) ?? { line: 1 }) : null),
    [error],
  );
  const showOutput = !error && output.length > 0;

  return (
    <ToolShell
      tool={SVGO_TOOL}
      layout="stacked"
      cliCommand={SVGO_TOOL.cliTemplate()}
      inputPanel={
        <OptionGroup
          title={t('textFormatter.optimizerOptions')}
          info={t('textFormatter.optimizerInfo')}
        >
          <ToggleField
            label={t('textFormatter.multipassOptimization')}
            description={t('textFormatter.multipassDescription')}
            checked={multipass}
            onChange={setMultipass}
          />
        </OptionGroup>
      }
      outputPanel={
        <>
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          {!error && stats && (
            <ResultStatBar
              beforeBytes={stats.before}
              afterBytes={stats.after}
              durationMs={stats.ms}
            />
          )}
          <TextWorkbench
            inputLabel={t('textFormatter.sourceSvg')}
            outputLabel={t('textFormatter.optimizedSvg')}
            inputValue={input}
            onInputChange={setInput}
            outputValue={showOutput ? output : undefined}
            singlePane={!showOutput}
            errorLocation={errorLocation}
            downloadFilename="optimized.svg"
            rows={12}
          />
        </>
      }
    />
  );
}

export default TextFormatterTool;
