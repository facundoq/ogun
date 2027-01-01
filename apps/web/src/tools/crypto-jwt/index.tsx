import { ShieldCheck, ShieldX } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ErrorBanner,
  OptionGroup,
  ResultStatBar,
  TextWorkbench,
  ToolShell,
} from '../../components/ui';
import { engines, type JwtDecodeResult, type JwtVerifyResult } from '../../engines';
import { useToolHandoff } from '../../platform';
import { getToolById } from '../../registry/tools';

const TOOL = getToolById('crypto-jwt');

const SAMPLE_JWT =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJvZ3VuLXVzZXIiLCJuYW1lIjoiQWRhIExvdmVsYWNlIiwiaWF0IjoxNzAwMDAwMDAwLCJleHAiOjIwMDAwMDAwMDB9.invalid_demo_sig';

export default function CryptoJwtTool() {
  const { t } = useTranslation('tools-crypto');
  const formatCountdown = (secs: number): string => {
    const abs = Math.abs(secs);
    const days = Math.floor(abs / 86400);
    const hours = Math.floor((abs % 86400) / 3600);
    const mins = Math.floor((abs % 3600) / 60);
    const label =
      days > 0
        ? t('cryptoJwt.durationDaysHours', { days, hours })
        : hours > 0
          ? t('cryptoJwt.durationHoursMinutes', { hours, mins })
          : t('cryptoJwt.durationMinutes', { mins });
    return secs < 0
      ? t('cryptoJwt.expiredAgo', { duration: label })
      : t('cryptoJwt.validFor', { duration: label });
  };

  const [token, setToken] = useState(SAMPLE_JWT);
  const [secret, setSecret] = useState('');
  const [decoded, setDecoded] = useState<JwtDecodeResult | null>(null);
  const [verified, setVerified] = useState<JwtVerifyResult | null>(null);
  const [error, setError] = useState<unknown>(null);

  useToolHandoff('crypto-jwt', {
    onText: (incoming) => setToken(incoming.trim()),
  });

  useEffect(() => {
    const timer = setTimeout(async () => {
      if (!token.trim()) {
        setDecoded(null);
        setVerified(null);
        setError(null);
        return;
      }
      try {
        setError(null);
        const res = await engines.crypto.decodeJwt(token);
        setDecoded(res);
        if (secret.length > 0) {
          try {
            const v = await engines.crypto.verifyJwtHmac(token, new TextEncoder().encode(secret));
            setVerified(v);
          } catch (vErr) {
            setVerified({
              valid: false,
              algorithm: res.algorithm ?? t('cryptoJwt.unknownAlgorithm'),
              message: vErr instanceof Error ? vErr.message : t('cryptoJwt.verificationFailed'),
            });
          }
        } else {
          setVerified(null);
        }
      } catch (err) {
        setDecoded(null);
        setVerified(null);
        setError(err);
      }
    }, 100);
    return () => clearTimeout(timer);
  }, [token, secret, t]);

  const inputPanel = (
    <>
      <OptionGroup title={t('cryptoJwt.jwtTitle')}>
        <TextWorkbench
          singlePane
          inputLabel={t('cryptoJwt.encodedJwt')}
          inputValue={token}
          onInputChange={setToken}
          placeholder={t('cryptoJwt.jwtPlaceholder')}
          rows={6}
        />
      </OptionGroup>

      <OptionGroup title={t('cryptoJwt.verifyTitle')}>
        <input
          type="text"
          aria-label={t('cryptoJwt.secretLabel')}
          value={secret}
          onChange={(e) => setSecret(e.target.value)}
          placeholder={t('cryptoJwt.secretPlaceholder')}
          spellCheck={false}
          className="min-h-11 w-full rounded-xl border border-border-default bg-surface-subtle px-3.5 font-mono text-xs text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
        />
        {verified && (
          <div role="status" aria-live="polite" className="flex items-center gap-2 text-xs font-medium">
            {verified.valid ? (
              <>
                <ShieldCheck className="h-4 w-4 text-status-success" />
                <span className="text-status-success">
                  {verified.algorithm}: {verified.message}
                </span>
              </>
            ) : (
              <>
                <ShieldX className="h-4 w-4 text-status-danger" />
                <span className="text-status-danger">{verified.message}</span>
              </>
            )}
          </div>
        )}
      </OptionGroup>
    </>
  );

  const outputPanel = (
    <>
      <ErrorBanner error={error} onDismiss={() => setError(null)} />
      {decoded && (
        <>
          <ResultStatBar
            items={[
              { label: t('cryptoJwt.statAlg'), value: decoded.algorithm ?? 'none' },
              ...(decoded.expiresInSeconds !== null
                ? [
                    {
                      label: t('cryptoJwt.statStatus'),
                      value: formatCountdown(decoded.expiresInSeconds),
                      tone: (decoded.isExpired ? 'danger' : 'success') as 'danger' | 'success',
                    },
                  ]
                : []),
            ]}
          />
          <TextWorkbench
            singlePane
            readOnlyInput
            inputLabel={t('cryptoJwt.headerJson')}
            inputValue={JSON.stringify(decoded.header, null, 2)}
            rows={4}
          />
          <TextWorkbench
            singlePane
            readOnlyInput
            inputLabel={t('cryptoJwt.payloadClaimsJson')}
            inputValue={JSON.stringify(decoded.payload, null, 2)}
            rows={8}
          />
        </>
      )}
    </>
  );

  return (
    <ToolShell
      tool={TOOL}
      cliCommand={TOOL.cliTemplate()}
      inputPanel={inputPanel}
      outputPanel={outputPanel}
    />
  );
}
