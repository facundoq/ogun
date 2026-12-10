import { Globe } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  ErrorBanner,
  OptionGroup,
  ResultStatBar,
  ToolShell,
} from '../../components/ui';
import { engines, type SubnetInfo, type UserAgentInfo } from '../../engines';
import { useToolHandoff } from '../../platform';
import { getToolById } from '../../registry/tools';

const SUBNET_TOOL = getToolById('calc-subnet');
const IP_TOOL = getToolById('calc-ip');

export function CalcSubnetTool() {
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
        <OptionGroup title="CIDR / Subnet Input">
          <input
            type="text"
            aria-label="CIDR or IP subnet"
            value={cidr}
            onChange={(e) => setCidr(e.target.value)}
            placeholder="10.0.0.1/24 or 2001:db8::1/64"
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
                  { label: 'Version', value: subnet.version },
                  { label: 'Prefix', value: `/${subnet.prefixLen}` },
                  { label: 'Total IPs', value: subnet.totalAddresses },
                ]}
              />
              <OptionGroup title="Subnet Breakdown">
                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 font-mono text-xs tabular-nums">
                  {[
                    ['Network', subnet.network],
                    ['Broadcast', subnet.broadcast],
                    ['Netmask', subnet.netmask],
                    ['Wildcard', subnet.hostmask],
                    ['First Host', subnet.firstHost],
                    ['Last Host', subnet.lastHost],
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

export function CalcIpTool() {
  const [uaInput, setUaInput] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.userAgent : '',
  );
  const [ua, setUa] = useState<UserAgentInfo | null>(null);
  const [publicIp, setPublicIp] = useState<string | null>(null);
  const [loadingIp, setLoadingIp] = useState(false);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    const timer = setTimeout(async () => {
      try {
        setError(null);
        setUa(await engines.util.parseUserAgent(uaInput));
      } catch (err) {
        setError(err);
      }
    }, 80);
    return () => clearTimeout(timer);
  }, [uaInput]);

  const fetchPublicIp = async () => {
    setLoadingIp(true);
    try {
      const res = await fetch('https://api.ipify.org?format=json');
      const data = (await res.json()) as { ip: string };
      setPublicIp(data.ip);
    } catch {
      setPublicIp('Unavailable (offline or blocked)');
    } finally {
      setLoadingIp(false);
    }
  };

  return (
    <ToolShell
      tool={IP_TOOL}
      cliCommand={IP_TOOL.cliTemplate()}
      inputPanel={
        <>
          <OptionGroup title="User-Agent String">
            <textarea
              aria-label="User-Agent string"
              value={uaInput}
              onChange={(e) => setUaInput(e.target.value)}
              rows={3}
              className="w-full rounded-xl border border-border-default bg-surface-subtle p-3 font-mono text-xs text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
            />
          </OptionGroup>

          <OptionGroup
            title="Public IP Lookup (Opt-In)"
            description="ogun makes zero background network calls. Tap below only if you want to query your public IP."
          >
            <button
              type="button"
              onClick={() => void fetchPublicIp()}
              disabled={loadingIp}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border-default bg-surface-subtle px-4 text-sm font-medium text-text-primary hover:border-accent"
            >
              <Globe className="h-4 w-4 text-accent" />
              {loadingIp ? 'Querying...' : 'Lookup Public IP'}
            </button>
            {publicIp && (
              <p className="font-mono text-sm font-semibold text-accent">{publicIp}</p>
            )}
          </OptionGroup>
        </>
      }
      outputPanel={
        <>
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
          {ua && (
            <>
              <ResultStatBar
                items={[
                  { label: 'Browser', value: ua.browser, tone: 'success' },
                  { label: 'OS', value: ua.os },
                  { label: 'Device', value: ua.deviceType },
                ]}
              />
              <OptionGroup title="Local User-Agent">
                <p className="font-mono text-xs text-text-primary">
                  {ua.browser} · {ua.os} · {ua.deviceType}
                </p>
                <p className="font-mono text-[11px] text-text-muted break-all">{ua.raw}</p>
              </OptionGroup>
            </>
          )}
        </>
      }
    />
  );
}

export default CalcSubnetTool;
