import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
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
  const { t } = useTranslation('tools-docs');
  const [from, setFrom] = useState<'markdown' | 'html' | 'txt' | 'docx'>('markdown');
  const [to, setTo] = useState<'html' | 'markdown' | 'txt' | 'docx' | 'pdf'>('html');
  const [textInput, setTextInput] = useState(
    '# ogun Document Converter\n\nConvert **Markdown**, **HTML**, **TXT**, **DOCX**, and **PDF** 100% locally.\n\n- Zero server uploads\n- Full offline privacy',
  );
  const [file, setFile] = useState<LoadedFile | null>(null);
  const [result, setResult] = useState<BinaryResult | null>(null);
  const [textOutput, setTextOutput] = useState('');
  const [error, setError] = useState<unknown>(null);
  const runIdRef = useRef(0);

  useToolHandoff('doc-converter', {
    onText: (incoming, hint) => {
      if (hint === 'markdown' || hint === 'html' || hint === 'txt') {
        setFrom(hint);
        if (hint === 'html') setTo('markdown');
      }
      setTextInput(incoming);
    },
    onFiles: (files) => {
      const f = files[0];
      if (!f) return;
      const ext = f.name.split('.').pop()?.toLowerCase();
      if (ext === 'docx') {
        setFrom('docx');
        setTo('pdf');
        setFile(f);
      } else {
        if (ext === 'html' || ext === 'htm') {
          setFrom('html');
          setTo('markdown');
        } else if (ext === 'txt') {
          setFrom('txt');
          setTo('pdf');
        } else {
          setFrom('markdown');
          setTo('html');
        }
        setTextInput(new TextDecoder('utf-8', { fatal: false }).decode(f.bytes));
      }
    },
  });

  useEffect(() => {
    const id = ++runIdRef.current;
    const timer = setTimeout(async () => {
      const bytes = from === 'docx' ? file?.bytes : new TextEncoder().encode(textInput);
      if (!bytes || bytes.byteLength === 0) {
        setResult(null);
        setTextOutput('');
        setError(null);
        return;
      }
      try {
        setError(null);
        const out = await engines.doc.convertDocument(bytes, from, to);
        if (runIdRef.current !== id) return;
        setResult(out);
        if (to === 'docx' || to === 'pdf') {
          setTextOutput(
            t('docConverter.generatedBinary', {
              format: to.toUpperCase(),
              bytes: out.bytes.byteLength,
            }),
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

  const outStem =
    from === 'docx' && file?.name
      ? file.name.replace(/^.*[\\/]/, '').replace(/\.[^./\\]+$/, '') || 'document'
      : 'document';
  const outFilename = `${outStem}.${result?.suggestedExt ?? (to === 'markdown' ? 'md' : to)}`;

  return (
    <ToolShell
      tool={TOOL}
      cliCommand={TOOL.cliTemplate({ from, to })}
      inputPanel={
        <OptionGroup
          title={t('docConverter.title')}
          description={t('docConverter.description')}
        >
          <SegmentedControl label={t('docConverter.from')} options={FROM_OPTS} value={from} onChange={setFrom} />
          <SegmentedControl label={t('docConverter.to')} options={TO_OPTS} value={to} onChange={setTo} />
          {from === 'docx' ? (
            <FileDropzone
              accept=".docx"
              label={t('docConverter.dropDocx')}
              file={file}
              onFile={setFile}
              onClear={() => setFile(null)}
            />
          ) : (
            <TextWorkbench
              singlePane
              inputLabel={t('docConverter.inputLabel', { format: from.toUpperCase() })}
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
              items={[{ label: t('docConverter.formatStat'), value: to.toUpperCase(), tone: 'success' }]}
            />
          )}
          {(result || textOutput) && (
            <>
              <TextWorkbench
                singlePane
                readOnlyInput
                inputLabel={t('docConverter.outputLabel', { format: to.toUpperCase() })}
                inputValue={textOutput}
                downloadFilename={outFilename}
                rows={11}
              />
              <ActionBar
                copyValue={to !== 'docx' && to !== 'pdf' && textOutput ? textOutput : null}
                binary={
                  result
                    ? {
                        bytes: result.bytes,
                        filename: outFilename,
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
