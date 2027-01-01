import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ErrorBanner,
  OptionGroup,
  ResultStatBar,
  ToolShell,
} from '../../components/ui';
import { engines, type SubnetInfo } from '../../engines';
import { useToolHandoff } from '../../platform';
import { getToolById } from '../../registry/tools';

const SUBNET_TOOL = getToolById('calc-subnet');

export function CalcSubnetTool() {
  const { t } = useTranslation('tools-dev');
  const [cidr, setCidr] = useState('192.168.1.42/24');
  const [subnet, setSubnet] = useState<SubnetInfo | null>(null);
  const [error, setError] = useState<unknown>(null);

  useToolHandoff('calc-subnet', {
    onText: (incoming) => setCidr(incoming.trim()),
  });

  useEffect(() => {
    const timer = setTimeout(async () => {
      try {
        setError(null);
        setSubnet(await engines.util.calculateSubnet(cidr));
      } catch (err) {
        setSubnet(null);
        setError(err);
      }
    }, 100);
    return () => clearTimeout(timer);
  }, [cidr]);

  return (
    <ToolShell
      tool={SUBNET_TOOL}
      cliCommand={SUBNET_TOOL.cliTemplate({ cidr })}
      inputPanel={
        <OptionGroup title={t('calcNetwork.inputTitle')}>
          <input
            type="text"
            aria-label={t('calcNetwork.inputAria')}
            value={cidr}
            onChange={(e) => setCidr(e.target.value)}
            placeholder={t('calcNetwork.inputPlaceholder')}
            className="min-h-12 rounded-xl border border-border-default bg-surface-subtle px-4 font-mono text-sm text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
          />
        </OptionGroup>
      }
      outputPanel={
        <>
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          {subnet && (
            <>
              <ResultStatBar
                items={[
                  { label: t('calcNetwork.version'), value: subnet.version },
                  { label: t('calcNetwork.prefix'), value: `/${subnet.prefixLen}` },
                  { label: t('calcNetwork.totalIps'), value: subnet.totalAddresses },
                ]}
              />
              <OptionGroup title={t('calcNetwork.breakdownTitle')}>
                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 font-mono text-xs tabular-nums">
                  {[
                    [t('calcNetwork.network'), subnet.network],
                    [t('calcNetwork.broadcast'), subnet.broadcast],
                    [t('calcNetwork.netmask'), subnet.netmask],
                    [t('calcNetwork.wildcard'), subnet.hostmask],
                    [t('calcNetwork.firstHost'), subnet.firstHost],
                    [t('calcNetwork.lastHost'), subnet.lastHost],
                  ].map(([k, v]) => (
                    <div
                      key={k}
                      className="rounded-xl border border-border-default bg-surface-subtle p-2.5"
                    >
                      <dt className="text-text-muted">{k}</dt>
                      <dd className="mt-0.5 font-semibold text-text-primary break-all">{v}</dd>
                    </div>
                  ))}
                </dl>
              </OptionGroup>
            </>
          )}
        </>
      }
    />
  );
}

export default CalcSubnetTool;
