/** M&A Workspace at /dashboard/ma-workspace: pipeline, diligence, valuation, data room, integration, exit readiness. */
import { useState, type KeyboardEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { DashboardLayout } from '@/components/DashboardNav';
import { EmptyState } from '@/components/EmptyState';
import { Field, fieldCls, useAcquisitionsScope } from '@/components/acquisitions/acquisitionUi';
import { SarahOrb } from '@/components/sarah/SarahOrb';
import { SkeletonCardList } from '@/components/Skeleton';
import { useAuth } from '@/contexts/AuthContext';
import { useMaT } from '@/i18n/maWorkspaceNamespace';
import { fetchTargets } from '@/lib/maWorkspaceApi';
import { DILIGENCE_STAGE } from '@/lib/maWorkspace';
import { PipelineTab } from '@/components/ma-workspace/PipelineTab';
import { DiligenceTab, ValuationTab } from '@/components/ma-workspace/TargetTabs';
import { DataRoomTab, ExitTab, IntegrationTab } from '@/components/ma-workspace/CompanyTabs';
import { Pending, useLoad } from '@/components/ma-workspace/shared';

const TABS = ['pipeline', 'diligence', 'valuation', 'dataroom', 'integration', 'exit'] as const;
type Tab = (typeof TABS)[number];

function Workspace({ ownerId, isOwner }: { ownerId: string; isOwner: boolean }) {
  const { t } = useMaT();
  const [params, setParams] = useSearchParams();
  const tab: Tab = TABS.find((x) => x === params.get('tab')) ?? 'pipeline';
  const [picked, setPicked] = useState('');
  const { data: targets, failed, reload } = useLoad(() => fetchTargets(ownerId), ownerId);
  const target = targets?.find((x) => x.id === picked) ?? targets?.find((x) => x.stage === DILIGENCE_STAGE) ?? targets?.[0];
  const select = (next: Tab) => setParams({ tab: next }, { replace: true });

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const rtl = document.documentElement.dir === 'rtl';
    const step = e.key === 'ArrowRight' ? (rtl ? -1 : 1) : e.key === 'ArrowLeft' ? (rtl ? 1 : -1) : 0;
    if (!step) return;
    e.preventDefault();
    const next = TABS[(TABS.indexOf(tab) + step + TABS.length) % TABS.length];
    select(next);
    document.getElementById(`ma-tab-${next}`)?.focus();
  };

  const ownerOnly = <EmptyState icon={Lock} title={t('tabs.' + tab)} description={t('ownerOnly')} />;
  const body = () => {
    if (tab === 'dataroom') return isOwner ? <DataRoomTab ownerId={ownerId} /> : ownerOnly;
    if (tab === 'exit') return isOwner ? <ExitTab ownerId={ownerId} /> : ownerOnly;
    if (tab === 'integration') return <IntegrationTab ownerId={ownerId} />;
    if (!targets) return <Pending failed={failed} onRetry={() => void reload()} />;
    if (tab === 'pipeline') return <PipelineTab ownerId={ownerId} targets={targets} reload={reload} />;
    if (!target) return <p className="text-sm text-text-secondary">{t('needTarget')}</p>;
    return (
      <div className="space-y-4">
        <Field label={t('chooseTarget')}>
          <select className={fieldCls} value={target.id} onChange={(e) => setPicked(e.target.value)}>
            {targets.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </Field>
        {tab === 'diligence'
          ? <DiligenceTab key={target.id} ownerId={ownerId} target={target} />
          : <ValuationTab key={target.id} ownerId={ownerId} target={target} reload={reload} />}
      </div>
    );
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <header className="flex items-center gap-3">
        <SarahOrb state="idle" size={40} decorative />
        <div className="min-w-0">
          <h1 className="text-page-title text-text-primary">{t('title')}</h1>
          <p className="text-sm text-text-secondary">{t('scope')}</p>
        </div>
      </header>
      <div role="tablist" aria-label={t('title')} onKeyDown={onKeyDown} className="flex gap-1 overflow-x-auto border-b border-border pb-2">
        {TABS.map((x) => (
          <button key={x} id={`ma-tab-${x}`} type="button" role="tab" aria-selected={x === tab} aria-controls="ma-panel" tabIndex={x === tab ? 0 : -1}
            onClick={() => select(x)}
            className={`focus-ring min-h-11 shrink-0 rounded-control px-3 text-sm font-medium ${x === tab ? 'bg-accent/10 text-accent' : 'text-text-secondary hover:bg-bg-tertiary'}`}>
            {t(`tabs.${x}`)}
          </button>
        ))}
      </div>
      <p role="note" className="rounded-control bg-warning-subtle px-4 py-2.5 text-sm text-warning">{t('scope')} {t('ai')}</p>
      <div id="ma-panel" role="tabpanel" aria-labelledby={`ma-tab-${tab}`}>{body()}</div>
    </div>
  );
}

export function MaWorkspacePage() {
  const { loading, profileLoading, isOwner } = useAuth();
  const { accountOwnerId, canManage } = useAcquisitionsScope();
  const { t } = useMaT();
  return (
    <DashboardLayout activeLabel="M&A Workspace">
      {loading || profileLoading ? <div aria-busy="true"><SkeletonCardList count={3} /></div>
        : !canManage || !accountOwnerId ? <EmptyState icon={Lock} title={t('title')} description={t('noAccess')} />
        : <Workspace ownerId={accountOwnerId} isOwner={isOwner} />}
    </DashboardLayout>
  );
}
