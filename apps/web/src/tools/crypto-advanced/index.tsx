import { KeyRound, QrCode, ShieldCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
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
import {
  engines,
  type CertInfo,
  type TotpAlgorithm,
  type TotpCodeResult,
} from '../../engines';
import { setPendingHandoff, useToolHandoff } from '../../platform';
import { getToolById } from '../../registry/tools';

const TOTP_TOOL = getToolById('crypto-totp');
const CERT_TOOL = getToolById('crypto-cert');

const ALGOS = [
  { value: 'sha1', label: 'SHA-1' },
  { value: 'sha256', label: 'SHA-256' },
  { value: 'sha512', label: 'SHA-512' },
] as const;

export function CryptoTotpTool() {
  const { t } = useTranslation('tools-crypto');
  const navigate = useNavigate();
  const digitOptions = [
    { value: '6', label: t('cryptoAdvanced.totp.digitsOption', { count: 6 }) },
    { value: '7', label: t('cryptoAdvanced.totp.digitsOption', { count: 7 }) },
    { value: '8', label: t('cryptoAdvanced.totp.digitsOption', { count: 8 }) },
  ] as const;
  const [secretInput, setSecretInput] = useState('JBSWY3DPEHPK3PXP');
  const [algorithm, setAlgorithm] = useState<TotpAlgorithm>('sha1');
  const [digits, setDigits] = useState<'6' | '7' | '8'>('6');
  const [period, setPeriod] = useState(30);
  const [issuer, setIssuer] = useState('Ogun');
  const [account, setAccount] = useState('user@local');
  const [result, setResult] = useState<TotpCodeResult | null>(null);
  const [error, setError] = useState<unknown>(null);

  const applyOtpauthIfUri = async (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed.toLowerCase().startsWith('otpauth://')) return;
    try {
      const parsed = await engines.crypto.parseOtpauthUri(trimmed);
      setSecretInput(parsed.secret);
      setAlgorithm(parsed.algorithm);
      if (parsed.digits === 6 || parsed.digits === 7 || parsed.digits === 8) {
        setDigits(String(parsed.digits) as '6' | '7' | '8');
      }
      setPeriod(parsed.period);
      if (parsed.issuer) setIssuer(parsed.issuer);
      if (parsed.account) setAccount(parsed.account);
      setError(null);
    } catch (err) {
      setError(err);
    }
  };

  useToolHandoff('crypto-totp', {
    onText: (incoming) => {
      if (incoming.trim().toLowerCase().startsWith('otpauth://')) {
        void applyOtpauthIfUri(incoming);
      } else {
        setSecretInput(incoming.trim());
      }
    },
  });

  useEffect(() => {
    let active = true;
    const tick = async () => {
      const raw = secretInput.trim();
      if (!raw || raw.toLowerCase().startsWith('otpauth://')) {
        setResult(null);
        return;
      }
      try {
        const res = await engines.crypto.generateTotp(
          {
            secret: raw,
            algorithm,
            digits: Number(digits),
            period: Math.max(15, Math.min(300, period || 30)),
            issuer: issuer.trim() || undefined,
            account: account.trim() || undefined,
          },
          Math.floor(Date.now() / 1000),
        );
        if (!active) return;
        setResult(res);
        setError(null);
      } catch (err) {
        if (!active) return;
        setResult(null);
        setError(err);
      }
    };
    void tick();
    const id = window.setInterval(() => {
      void tick();
    }, 1000);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, [secretInput, algorithm, digits, period, issuer, account]);

  const progressPct = result
    ? Math.max(0, Math.min(100, (result.remainingSeconds / result.period) * 100))
    : 0;

  return (
    <ToolShell
      tool={TOTP_TOOL}
      cliCommand={TOTP_TOOL.cliTemplate({ algorithm })}
      inputPanel={
        <OptionGroup
          title={t('cryptoAdvanced.totp.optionsTitle')}
          description={t('cryptoAdvanced.totp.optionsDescription')}
        >
          <label className="flex flex-col gap-1 text-xs font-medium text-text-muted">
            {t('cryptoAdvanced.totp.secretLabel')}
            <input
              type="text"
              value={secretInput}
              onChange={(e) => {
                const v = e.target.value;
                setSecretInput(v);
                if (v.trim().toLowerCase().startsWith('otpauth://')) {
                  void applyOtpauthIfUri(v);
                }
              }}
              placeholder={t('cryptoAdvanced.totp.secretPlaceholder')}
              className="min-h-10 rounded-xl border border-border-default bg-surface-subtle px-3 font-mono text-sm text-text-primary focus:border-accent focus:outline-none"
            />
          </label>
          <SegmentedControl label={t('cryptoAdvanced.totp.algorithm')} options={ALGOS} value={algorithm} onChange={setAlgorithm} />
          <SegmentedControl label={t('cryptoAdvanced.totp.digits')} options={digitOptions} value={digits} onChange={setDigits} />
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <label className="flex flex-col gap-1 text-xs font-medium text-text-muted">
              {t('cryptoAdvanced.totp.period')}
              <input
                type="number"
                min={15}
                max={300}
                value={period}
                onChange={(e) => setPeriod(Number(e.target.value) || 30)}
                className="min-h-9 rounded-lg border border-border-default bg-surface-subtle px-2.5 font-mono text-text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-text-muted">
              {t('cryptoAdvanced.totp.issuer')}
              <input
                type="text"
                value={issuer}
                onChange={(e) => setIssuer(e.target.value)}
                className="min-h-9 rounded-lg border border-border-default bg-surface-subtle px-2.5 text-text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-text-muted">
              {t('cryptoAdvanced.totp.account')}
              <input
                type="text"
                value={account}
                onChange={(e) => setAccount(e.target.value)}
                className="min-h-9 rounded-lg border border-border-default bg-surface-subtle px-2.5 text-text-primary"
              />
            </label>
          </div>
        </OptionGroup>
      }
      outputPanel={
        <div className="flex flex-col gap-3">
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          {result && (
            <>
              <div className="rounded-2xl border border-border-default bg-surface-card p-6 text-center">
                <p className="text-xs font-semibold uppercase tracking-wider text-text-muted">
                  {t('cryptoAdvanced.totp.liveCodeLabel', { algorithm: algorithm.toUpperCase() })}
                </p>
                <p className="my-2 font-mono text-5xl font-bold tracking-[0.2em] tabular-nums text-accent">
                  {result.code}
                </p>
                <div className="mx-auto mt-3 h-2 w-full max-w-xs overflow-hidden rounded-full bg-surface-subtle">
                  <div
                    className={`h-full transition-all duration-500 ${
                      result.remainingSeconds <= 5 ? 'bg-status-danger' : 'bg-accent'
                    }`}
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
                <p className="mt-2 font-mono text-xs tabular-nums text-text-muted">
                  {t('cryptoAdvanced.totp.rotatesIn', {
                    seconds: result.remainingSeconds,
                    counter: result.counter,
                  })}
                </p>
              </div>
              <TextWorkbench
                singlePane
                readOnlyInput
                inputLabel={t('cryptoAdvanced.totp.uriLabel')}
                inputValue={result.uri}
                rows={2}
              />
              <ActionBar
                copyValue={result.code}
                primaryLabel={t('cryptoAdvanced.totp.openAsQr')}
                primaryIcon={<QrCode className="h-4 w-4" />}
                onPrimary={() => {
                  setPendingHandoff({
                    targetToolId: 'barcode-generate',
                    text: result.uri,
                    source: 'tool-chain',
                  });
                  navigate('/qr');
                }}
              />
            </>
          )}
        </div>
      }
    />
  );
}

export function CryptoCertTool() {
  const { t } = useTranslation('tools-crypto');
  const [pemText, setPemText] = useState('');
  const [file, setFile] = useState<LoadedFile | null>(null);
  const [certs, setCerts] = useState<CertInfo[]>([]);
  const [error, setError] = useState<unknown>(null);

  const runInspect = async (bytes: Uint8Array) => {
    if (bytes.byteLength === 0) {
      setCerts([]);
      return;
    }
    try {
      setError(null);
      const parsed = await engines.crypto.inspectCertificates(
        bytes,
        Math.floor(Date.now() / 1000),
      );
      setCerts(parsed);
    } catch (err) {
      setCerts([]);
      setError(err);
    }
  };

  useToolHandoff('crypto-cert', {
    onText: (incoming) => {
      setFile(null);
      setPemText(incoming);
      void runInspect(new TextEncoder().encode(incoming));
    },
    onFiles: (files) => {
      const f = files[0];
      if (!f) return;
      setFile(f);
      setPemText('');
      void runInspect(f.bytes);
    },
  });

  useEffect(() => {
    if (file) return;
    const t = window.setTimeout(() => {
      if (pemText.trim()) {
        void runInspect(new TextEncoder().encode(pemText));
      } else {
        setCerts([]);
        setError(null);
      }
    }, 180);
    return () => window.clearTimeout(t);
  }, [pemText, file]);

  const jsonReport = certs.length > 0 ? JSON.stringify(certs, null, 2) : '';

  return (
    <ToolShell
      tool={CERT_TOOL}
      cliCommand={CERT_TOOL.cliTemplate()}
      inputPanel={
        <OptionGroup
          title={t('cryptoAdvanced.cert.optionsTitle')}
          description={t('cryptoAdvanced.cert.optionsDescription')}
        >
          <FileDropzone
            accept=".pem,.crt,.cer,.der,application/x-x509-ca-cert"
            label={t('cryptoAdvanced.cert.dropFile')}
            file={file}
            onFile={(f) => {
              setFile(f);
              setPemText('');
              void runInspect(f.bytes);
            }}
            onClear={() => {
              setFile(null);
              setCerts([]);
            }}
          />
          <TextWorkbench
            singlePane
            inputLabel={t('cryptoAdvanced.cert.pastePem')}
            inputValue={pemText}
            onInputChange={(v) => {
              setFile(null);
              setPemText(v);
            }}
            placeholder={t('cryptoAdvanced.cert.pemPlaceholder')}
            rows={7}
          />
        </OptionGroup>
      }
      outputPanel={
        <div className="flex flex-col gap-3">
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          {certs.length > 0 && (
            <>
              <ResultStatBar
                items={[
                  { label: t('cryptoAdvanced.cert.statCertificates'), value: String(certs.length), tone: 'success' },
                  { label: t('cryptoAdvanced.cert.statEncoding'), value: certs[0].encoding },
                ]}
              />
              {certs.map((c) => (
                <div
                  key={`${c.index}-${c.serialHex}`}
                  className="flex flex-col gap-2 rounded-2xl border border-border-default bg-surface-card p-4 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-text-primary">
                      <ShieldCheck className="h-4 w-4 text-accent" />
                      {t('cryptoAdvanced.cert.certHeading', { index: c.index + 1, version: c.version })}
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          c.isExpired
                            ? 'bg-status-danger/15 text-status-danger'
                            : 'bg-status-success/15 text-status-success'
                        }`}
                      >
                        {c.isExpired ? t('cryptoAdvanced.cert.expired') : t('cryptoAdvanced.cert.withinValidity')}
                      </span>
                      {c.isCa && (
                        <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-semibold text-accent">
                          CA
                        </span>
                      )}
                      {c.isSelfSigned && (
                        <span className="rounded-full bg-surface-subtle px-2 py-0.5 text-[11px] font-medium text-text-muted">
                          {t('cryptoAdvanced.cert.selfIssued')}
                        </span>
                      )}
                    </div>
                  </div>
                  <dl className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    <div><dt className="text-text-muted">{t('cryptoAdvanced.cert.subject')}</dt><dd className="break-all font-mono text-text-primary">{c.subject || '—'}</dd></div>
                    <div><dt className="text-text-muted">{t('cryptoAdvanced.cert.issuer')}</dt><dd className="break-all font-mono text-text-primary">{c.issuer || '—'}</dd></div>
                    <div><dt className="text-text-muted">{t('cryptoAdvanced.cert.validFrom')}</dt><dd className="font-mono text-text-primary">{c.notBefore}</dd></div>
                    <div><dt className="text-text-muted">{t('cryptoAdvanced.cert.validUntil')}</dt><dd className="font-mono text-text-primary">{c.notAfter}</dd></div>
                    <div><dt className="text-text-muted">{t('cryptoAdvanced.cert.serial')}</dt><dd className="break-all font-mono text-text-primary">{c.serialHex}</dd></div>
                    <div><dt className="text-text-muted">{t('cryptoAdvanced.cert.algorithms')}</dt><dd className="font-mono text-text-primary">{c.signatureAlgorithm} / {c.publicKeyAlgorithm}</dd></div>
                    {(c.sanDns.length > 0 || c.sanIps.length > 0 || c.sanEmails.length > 0) && (
                      <div className="sm:col-span-2">
                        <dt className="text-text-muted">{t('cryptoAdvanced.cert.san')}</dt>
                        <dd className="break-all font-mono text-text-primary">
                          {[...c.sanDns, ...c.sanIps, ...c.sanEmails].join(', ')}
                        </dd>
                      </div>
                    )}
                    <div className="sm:col-span-2">
                      <dt className="text-text-muted">{t('cryptoAdvanced.cert.sha256Fingerprint')}</dt>
                      <dd className="break-all font-mono text-text-primary">{c.sha256Fingerprint}</dd>
                    </div>
                    <div className="sm:col-span-2">
                      <dt className="text-text-muted">{t('cryptoAdvanced.cert.sha1Fingerprint')}</dt>
                      <dd className="break-all font-mono text-text-primary">{c.sha1Fingerprint}</dd>
                    </div>
                  </dl>
                </div>
              ))}
              <ActionBar
                copyValue={jsonReport}
                primaryLabel={t('cryptoAdvanced.cert.inspectAnother')}
                primaryIcon={<KeyRound className="h-4 w-4" />}
                onPrimary={() => {
                  setFile(null);
                  setPemText('');
                  setCerts([]);
                }}
              />
            </>
          )}
        </div>
      }
    />
  );
}
