import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActionBar,
  ErrorBanner,
  FileDropzone,
  OptionGroup,
  SegmentedControl,
  TextWorkbench,
  ToolShell,
  type LoadedFile,
} from '../../components/ui';
import { engines, type EncodingFormat } from '../../engines';
import { useToolHandoff } from '../../platform';
import { getToolById } from '../../registry/tools';

const TOOL = getToolById('crypto-encode');

const FORMAT_OPTIONS = [
  { value: 'base64', label: 'Base64' },
  { value: 'base64url', label: 'Base64URL' },
  { value: 'base58', label: 'Base58' },
  { value: 'hex', label: 'Hex' },
  { value: 'url', label: 'URL' },
] as const;

export default function CryptoEncodeTool() {
  const { t } = useTranslation('tools-crypto');
  const dirOptions = [
    { value: 'encode', label: t('cryptoEncode.direction.encode') },
    { value: 'decode', label: t('cryptoEncode.direction.decode') },
  ] as const;

  const [format, setFormat] = useState<EncodingFormat>('base64');
  const [direction, setDirection] = useState<'encode' | 'decode'>('encode');
  const [sourceMode, setSourceMode] = useState<'text' | 'file'>('text');
  const [input, setInput] = useState('ogun runs 100% locally in Rust WASM!');
  const [file, setFile] = useState<LoadedFile | null>(null);
  const [output, setOutput] = useState('');
  const [decodedBytes, setDecodedBytes] = useState<Uint8Array | null>(null);
  const [error, setError] = useState<unknown>(null);

  useToolHandoff('crypto-encode', {
    onText: (incoming, hint) => {
      setSourceMode('text');
      if (hint === 'base64' || hint === 'base64url' || hint === 'base58' || hint === 'hex' || hint === 'url') {
        setFormat(hint);
        if (hint === 'base64' || hint === 'hex') setDirection('decode');
      }
      setInput(incoming);
    },
    onFiles: (files) => {
      if (files[0]) {
        setDirection('encode');
        setSourceMode('file');
        setFile(files[0]);
      }
    },
  });

  useEffect(() => {
    const timer = setTimeout(async () => {
      try {
        setError(null);
        if (direction === 'encode') {
          setDecodedBytes(null);
          if (sourceMode === 'file') {
            if (!file) {
              setOutput('');
              return;
            }
            const res =
              format === 'base64'
                ? await engines.crypto.encodeDataUri(file.bytes, file.type)
                : await engines.crypto.encodeBytes(file.bytes, format);
            setOutput(res);
          } else {
            const bytes = new TextEncoder().encode(input);
            setOutput(await engines.crypto.encodeBytes(bytes, format));
          }
        } else {
          if (!input.trim()) {
            setOutput('');
            setDecodedBytes(null);
            return;
          }
          const raw = await engines.crypto.decodeBytes(input, format);
          setDecodedBytes(raw);
          setOutput(new TextDecoder('utf-8', { fatal: false }).decode(raw));
        }
      } catch (err) {
        setError(err);
      }
    }, 80);
    return () => clearTimeout(timer);
  }, [format, direction, sourceMode, input, file]);

  const inputPanel = (
    <OptionGroup title={t('cryptoEncode.settingsTitle')}>
      <SegmentedControl label={t('cryptoEncode.directionLabel')} options={dirOptions} value={direction} onChange={setDirection} />
      <SegmentedControl label={t('cryptoEncode.formatLabel')} options={FORMAT_OPTIONS} value={format} onChange={setFormat} />
      {direction === 'encode' && (
        <SegmentedControl
          label={t('cryptoEncode.sourceLabel')}
          options={[
            { value: 'text', label: t('cryptoEncode.source.text') },
            { value: 'file', label: t('cryptoEncode.source.file') },
          ]}
          value={sourceMode}
          onChange={setSourceMode}
        />
      )}
      {direction === 'encode' && sourceMode === 'file' ? (
        <FileDropzone
          label={t('cryptoEncode.dropFile')}
          file={file}
          onFile={setFile}
          onClear={() => setFile(null)}
        />
      ) : (
        <TextWorkbench
          singlePane
          inputLabel={direction === 'encode' ? t('cryptoEncode.plaintext') : t('cryptoEncode.encodedLabel', { format })}
          inputValue={input}
          onInputChange={setInput}
          rows={7}
        />
      )}
    </OptionGroup>
  );

  const outputPanel = (
    <>
      <ErrorBanner error={error} onDismiss={() => setError(null)} />
      {(output || decodedBytes) && (
        <>
          <TextWorkbench
            singlePane
            readOnlyInput
            inputLabel={direction === 'encode' ? t('cryptoEncode.encodedLabel', { format }) : t('cryptoEncode.decodedOutput')}
            inputValue={output}
            downloadFilename={`${direction}-${format}.txt`}
            rows={9}
          />
          <ActionBar
            copyValue={output}
            binary={
              decodedBytes
                ? {
                    bytes: decodedBytes,
                    filename: `decoded-${format}.bin`,
                    mimeType: 'application/octet-stream',
                  }
                : null
            }
          />
        </>
      )}
    </>
  );

  return (
    <ToolShell
      tool={TOOL}
      cliCommand={TOOL.cliTemplate({ direction, format })}
      inputPanel={inputPanel}
      outputPanel={outputPanel}
    />
  );
}
