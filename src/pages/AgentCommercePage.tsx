/**
 * Agent-to-agent commerce — /dashboard/agent-commerce (Labs)
 * One view over the existing agent network, phone AI callers and governance layers.
 */
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, ShieldAlert } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { DashboardLayout } from '@/components/DashboardNav';
import { Button } from '@/components/ui/Button';
import { PageHeader } from '@/components/ui/PageHeader';
import { EmptyState, EmptyStateError } from '@/components/EmptyState';
import { SkeletonCardList } from '@/components/Skeleton';
import { fetchCommerceData, type CommerceData } from '@/lib/agentCommerceApi';
import { AGENT_COMMERCE_NS } from '@/i18n/agentCommerceNamespace';
import { Chip, Orb } from '@/components/agent-commerce/shared';
import { AgentsTab } from '@/components/agent-commerce/AgentsTab';
import { CustomerTab } from '@/components/agent-commerce/CustomerTab';
import { CompanyTab } from '@/components/agent-commerce/CompanyTab';
import { NetworkTab } from '@/components/agent-commerce/NetworkTab';
import { AuditTab } from '@/components/agent-commerce/AuditTab';
import { SpecTab } from '@/components/agent-commerce/SpecTab';

const TABS = ['agents', 'consumer', 'company', 'network', 'audit', 'spec'] as const;
type Tab = (typeof TABS)[number];
const VIEWS = { agents: AgentsTab, consumer: CustomerTab, company: CompanyTab, network: NetworkTab, audit: AuditTab, spec: SpecTab };

export function AgentCommercePage() {
  const { t, i18n } = useTranslation(AGENT_COMMERCE_NS);
  const { profile, teamMember, isOwner, permissions } = useAuth();
  const { toast } = useToast();
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState<CommerceData | null>(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);
  const request = useRef(0);

  const ownerId = (isOwner ? profile?.id : teamMember?.account_owner_id) ?? null;
  // Mirrors agent_network_is_admin(); the database remains the real gate.
  const allowed = isOwner || (profile?.role as string | undefined) === 'admin' || permissions.can_manage_security;
  const tab: Tab = TABS.find((x) => x === params.get('tab')) ?? 'agents';

  const load = useCallback(async () => {
    if (!ownerId || !allowed) return;
    const id = ++request.current;
    setError(false);
    try {
      const next = await fetchCommerceData(ownerId);
      if (id === request.current) { setData(next); setVersion((v) => v + 1); }
    } catch {
      if (id === request.current) setError(true);
    }
  }, [ownerId, allowed]);

  useEffect(() => { void load(); }, [load]);

  const act = async (work: () => Promise<unknown>, okKey: string) => {
    setBusy(true);
    try {
      await work();
      toast(t(okKey), 'success');
      await load();
      return true;
    } catch {
      toast(t('toast.failed'), 'error');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const select = (next: Tab) => setParams({ tab: next }, { replace: true });
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const step = (e.key === 'ArrowRight') === (i18n.dir() === 'ltr') ? 1 : -1;
    const next = TABS[(TABS.indexOf(tab) + step + TABS.length) % TABS.length];
    select(next);
    document.getElementById(`ac-tab-${next}`)?.focus();
  };

  const View = VIEWS[tab];
  const waiting = data ? data.holds.filter((h) => h.status === 'held').length + data.pending.filter((a) => a.action_slug.startsWith('agent_net_')).length : 0;

  return (
    <DashboardLayout activeLabel="Agent Commerce">
      <div className="mx-auto w-full max-w-[1200px] space-y-4 p-4 sm:p-6">
        <div className="flex items-start gap-3">
          <Orb />
          <div className="min-w-0 flex-1">
            <PageHeader
              title={t('title')}
              context={<>{t('subtitle')} <Chip tone="info">{t('labs')}</Chip></>}
              primaryAction={data && <Button onClick={() => select('consumer')}>{t('review', { count: waiting })}</Button>}
            />
          </div>
        </div>

        {!allowed ? (
          <EmptyState icon={ShieldAlert} title={t('denied')} description={t('deniedBody')} />
        ) : error && !data ? (
          <EmptyStateError icon={AlertTriangle} title={t('loadError')} description={t('loadErrorBody')} onRetry={() => void load()} />
        ) : !data ? (
          <div aria-busy="true"><SkeletonCardList count={4} /></div>
        ) : (
          <>
            {(data.failed > 0 || error) && (
              <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-warning-subtle p-3 text-sm text-warning-text">
                {t('partial')} <Button size="sm" variant="secondary" onClick={() => void load()}>{t('retry')}</Button>
              </div>
            )}
            <div role="tablist" aria-label={t('title')} onKeyDown={onKey} className="flex gap-1 overflow-x-auto border-b border-border">
              {TABS.map((k) => (
                <button key={k} type="button" role="tab" id={`ac-tab-${k}`} aria-selected={tab === k} aria-controls="ac-panel" tabIndex={tab === k ? 0 : -1} onClick={() => select(k)}
                  className={`focus-ring min-h-[44px] whitespace-nowrap border-b-2 px-3.5 text-sm font-medium ${tab === k ? 'border-cta text-text-primary' : 'border-transparent text-text-secondary'}`}>
                  {t(`tabs.${k}`)}
                </button>
              ))}
            </div>
            <div role="tabpanel" id="ac-panel" aria-labelledby={`ac-tab-${tab}`}>
              {/* Only audit remounts on reload (paged rows must not mix snapshots). Others keep state, e.g. a new key shown once. */}
              <View key={tab === 'audit' ? `audit-${version}` : tab} data={data} isOwner={isOwner} lang={i18n.language} act={act} busy={busy} />
            </div>
            <p className="text-xs text-text-secondary">{t('disclaimer')}</p>
          </>
        )}
      </div>
    </DashboardLayout>
  );
}
