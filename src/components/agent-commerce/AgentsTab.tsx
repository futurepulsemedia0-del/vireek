import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { formatNumber, formatPercent, formatRelativeTime, formatDate } from '@/lib/format';
import { upsertAgentPermission } from '@/lib/agentGovernance';
import { saveSettings } from '@/lib/agentCallersApi';
import { buildCallers, computeKpis, ruleMode, RULE_SLUGS, type Caller, type CallerStatus, type RuleMode } from '@/lib/agentCommerce';
import { AGENT_COMMERCE_NS } from '@/i18n/agentCommerceNamespace';
import type { ApprovalMode } from '../../../supabase/functions/_shared/agent-callers/settings';
import { Blank, Chip, Heading, Note, Panel, statusTone, type TabProps } from './shared';

type SortKey = 'name' | 'count' | 'last';
const FILTERS = ['all', 'known', 'unverified', 'suspicious'] as const;

export function AgentsTab({ data, isOwner, lang, act, busy }: TabProps) {
  const { t } = useTranslation(AGENT_COMMERCE_NS);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<'all' | CallerStatus>('all');
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'count', dir: -1 });
  const [selected, setSelected] = useState<string | null>(null);

  const callers = useMemo(() => buildCallers(data.clients, data.netCalls, data.phoneCalls, data.denials), [data]);
  const kpis = useMemo(() => computeKpis(data.netCalls, data.denials, data.holds), [data]);
  const nameOf = (c: Caller) => c.name ?? t('unknownPlatform');
  const needle = q.trim().toLocaleLowerCase();
  const rows = callers
    .filter((c) => (filter === 'all' || c.status === filter) && nameOf(c).toLocaleLowerCase().includes(needle))
    .sort((a, b) => sort.dir * (sort.key === 'count' ? a.count - b.count : sort.key === 'last' ? (a.last ?? '').localeCompare(b.last ?? '') : nameOf(a).localeCompare(nameOf(b))));
  const current = callers.find((c) => c.id === selected) ?? null;

  const th = (key: SortKey, label: string) => (
    <th scope="col" aria-sort={sort.key === key ? (sort.dir > 0 ? 'ascending' : 'descending') : undefined} className="border-b border-border px-3 py-2.5 text-start text-xs font-medium text-text-secondary">
      <button type="button" className="focus-ring min-h-[24px]" onClick={() => setSort((s) => ({ key, dir: s.key === key ? (s.dir === 1 ? -1 : 1) : key === 'name' ? 1 : -1 }))}>{label}</button>
    </th>
  );
  const kpiList = [
    ['success', kpis.successRate === null ? '—' : formatPercent(kpis.successRate, undefined, lang)],
    ['blocked', formatNumber(kpis.blocked, undefined, lang)],
    ['latency', kpis.medianLatencyMs === null ? '—' : formatNumber(kpis.medianLatencyMs, { style: 'unit', unit: 'millisecond', maximumFractionDigits: 0 }, lang)],
    ['bookings', formatNumber(kpis.confirmedBookings, undefined, lang)],
  ] as const;

  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {kpiList.map(([k, v]) => (
          <Panel key={k}>
            <dt className="text-xs text-text-secondary">{t(`kpi.${k}`)}</dt>
            <dd className="font-serif text-3xl text-text-primary">{v}</dd>
            <dd className="text-xs text-text-secondary">{t(`kpi.${k}Hint`)}</dd>
          </Panel>
        ))}
      </dl>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Panel>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <div className="min-w-[200px] flex-1"><Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('search')} aria-label={t('search')} /></div>
            {FILTERS.map((f) => <Button key={f} size="sm" variant={filter === f ? 'primary' : 'secondary'} aria-pressed={filter === f} onClick={() => setFilter(f)}>{t(`status.${f}`)}</Button>)}
            <span role="status" className="text-xs text-text-secondary">{t('results', { count: rows.length })}</span>
          </div>
          {rows.length === 0 ? <Blank>{callers.length ? t('noMatch') : t('empty.agents')}</Blank> : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-sm text-text-primary">
                <thead><tr>{th('name', t('col.agent'))}{[t('col.status'), t('col.ai')].map((h) => <th key={h} scope="col" className="border-b border-border px-3 py-2.5 text-start text-xs font-medium text-text-secondary">{h}</th>)}{th('count', t('col.count'))}{th('last', t('col.last'))}</tr></thead>
                <tbody className="tabular-nums [&_td]:border-b [&_td]:border-border [&_td]:px-3 [&_td]:py-2.5">
                  {rows.map((c) => (
                    <tr key={c.id} className={selected === c.id ? 'bg-cta-subtle' : 'hover:bg-bg-tertiary'}>
                      <td><button type="button" className="focus-ring min-h-[44px] text-start font-medium" aria-expanded={selected === c.id} onClick={() => setSelected(c.id)}>{nameOf(c)}</button><div className="text-xs text-text-secondary">{t(`channel.${c.kind}`)}</div></td>
                      <td><Chip tone={statusTone(c.status)}>{t(`status.${c.status}`)}</Chip></td>
                      <td>{c.ai ? <>{formatPercent(c.ai[0], undefined, lang)}–{formatPercent(c.ai[1], undefined, lang)} <span className="text-xs text-text-secondary">{t('estimated')}</span></> : '—'}</td>
                      <td>{formatNumber(c.count, undefined, lang)}</td>
                      <td>{c.last ? formatRelativeTime(c.last, Date.now(), lang) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
        <aside aria-label={current ? t('provenance') : t('rules.title')}>
          <Panel>{current ? <Detail caller={current} name={nameOf(current)} data={data} lang={lang} onClose={() => setSelected(null)} /> : <Rules data={data} isOwner={isOwner} lang={lang} act={act} busy={busy} />}</Panel>
        </aside>
      </div>
    </div>
  );
}

function Detail({ caller, name, data, lang, onClose }: { caller: Caller; name: string; data: TabProps['data']; lang: string; onClose: () => void }) {
  const { t } = useTranslation(AGENT_COMMERCE_NS);
  const c = caller.client;
  const denials = data.denials.filter((d) => d.client_id === caller.id);
  return (
    <div className="space-y-3" onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }}>
      <div className="flex items-center justify-between gap-2"><Heading>{name}</Heading><Button size="sm" variant="secondary" onClick={onClose}>{t('close')}</Button></div>
      <Chip tone={statusTone(caller.status)}>{t(`status.${caller.status}`)}</Chip>
      <h3 className="text-sm font-semibold text-text-primary">{t('provenance')}</h3>
      <Note>{c ? t('keyProvenance', { prefix: c.key_prefix }) : t('phoneProvenance')}</Note>
      <h3 className="text-sm font-semibold text-text-primary">{t('delegation')}</h3>
      {c ? <Note>{t('delegationLine', { scopes: c.scopes.join(', '), limit: formatNumber(c.daily_call_limit, undefined, lang), expiry: c.expires_at ? formatDate(c.expires_at, 'medium', lang) : t('never') })}</Note> : <Note>{t('noDelegation')}</Note>}
      {denials.length > 0 && (
        <ul className="space-y-1">{denials.map((d) => <li key={d.reason}><Chip tone="danger">{t(`deny.${d.reason}`, { defaultValue: d.reason })} × {formatNumber(Number(d.denials), undefined, lang)}</Chip></li>)}</ul>
      )}
    </div>
  );
}

function Rules({ data, isOwner, act, busy }: TabProps) {
  const { t } = useTranslation(AGENT_COMMERCE_NS);
  const setRule = (slug: string, mode: RuleMode) =>
    act(() => upsertAgentPermission({ actionSlug: slug, enabled: mode !== 'block', requiresApproval: mode === 'block' ? undefined : mode === 'approve', autoApproveMaxCents: undefined }), 'toast.rule');
  return (
    <div className="space-y-3">
      <Heading>{t('rules.title')}</Heading>
      {!isOwner && <p role="note" className="rounded-xl bg-warning-subtle p-3 text-sm text-warning-text">{t('ownerOnly')}</p>}
      {RULE_SLUGS.map((slug) => (
        <Select key={slug} label={t(`rules.${slug}`)} value={ruleMode(slug, data.perms, data.catalog)} disabled={!isOwner || busy} onChange={(e) => void setRule(slug, e.target.value as RuleMode)}>
          {(['allow', 'approve', 'block'] as const).map((m) => <option key={m} value={m}>{t(`rules.${m}`)}</option>)}
        </Select>
      ))}
      <Select label={t('rules.phone')} value={data.settings.approvalMode} disabled={!isOwner || busy} helperText={data.settings.enabled ? undefined : t('rules.phoneOff')}
        onChange={(e) => void act(() => saveSettings({ ...data.settings, approvalMode: e.target.value as ApprovalMode }), 'toast.rule')}>
        {(['quote_only', 'hold_for_approval', 'auto_book'] as const).map((m) => <option key={m} value={m}>{t(`rules.${m}`)}</option>)}
      </Select>
      <Note>{t('rules.rate')} <Link className="focus-ring text-cta underline" to="/dashboard/ai-agent-callers">{t('rules.more')}</Link></Note>
    </div>
  );
}
