import { useEffect, useState, type KeyboardEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Monitor, ShieldAlert, Smartphone } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { DashboardLayout } from '@/components/DashboardNav';
import { PageHeader } from '@/components/ui/PageHeader';
import { Button } from '@/components/ui/Button';
import { useStudioT } from '@/i18n/widgetStudioNamespace';
import { STUDIO_TABS, tabFromHash, type StudioTab } from '@/lib/widgetStudio';
import { useStudioData } from '@/components/widgetStudio/useStudioData';
import { InstallTab } from '@/components/widgetStudio/InstallTab';
import { ChatTab } from '@/components/widgetStudio/ChatTab';
import { RulesTab } from '@/components/widgetStudio/RulesTab';
import { FlowTab } from '@/components/widgetStudio/FlowTab';
import { GoogleTab, LeadsTab, TrustTab } from '@/components/widgetStudio/InfoTabs';
import { StatsTab } from '@/components/widgetStudio/StatsTab';

const NAV_LABEL = 'Widget Studio';

function Studio({ ownerId }: { ownerId: string }) {
  const { t } = useStudioT();
  const location = useLocation();
  const navigate = useNavigate();
  const tab = tabFromHash(location.hash);
  const [mobile, setMobile] = useState(false);
  const [visited, setVisited] = useState<ReadonlySet<string>>(() => new Set([tab]));
  useEffect(() => { setVisited((v) => (v.has(tab) ? v : new Set([...v, tab]))); }, [tab]);
  const data = useStudioData(ownerId, visited);

  const go = (next: StudioTab) => navigate({ hash: next }, { replace: true });

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const rtl = document.documentElement.dir === 'rtl';
    const step = e.key === 'ArrowRight' ? (rtl ? -1 : 1) : e.key === 'ArrowLeft' ? (rtl ? 1 : -1) : 0;
    const index = STUDIO_TABS.indexOf(tab);
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? STUDIO_TABS.length - 1 : step ? (index + step + STUDIO_TABS.length) % STUDIO_TABS.length : null;
    if (next === null) return;
    e.preventDefault();
    go(STUDIO_TABS[next]);
    document.getElementById(`studio-tab-${STUDIO_TABS[next]}`)?.focus();
  };

  return (
    <>
      <PageHeader
        title={t('title')}
        context={t('subtitle')}
        controls={
          <Button variant="secondary" size="sm" selected={mobile} onClick={() => setMobile((m) => !m)}>
            {mobile ? <Smartphone size={16} aria-hidden="true" /> : <Monitor size={16} aria-hidden="true" />}
            {t(mobile ? 'device.mobile' : 'device.desktop')}
          </Button>
        }
      />
      <div role="tablist" aria-label={t('title')} onKeyDown={onKey} className="mb-5 flex gap-2 overflow-x-auto pb-1">
        {STUDIO_TABS.map((k) => (
          <button key={k} id={`studio-tab-${k}`} type="button" role="tab" aria-selected={tab === k} aria-controls="studio-panel" tabIndex={tab === k ? 0 : -1} onClick={() => go(k)}
            className={`focus-ring min-h-[44px] shrink-0 rounded-lg border px-4 text-sm font-medium transition-colors ${tab === k ? 'border-accent bg-accent-subtle text-accent-text' : 'border-border bg-bg-secondary text-text-secondary hover:text-text-primary'}`}>
            {t(`tabs.${k}`)}
          </button>
        ))}
      </div>
      {/* The 390px device preview forces the grids into one column, as on a real phone. */}
      <div id="studio-panel" role="tabpanel" aria-labelledby={`studio-tab-${tab}`} className={`mx-auto ${mobile ? 'max-w-[390px] [&_.grid]:!grid-cols-1' : 'max-w-6xl'}`}>
        {tab === 'install' && <InstallTab data={data} />}
        {tab === 'chat' && <ChatTab data={data} ownerId={ownerId} />}
        {tab === 'rules' && <RulesTab data={data} ownerId={ownerId} />}
        {tab === 'flow' && <FlowTab data={data} ownerId={ownerId} />}
        {tab === 'google' && <GoogleTab data={data} />}
        {tab === 'leads' && <LeadsTab data={data} />}
        {tab === 'trust' && <TrustTab data={data} />}
        {tab === 'stats' && <StatsTab data={data} />}
      </div>
    </>
  );
}

export function WidgetStudioPage() {
  const { t } = useStudioT();
  const { profile, teamMember, isOwner, permissions, profileLoading } = useAuth();
  const ownerId = isOwner ? (profile?.id ?? null) : (teamMember?.account_owner_id ?? null);
  const canManage = isOwner || permissions.can_edit_business_profile;

  return (
    <DashboardLayout activeLabel={NAV_LABEL}>
      {profileLoading || (canManage && !ownerId) ? (
        <div aria-busy="true" aria-label={t('common.loading')} className="h-40 animate-pulse rounded-2xl bg-bg-tertiary" />
      ) : !canManage || !ownerId ? (
        <div className="rounded-2xl border border-dashed border-border px-6 py-20 text-center">
          <ShieldAlert className="mx-auto mb-3 text-text-secondary" size={28} aria-hidden="true" />
          <p className="text-sm text-text-secondary">{t('common.denied')}</p>
        </div>
      ) : (
        <Studio key={ownerId} ownerId={ownerId} />
      )}
    </DashboardLayout>
  );
}
