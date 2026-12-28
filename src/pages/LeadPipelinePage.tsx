import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { supabase } from '@/lib/supabase';
import { useCustomerViewsT } from '@/i18n/customerViewsNamespace';
import { DashboardLayout } from '@/components/DashboardNav';
import type { LeadStage } from '@/lib/leadDetail';

const STAGES: { key: LeadStage; dot: string }[] = [
  { key: 'new', dot: 'bg-accent' },
  { key: 'contacted', dot: 'bg-info' },
  { key: 'quoted', dot: 'bg-warning' },
  { key: 'won', dot: 'bg-success' },
  { key: 'lost', dot: 'bg-danger' },
];
const SLA_MS = 5 * 60_000;
const LIMIT = 500;
interface Lead { id: string; name: string; phone: string | null; service_interested: string | null; stage: LeadStage; created_at: string; calls: { lead_source: string | null; source_label: string | null } | null }
const sourceOf = (l: Lead) => l.calls?.source_label || l.calls?.lead_source || '';

function age(ms: number): [string, number] {
  const m = Math.max(0, Math.floor(ms / 60_000));
  if (m < 60) return ['m', m];
  return m < 1440 ? ['h', Math.floor(m / 60)] : ['d', Math.floor(m / 1440)];
}

export function LeadPipelinePage() {
  const { profile, teamMember, isOwner, permissions } = useAuth();
  const { toast } = useToast();
  const { t } = useCustomerViewsT();
  const ownerId = isOwner ? profile?.id : teamMember?.account_owner_id;
  const canView = isOwner || permissions.can_view_billing || permissions.can_view_all_jobs;
  const canManage = isOwner || permissions.can_view_billing;
  const [leads, setLeads] = useState<Lead[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const [query, setQuery] = useState('');
  const [source, setSource] = useState('all');

  const load = useCallback(async () => {
    if (!ownerId || !canView) return;
    setFailed(false);
    const { data, error } = await supabase.from('leads')
      .select('id, name, phone, service_interested, stage, created_at, calls(lead_source, source_label)')
      .eq('user_id', ownerId).order('created_at', { ascending: false }).limit(LIMIT);
    if (error) setFailed(true);
    else setLeads((data ?? []) as unknown as Lead[]);
  }, [ownerId, canView]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const move = async (lead: Lead, stage: LeadStage) => {
    if (!ownerId || !canManage) return;
    setBusy(lead.id);
    const { data, error } = await supabase.from('leads').update({ stage }).eq('id', lead.id).eq('user_id', ownerId).select('id');
    setBusy(null);
    if (error || !data?.length) { toast(t('stageError'), 'error'); return; }
    setLeads((all) => all?.map((l) => (l.id === lead.id ? { ...l, stage } : l)) ?? null);
  };

  const late = leads?.filter((l) => l.stage === 'new' && now - Date.parse(l.created_at) > SLA_MS).length ?? 0;

  return (
    <DashboardLayout activeLabel="Jobs">
      <h1 className="mb-4 text-xl font-semibold text-text-primary">{t('pipeline')}</h1>
      {!canView ? (
        <p className="text-sm text-text-secondary">{t('noAccess')}</p>
      ) : failed ? (
        <div role="alert" className="text-sm text-text-secondary">
          {t('loadLeads')}{' '}
          <button type="button" onClick={() => void load()} className="focus-ring font-semibold text-accent underline">{t('retry')}</button>
        </div>
      ) : !leads ? (
        <div aria-busy="true" className="h-64 animate-pulse rounded-lg bg-bg-tertiary motion-reduce:animate-none" />
      ) : (
        <>
          {late > 0 && (
            <p role="status" className="mb-4 rounded-lg bg-warning-subtle px-4 py-3 text-sm font-medium text-warning">
              {t('late', { count: late })}
            </p>
          )}
          {leads.length === LIMIT && <p className="mb-2 text-xs text-text-secondary">{t('newest', { count: LIMIT })}</p>}
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} aria-label={t('search')} placeholder={t('search')}
            className="focus-ring mb-3 min-h-11 w-full max-w-sm rounded-lg border border-border bg-bg-secondary px-3 text-sm text-text-primary" />
          <select value={source} onChange={(e) => setSource(e.target.value)} aria-label={t('allSources')}
            className="focus-ring mb-3 ms-2 min-h-11 rounded-lg border border-border bg-bg-secondary px-2 text-sm text-text-primary">
            <option value="all">{t('allSources')}</option>
            {[...new Set(leads.map(sourceOf))].sort().map((x) => <option key={x} value={x}>{x || t('unknownSource')}</option>)}
          </select>
          <div className="grid gap-3 md:grid-cols-3 xl:grid-cols-5">
            {STAGES.map((s) => {
              const items = leads.filter((l) => l.stage === s.key && (source === 'all' || sourceOf(l) === source) && `${l.name} ${l.phone ?? ''}`.toLowerCase().includes(query.trim().toLowerCase()));
              return (
                <section key={s.key} aria-label={t(s.key)} className="min-w-0 rounded-lg border border-border bg-bg-secondary p-3">
                  <h2 className="mb-3 flex items-center gap-2 text-sm font-medium text-text-primary">
                    <span aria-hidden="true" className={`h-2 w-2 rounded-full ${s.dot}`} />{t(s.key)}
                    <span className="ms-auto tabular-nums text-text-secondary">{items.length}</span>
                  </h2>
                  {items.length === 0 && <p className="text-xs text-text-secondary">{t('noLeads')}</p>}
                  <ul className="space-y-2">
                    {items.map((l) => (
                      <li key={l.id} className="rounded-lg border border-border p-3">
                        <Link to={`/dashboard/leads/${l.id}`} className="focus-ring block text-sm font-medium text-text-primary hover:text-accent">{l.name}</Link>
                        <p className="text-xs text-text-secondary">{[l.service_interested, l.phone].filter(Boolean).join(' · ')}</p>
                        <p className="text-xs text-text-secondary">{sourceOf(l) || t('unknownSource')}</p>
                        <p className={`text-xs ${l.stage === 'new' && now - Date.parse(l.created_at) > SLA_MS ? 'font-semibold text-danger' : 'text-text-secondary'}`}>
                          {t(age(now - Date.parse(l.created_at))[0], { count: age(now - Date.parse(l.created_at))[1] })}
                        </p>
                        {canManage && (
                          <select aria-label={t('stageFor', { name: l.name })} value={l.stage} disabled={busy === l.id}
                            onChange={(e) => void move(l, e.target.value as LeadStage)}
                            className="focus-ring mt-2 min-h-11 w-full rounded-lg border border-border bg-bg-secondary px-2 text-xs text-text-primary">
                            {STAGES.map((o) => <option key={o.key} value={o.key}>{t(o.key)}</option>)}
                          </select>
                        )}
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
        </>
      )}
    </DashboardLayout>
  );
}
