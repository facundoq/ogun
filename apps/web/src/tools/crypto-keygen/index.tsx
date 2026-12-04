import { KeyRound } from 'lucide-react';
import { useState } from 'react';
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
  const [comment, setComment] = useState('user@ogun.local');
  const [passphrase, setPassphrase] = useState('');
  const [keypair, setKeypair] = useState<SshKeypairResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const handleGenerate = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await engines.crypto.generateSshKeypair({
        comment,
        passphrase: passphrase || undefined,
      });
      setKeypair(res);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const actions = (
    <ActionBar
      primaryLabel="Generate Ed25519 Keypair"
      primaryIcon={<KeyRound className="h-4 w-4" />}
      onPrimary={() => void handleGenerate()}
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

  const inputPanel = (
    <OptionGroup title="SSH Keypair Options" description="Generated locally via Rust ed25519-dalek + ssh-key.">
      <div className="flex flex-col gap-1.5">
        <label className="text-sm font-medium text-text-primary">Key Comment</label>
        <input
          type="text"
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          placeholder="you@hostname"
          className="min-h-11 rounded-xl border border-border-default bg-surface-subtle px-3.5 font-mono text-sm text-text-primary focus:border-accent focus:outline-none"
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <label className="text-sm font-medium text-text-primary">Private Key Passphrase (Optional)</label>
        <input
          type="password"
          value={passphrase}
          onChange={(e) => setPassphrase(e.target.value)}
          placeholder="Leave blank for unencrypted key"
          className="min-h-11 rounded-xl border border-border-default bg-surface-subtle px-3.5 font-mono text-sm text-text-primary focus:border-accent focus:outline-none"
        />
      </div>
      <div className="hidden lg:block">{actions}</div>
    </OptionGroup>
  );

  const outputPanel = (
    <>
      <ErrorBanner error={error} onDismiss={() => setError(null)} />
      {keypair && (
        <>
          <ResultStatBar
            items={[
              { label: 'Type', value: keypair.algorithm },
              { label: 'Fingerprint', value: keypair.fingerprintSha256 },
            ]}
          />
          <TextWorkbench
            singlePane
            readOnlyInput
            inputLabel="Public Key (id_ed25519.pub)"
            inputValue={keypair.publicKeyOpenssh}
            downloadFilename="id_ed25519.pub"
            rows={3}
          />
          <TextWorkbench
            singlePane
            readOnlyInput
            inputLabel="Private Key (id_ed25519)"
            inputValue={keypair.privateKeyOpenssh}
            downloadFilename="id_ed25519"
            rows={8}
          />
        </>
      )}
    </>
  );

  return (
    <ToolShell
      tool={TOOL}
      cliCommand={TOOL.cliTemplate({ comment })}
      inputPanel={inputPanel}
      outputPanel={outputPanel}
      mobileActionBar={actions}
    />
  );
}
