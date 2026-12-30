import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { AGENT_SCOPES, AGENT_SCOPE_META, DEFAULT_AGENT_SCOPES, createAgentClient, type AgentScope } from '@/lib/agentNetwork';
import { AGENT_COMMERCE_NS } from '@/i18n/agentCommerceNamespace';
import { Blank, Chip, DataRows, Heading, Note, Orb, Panel, type TabProps } from './shared';

interface Node { id: string; name: string; side: 'internal' | 'external'; scope: string }

export function NetworkTab({ data, act, busy }: TabProps) {
  const { t } = useTranslation(AGENT_COMMERCE_NS);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [scopes, setScopes] = useState<AgentScope[]>(DEFAULT_AGENT_SCOPES);
  const [key, setKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const internal: Node[] = [...new Set(data.log.map((l) => l.agent_source))].filter((s) => s !== 'mcp-server').map((s) => ({
    id: `i:${s}`, name: s, side: 'internal', scope: [...new Set(data.log.filter((l) => l.agent_source === s).map((l) => l.action_slug))].join(', '),
  }));
  const external: Node[] = data.clients.filter((c) => !c.revoked_at && (!c.expires_at || Date.parse(c.expires_at) > Date.now()))
    .map((c) => ({ id: c.id, name: c.name, side: 'external', scope: c.scopes.join(', ') }));
  const nodes = [...internal, ...external];
  // The drawing shows the first six per side; the table below lists everything.
  const left = internal.slice(0, 6);
  const right = external.slice(0, 6);
  const height = Math.max(left.length, right.length, 3) * 48 + 24;
  const mid = height / 2;

  const create = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !scopes.length) return;
    const ok = await act(async () => {
      const res = await createAgentClient({ name: name.trim(), scopes, dailyCallLimit: 1000, expiresAt: new Date(Date.now() + 90 * 86_400_000).toISOString() });
      setKey(res.rawKey);
      setCopied(false);
    }, 'toast.connected');
    if (ok) { setOpen(false); setName(''); setScopes(DEFAULT_AGENT_SCOPES); }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><Heading>{t('network.title')}</Heading><Note>{t('network.sub')}</Note></div>
        <Button onClick={() => setOpen((o) => !o)} aria-expanded={open}>{t('network.add')}</Button>
      </div>
      {key && (
        <div role="alert" className="space-y-2 rounded-xl border border-warning/40 bg-warning-subtle p-4">
          <p className="text-sm font-semibold text-text-primary">{t('network.keyOnce')}</p>
          <code dir="ltr" className="block break-all rounded-lg bg-bg-tertiary p-3 text-xs text-text-primary">{key}</code>
          <div className="flex gap-2">
            <Button size="sm" onClick={() => void navigator.clipboard.writeText(key).then(() => setCopied(true), () => setCopied(false))}>{t(copied ? 'network.copied' : 'network.copy')}</Button>
            <Button size="sm" variant="secondary" onClick={() => setKey(null)}>{t('network.saved')}</Button>
          </div>
        </div>
      )}
      {open && (
        <Panel>
          <form onSubmit={(e) => void create(e)} className="space-y-3">
            <Input label={t('network.name')} required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
            <fieldset className="grid gap-1 sm:grid-cols-2">
              <legend className="mb-1 text-sm font-medium text-text-primary">{t('col.scope')}</legend>
              {AGENT_SCOPES.map((s) => (
                <label key={s} className="flex min-h-[44px] items-center gap-2 text-sm text-text-primary">
                  <input type="checkbox" className="h-4 w-4 accent-cta" checked={scopes.includes(s)} onChange={() => setScopes((p) => (p.includes(s) ? p.filter((x) => x !== s) : [...p, s]))} />
                  <span>{t(`scope.${s.replace(':', '_')}`, { defaultValue: AGENT_SCOPE_META[s].label })}</span>
                </label>
              ))}
            </fieldset>
            <Note>{t('network.defaults')}</Note>
            <div className="flex gap-2"><Button type="submit" disabled={busy || !name.trim() || !scopes.length}>{t('network.create')}</Button><Button type="button" variant="secondary" onClick={() => setOpen(false)}>{t('cancel')}</Button></div>
          </form>
        </Panel>
      )}
      <Panel>
        {nodes.length === 0 ? <Blank>{t('empty.network')}</Blank> : (
          <>
            <svg viewBox={`0 0 560 ${height}`} className="mx-auto w-full max-w-2xl" aria-hidden="true" style={{ direction: 'ltr' }}>
              {[left, right].map((side, s) => side.map((n, i) => {
                const y = (i + 0.5) * (height / side.length);
                return (
                  <g key={n.id}>
                    <line x1="280" y1={mid} x2={s ? 390 : 170} y2={y} className="stroke-border-strong" />
                    <text x={s ? 398 : 162} y={y + 4} textAnchor={s ? 'start' : 'end'} fontSize="13" className="fill-text-primary">{n.name.length > 22 ? `${n.name.slice(0, 21)}…` : n.name}</text>
                  </g>
                );
              }))}
              <circle cx="280" cy={mid} r="24" className="fill-bg-secondary" />
              <g transform={`translate(260 ${mid - 20})`}><Orb /></g>
            </svg>
            <DataRows label={t('network.title')} head={[t('col.agent'), t('col.type'), t('col.scope')]}>
              {nodes.map((n) => <tr key={n.id}><td>{n.name}</td><td><Chip tone="info">{t(`network.${n.side}`)}</Chip></td><td className="text-xs">{n.scope}</td></tr>)}
            </DataRows>
          </>
        )}
      </Panel>
    </div>
  );
}
