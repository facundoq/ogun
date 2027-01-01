import { RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActionBar,
  ErrorBanner,
  OptionGroup,
  ResultStatBar,
  TextWorkbench,
  ToolShell,
} from '../../components/ui';
import { engines, type SshKeypairResult } from '../../engines';
import { getToolById } from '../../registry/tools';

const TOOL = getToolById('crypto-keygen');

export default function CryptoKeygenTool() {
  const { t } = useTranslation('tools-crypto');
  const [comment, setComment] = useState('user@ogun.local');
  const [passphrase, setPassphrase] = useState('');
  const [keypair, setKeypair] = useState<SshKeypairResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const runIdRef = useRef(0);

  const generate = useCallback(async () => {
    const id = ++runIdRef.current;
    setBusy(true);
    setError(null);
    try {
      const res = await engines.crypto.generateSshKeypair({
        comment,
        passphrase: passphrase || undefined,
      });
      if (runIdRef.current !== id) return;
      setKeypair(res);
    } catch (err) {
      if (runIdRef.current !== id) return;
      setError(err);
    } finally {
      if (runIdRef.current === id) setBusy(false);
    }
  }, [comment, passphrase]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void generate();
    }, 180);
    return () => clearTimeout(timer);
  }, [generate]);

  const actions = (
    <ActionBar
      verticalOnDesktop
      primaryLabel={t('cryptoKeygen.regenerate')}
      primaryIcon={<RefreshCw className="h-4 w-4" />}
      onPrimary={() => void generate()}
      primaryBusy={busy}
      copyValue={keypair?.publicKeyOpenssh ?? null}
      binary={
        keypair
          ? {
              bytes: new TextEncoder().encode(keypair.privateKeyOpenssh),
              filename: 'id_ed25519',
              mimeType: 'text/plain;charset=utf-8',
            }
          : null
      }
    />
  );

  return (
    <ToolShell
      tool={TOOL}
      cliCommand={TOOL.cliTemplate({ comment })}
      actionBar={actions}
      inputPanel={
        <OptionGroup
          title={t('cryptoKeygen.optionsTitle')}
          description={t('cryptoKeygen.optionsDescription')}
        >
          <div className="flex flex-col gap-1.5">
            <label htmlFor="crypto-keygen-comment" className="text-sm font-medium text-text-primary">
              {t('cryptoKeygen.commentLabel')}
            </label>
            <input
              id="crypto-keygen-comment"
              type="text"
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder={t('cryptoKeygen.commentPlaceholder')}
              className="min-h-11 rounded-xl border border-border-default bg-surface-subtle px-3.5 font-mono text-sm text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="crypto-keygen-passphrase" className="text-sm font-medium text-text-primary">
              {t('cryptoKeygen.passphraseLabel')}
            </label>
            <input
              id="crypto-keygen-passphrase"
              type="password"
              value={passphrase}
              onChange={(e) => setPassphrase(e.target.value)}
              placeholder={t('cryptoKeygen.passphrasePlaceholder')}
              className="min-h-11 rounded-xl border border-border-default bg-surface-subtle px-3.5 font-mono text-sm text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
            />
          </div>
        </OptionGroup>
      }
      outputPanel={
        <>
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          {keypair && (
            <>
              <ResultStatBar
                items={[
                  { label: t('cryptoKeygen.statType'), value: keypair.algorithm },
                  { label: t('cryptoKeygen.statFingerprint'), value: keypair.fingerprintSha256 },
                ]}
              />
              <TextWorkbench
                singlePane
                readOnlyInput
                inputLabel={t('cryptoKeygen.publicKeyLabel')}
                inputValue={keypair.publicKeyOpenssh}
                downloadFilename="id_ed25519.pub"
                rows={3}
              />
              <TextWorkbench
                singlePane
                readOnlyInput
                inputLabel={t('cryptoKeygen.privateKeyLabel')}
                inputValue={keypair.privateKeyOpenssh}
                downloadFilename="id_ed25519"
                rows={8}
              />
            </>
          )}
        </>
      }
    />
  );
}
