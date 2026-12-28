/** /dashboard/deals — pipeline, diligence, valuation, data room, integration and exit readiness in one place. */
import { useSearchParams } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { DashboardLayout } from '@/components/DashboardNav';
import { EmptyState } from '@/components/EmptyState';
import { SkeletonCardList } from '@/components/Skeleton';
import { SarahOrb } from '@/components/sarah/SarahOrb';
import { useAcquisitionsScope } from '@/components/acquisitions/acquisitionUi';
import { useAuth } from '@/contexts/AuthContext';
import { useDealsT } from '@/i18n/dealDeskNamespace';
import { PipelineTab } from '@/components/deal-desk/PipelineTab';
import { DiligenceTab } from '@/components/deal-desk/DiligenceTab';
import { ValuationTab } from '@/components/deal-desk/ValuationTab';
import { DataRoomTab } from '@/components/deal-desk/DataRoomTab';
import { IntegrationTab } from '@/components/deal-desk/IntegrationTab';
import { ExitTab } from '@/components/deal-desk/ExitTab';

const TABS = { pipeline: PipelineTab, dd: DiligenceTab, valuation: ValuationTab, dataroom: DataRoomTab, integration: IntegrationTab, exit: ExitTab };
type TabKey = keyof typeof TABS;
const OWNER_ONLY: readonly TabKey[] = ['dataroom', 'exit'];

export function DealDeskPage() {
  const { loading, profileLoading, isOwner } = useAuth();
  const { accountOwnerId, canManage } = useAcquisitionsScope();
  const { t, language } = useDealsT();
  const [params, setParams] = useSearchParams();
  const wanted = params.get('tab') ?? '';
  const tab: TabKey = Object.prototype.hasOwnProperty.call(TABS, wanted) ? (wanted as TabKey) : 'pipeline';
  const Tab = TABS[tab];
  const rtl = /^(fa|ar|he|ur)/.test(language);

  let body;
  if (loading || profileLoading) body = <div aria-busy="true"><SkeletonCardList count={3} /></div>;
  else if (!canManage || !accountOwnerId) body = <EmptyState icon={Lock} title={t('denied')} description={t('deniedHelp')} />;
  else if (OWNER_ONLY.includes(tab) && !isOwner) body = <EmptyState icon={Lock} title={t('denied')} description={t('ownerOnly')} />;
  else body = <Tab key={`${accountOwnerId}:${tab}`} ownerId={accountOwnerId} t={t} lang={language} />;

  return (
    <DashboardLayout activeLabel="Deal Desk">
      <div dir={rtl ? 'rtl' : 'ltr'} className="mx-auto max-w-6xl space-y-5">
        <header className="flex items-center gap-3">
          <SarahOrb size={40} state="idle" decorative />
          <div>
            <h1 className="text-page-title text-text-primary">{t('title')}</h1>
            <p className="text-sm text-text-secondary">{t('scope')}</p>
          </div>
        </header>
        <nav aria-label={t('sections')} className="flex gap-1 overflow-x-auto border-b border-border pb-2">
          {(Object.keys(TABS) as TabKey[]).map((k) => (
            <button key={k} type="button" aria-current={k === tab ? 'page' : undefined} onClick={() => setParams({ tab: k })}
              className={`focus-ring min-h-touch shrink-0 rounded-lg px-3.5 text-sm font-medium ${k === tab ? 'bg-accent/10 text-accent' : 'text-text-secondary hover:bg-bg-tertiary'}`}>
              {t(k)}
            </button>
          ))}
        </nav>
        {body}
      </div>
    </DashboardLayout>
  );
}
