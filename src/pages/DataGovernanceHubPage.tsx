import { useEffect, useState, useSyncExternalStore, type KeyboardEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { DashboardLayout } from '@/components/DashboardNav';
import { BackButton } from '@/components/ui/BackButton';
import { useAuth } from '@/contexts/AuthContext';
import { useDataGovernanceT } from '@/i18n/dataGovernanceNamespace';
import { OverviewTab } from '@/components/data-governance/OverviewTab';
import { TrustTab } from '@/components/data-governance/TrustTab';
import { TrashTab } from '@/components/data-governance/TrashTab';
import { RequestsTab } from '@/components/data-governance/RequestsTab';
import { RetentionTab } from '@/components/data-governance/RetentionTab';
import { ConsentTab, PiiTab } from '@/components/data-governance/RecordsTabs';

const TABS = ['overview', 'trust', 'trash', 'requests', 'retention', 'consent', 'pii'] as const;
type Tab = (typeof TABS)[number];
const fromHash = (hash: string): Tab => TABS.find((x) => `#${x}` === hash) ?? 'overview';

function subscribeOnline(onChange: () => void) {
  window.addEventListener('online', onChange);
  window.addEventListener('offline', onChange);
  return () => {
    window.removeEventListener('online', onChange);
    window.removeEventListener('offline', onChange);
  };
}

export function DataGovernanceHubPage() {
  const t = useDataGovernanceT();
  const { user, isOwner } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const online = useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
  const [tab, setTab] = useState<Tab>(() => fromHash(location.hash));
  useEffect(() => setTab(fromHash(location.hash)), [location.hash]);

  if (!isOwner || !user) {
    return (
      <DashboardLayout activeLabel="Settings">
        <BackButton />
        <p className="mt-6 text-sm text-text-secondary">{t('ownerOnly')}</p>
      </DashboardLayout>
    );
  }

  const select = (next: Tab) => {
    setTab(next);
    navigate({ hash: next }, { replace: true });
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const rtl = getComputedStyle(e.currentTarget).direction === 'rtl';
    const delta = (e.key === 'ArrowRight') !== rtl ? 1 : -1;
    const next = TABS[(TABS.indexOf(tab) + delta + TABS.length) % TABS.length];
    select(next);
    document.getElementById(`dg-tab-${next}`)?.focus();
  };

  return (
    <DashboardLayout activeLabel="Settings">
      <BackButton />
      <div className="mx-auto max-w-6xl">
        <header className="mb-4">
          <h1 className="text-page-title text-text-primary">{t('title')}</h1>
          <p className="text-sm text-text-secondary">{t('subtitle')}</p>
        </header>
        {!online && <p role="alert" className="mb-3 rounded-lg bg-warning-subtle px-3 py-2 text-sm text-warning">{t('state.offline')}</p>}
        <div role="tablist" aria-label={t('tabsLabel')} onKeyDown={onKey} className="mb-4 flex gap-1 overflow-x-auto border-b border-border">
          {TABS.map((key) => (
            <button key={key} id={`dg-tab-${key}`} type="button" role="tab" aria-selected={tab === key} aria-controls="dg-panel" tabIndex={tab === key ? 0 : -1} onClick={() => select(key)} className={`focus-ring min-h-touch whitespace-nowrap border-b-2 px-4 text-sm font-medium ${tab === key ? 'border-accent text-accent' : 'border-transparent text-text-secondary'}`}>
              {t(`tabs.${key}`)}
            </button>
          ))}
        </div>
        <div id="dg-panel" role="tabpanel" aria-labelledby={`dg-tab-${tab}`}>
          {tab === 'overview' && <OverviewTab ownerId={user.id} onReview={() => select('requests')} />}
          {tab === 'trust' && <TrustTab ownerId={user.id} />}
          {tab === 'trash' && <TrashTab />}
          {tab === 'requests' && <RequestsTab ownerId={user.id} />}
          {tab === 'retention' && <RetentionTab ownerId={user.id} />}
          {tab === 'consent' && <ConsentTab ownerId={user.id} />}
          {tab === 'pii' && <PiiTab />}
        </div>
      </div>
    </DashboardLayout>
  );
}
