import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { formatDate, formatDateTime, formatNumber, formatCurrency } from '@/lib/format';
import { revokeAgentClient } from '@/lib/agentNetwork';
import { decideHold } from '@/lib/agentCallersApi';
import { decideAgentAction } from '@/lib/agentGovernance';
import { AGENT_COMMERCE_NS } from '@/i18n/agentCommerceNamespace';
import { Blank, Chip, DataRows, Heading, Note, Panel, type TabProps } from './shared';

export function CustomerTab({ data, isOwner, lang, act, busy }: TabProps) {
  const { t } = useTranslation(AGENT_COMMERCE_NS);
  const held = data.holds.filter((h) => h.status === 'held');
  const actions = data.pending.filter((a) => a.action_slug.startsWith('agent_net_'));
  const state = (c: (typeof data.clients)[number]) => (c.revoked_at ? 'revoked' : c.expires_at && Date.parse(c.expires_at) <= Date.now() ? 'expired' : 'active');

  const row = (key: string, title: string, sub: string, approve: () => void, reject: () => void, allowed: boolean) => (
    <li key={key} className="flex flex-wrap items-center justify-between gap-3 border-b border-border py-3 last:border-0">
      <div className="min-w-0 flex-1"><p className="text-sm font-medium text-text-primary">{title}</p><p className="text-xs text-text-secondary">{sub}</p></div>
      <div className="flex gap-2">
        <Button size="sm" disabled={!allowed || busy} onClick={approve}>{t('approve')}</Button>
        <Button size="sm" variant="secondary" disabled={!allowed || busy} onClick={reject}>{t('reject')}</Button>
      </div>
    </li>
  );

  return (
    <div className="space-y-4">
      <div><Heading>{t('delegations.title')}</Heading><Note>{t('delegations.sub')}</Note></div>
      <Panel>
        {data.clients.length === 0 ? <Blank>{t('empty.consumer')}</Blank> : (
          <DataRows label={t('delegations.title')} head={[t('col.agent'), t('col.scope'), t('col.limit'), t('col.expires'), t('col.status'), '']}>
            {data.clients.map((c) => (
              <tr key={c.id}>
                <td>{c.name}</td>
                <td className="text-xs">{c.scopes.join(', ')}</td>
                <td>{formatNumber(c.daily_call_limit, undefined, lang)}</td>
                <td>{c.expires_at ? formatDate(c.expires_at, 'medium', lang) : t('never')}</td>
                <td><Chip tone={state(c) === 'active' ? 'success' : 'danger'}>{t(`state.${state(c)}`)}</Chip></td>
                <td>{state(c) === 'active' && <Button size="sm" variant="danger" disabled={busy} onClick={() => { if (window.confirm(t('confirmRevoke', { name: c.name }))) void act(() => revokeAgentClient(c.id), 'toast.revoked'); }}>{t('revoke')}</Button>}</td>
              </tr>
            ))}
          </DataRows>
        )}
      </Panel>
      <Heading>{t('pending.title')}</Heading>
      <Panel>
        {held.length + actions.length === 0 ? <Blank>{t('pending.empty')}</Blank> : (
          <ul>
            {held.map((h) => row(h.id, `${h.platform_claimed ?? t('unknownPlatform')} · ${h.service ?? t('channel.phone')}`, formatDateTime(h.window_start, undefined, lang),
              () => void act(() => decideHold(h.id, true), 'toast.approved'), () => void act(() => decideHold(h.id, false), 'toast.rejected'), true))}
            {actions.map((a) => row(a.id, t(`rules.${a.action_slug}`, { defaultValue: a.action_slug }), [a.amount_cents != null ? formatCurrency(a.amount_cents / 100, 'USD', undefined, lang) : null, formatDateTime(a.created_at, undefined, lang)].filter(Boolean).join(' · '),
              () => void act(() => decideAgentAction(a.id, true), 'toast.approved'), () => void act(() => decideAgentAction(a.id, false), 'toast.rejected'), isOwner))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
