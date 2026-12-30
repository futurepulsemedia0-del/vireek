import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Lock, RefreshCw } from 'lucide-react';
import { DashboardLayout } from '@/components/DashboardNav';
import { SkeletonCard } from '@/components/Skeleton';
import { Button } from '@/components/ui/Button';
import { PageHeader } from '@/components/ui/PageHeader';
import { HomePanel } from '@/components/account-health/HomePanel';
import { SettingsPanel } from '@/components/account-health/SettingsPanel';
import { ImportPanel } from '@/components/account-health/ImportPanel';
import { useAuth } from '@/contexts/AuthContext';
import { fetchAccountSnapshot, type AccountSnapshot } from '@/lib/accountHealthApi';
import { getUsageSnapshot } from '@/lib/usageLimits';
import { ACCOUNT_HEALTH_NS } from '@/i18n/accountHealthNamespace';

const TABS = ['home', 'settings', 'import'] as const;
type Tab = (typeof TABS)[number];

export function AccountHealthPage() {
  const { t } = useTranslation(ACCOUNT_HEALTH_NS);
  const { isOwner, permissions, profile, teamMember, loading, profileLoading } = useAuth();
  // Same account-scoping rule as ImportsPage: owners are their own account, members point at their owner.
  const ownerId = isOwner ? profile?.id : teamMember?.account_owner_id;
  const canAccess = isOwner || permissions.can_edit_business_profile;

  const [params, setParams] = useSearchParams();
  const requested = params.get('tab');
  const tab: Tab = TABS.includes(requested as Tab) ? (requested as Tab) : 'home';

  const [snapshot, setSnapshot] = useState<AccountSnapshot | null>(null);
  const [busy, setBusy] = useState(true);
  const run = useRef(0);

  const load = useCallback(async () => {
    if (!ownerId || !canAccess) return;
    const id = ++run.current;
    setBusy(true);
    const next = await fetchAccountSnapshot({ ownerId, isOwner });
    if (id !== run.current) return; // a newer load (or another account) won
    setSnapshot(next);
    setBusy(false);
  }, [ownerId, isOwner, canAccess]);

  useEffect(() => {
    setSnapshot(null);
    void load();
    return () => { run.current += 1; };
  }, [load]);

  const select = (next: Tab) => setParams(next === 'home' ? {} : { tab: next });
  const onTabKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const dir = document.documentElement.dir === 'rtl' ? -step : step;
    const next = TABS[(TABS.indexOf(tab) + dir + TABS.length) % TABS.length];
    select(next);
    document.getElementById(`health-tab-${next}`)?.focus();
  };

  if (loading || profileLoading) {
    return (
      <DashboardLayout activeLabel="Account Health">
        <SkeletonCard rows={4} />
      </DashboardLayout>
    );
  }

  if (!canAccess || !ownerId || !profile) {
    return (
      <DashboardLayout activeLabel="Account Health">
        <div className="flex flex-col items-center rounded-surface border border-dashed border-border px-6 py-20 text-center">
          <Lock aria-hidden="true" className="icon-lg text-text-secondary" />
          <h1 className="mt-4 text-lg font-semibold text-text-primary">{t('noAccess.title')}</h1>
          <p className="mt-1 max-w-sm text-sm text-text-secondary">{t('noAccess.body')}</p>
        </div>
      </DashboardLayout>
    );
  }

  const usage = isOwner
    ? getUsageSnapshot({ minutesUsed: profile.minutes_used_this_month, minutesIncluded: profile.minutes_included, bonusMinutes: profile.bonus_minutes })
    : null;

  return (
    <DashboardLayout activeLabel="Account Health">
      <div className="mx-auto w-full max-w-4xl">
        <PageHeader
          title={t('title')}
          context={t('context')}
          controls={
            <Button variant="secondary" loading={busy && !!snapshot} onClick={() => void load()}>
              <RefreshCw aria-hidden="true" className="icon-sm" />
              {t('actions.refresh')}
            </Button>
          }
        />
        <div role="tablist" aria-label={t('title')} onKeyDown={onTabKey} className="mb-4 flex gap-1 border-b border-border">
          {TABS.map((key) => (
            <button
              key={key}
              id={`health-tab-${key}`}
              type="button"
              role="tab"
              aria-selected={tab === key}
              aria-controls="health-tabpanel"
              tabIndex={tab === key ? 0 : -1}
              onClick={() => select(key)}
              className={`focus-ring -mb-px min-h-touch border-b-2 px-4 text-sm font-medium transition-colors duration-fast ${
                tab === key ? 'border-accent text-text-primary' : 'border-transparent text-text-secondary hover:text-text-primary'
              }`}
            >
              {t(`tabs.${key}`)}
            </button>
          ))}
        </div>
        <div id="health-tabpanel" role="tabpanel" aria-labelledby={`health-tab-${tab}`}>
          {tab === 'settings' ? (
            <SettingsPanel userId={profile.id} isOwner={isOwner} permissions={permissions} snapshot={snapshot} usage={usage} />
          ) : tab === 'import' ? (
            <ImportPanel ownerId={ownerId} jobs={snapshot?.imports ?? null} loading={busy} errorText={t('detail.retry')} onRefresh={() => void load()} />
          ) : snapshot ? (
            <HomePanel snapshot={snapshot} ownerId={ownerId} isOwner={isOwner} usage={usage} onRefresh={() => void load()} />
          ) : (
            <SkeletonCard rows={5} />
          )}
        </div>
      </div>
    </DashboardLayout>
  );
}
