/**
 * Consumer protection — /dashboard/consumer-protection
 * One view over right-to-cancel windows, guarantee claims, outcome guarantees, payment holds and plan terms.
 */
import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { DashboardLayout } from '@/components/DashboardNav';
import { EmptyState } from '@/components/EmptyState';
import { SarahOrb } from '@/components/sarah/SarahOrb';
import { AssuranceTab } from '@/components/consumer-protection/AssuranceTab';
import { LedgerTab } from '@/components/consumer-protection/LedgerTab';
import { LockTab } from '@/components/consumer-protection/LockTab';
import { TrustPackTab } from '@/components/consumer-protection/TrustPackTab';
import { Pending, useLoad } from '@/components/consumer-protection/shared';
import { useAuth } from '@/contexts/AuthContext';
import { useFeatureFlag } from '@/hooks/useFeatureFlag';
import { useConsumerProtectionT } from '@/i18n/consumerProtectionNamespace';
import { buildLockRows, fetchBusinessName, fetchCustomers, fetchJobs } from '@/lib/consumerProtection';
import { PP_FLAG } from '@/lib/paymentProtection';
import { canManageRescission, listWindows } from '@/lib/rescission';

const TABS = ['lock', 'ledger', 'assure', 'pack'] as const;
type Tab = (typeof TABS)[number];

async function loadWorkspace() {
  const windows = await listWindows();
  const [jobs, customers] = await Promise.all([fetchJobs(windows.map((w) => w.job_id)), fetchCustomers(windows.map((w) => w.customer_id))]);
  return { windows, rows: buildLockRows(windows, jobs, customers) };
}

export function ConsumerProtectionPage() {
  const { t } = useConsumerProtectionT();
  const { isOwner, permissions, user, teamMember } = useAuth();
  const allowed = canManageRescission(isOwner, permissions);
  const canBilling = isOwner || permissions.can_view_billing === true;
  const paymentsEnabled = useFeatureFlag(PP_FLAG);
  const ownerId = isOwner ? user?.id : teamMember?.account_owner_id;
  const [params, setParams] = useSearchParams();
  const tab: Tab = TABS.find((x) => x === params.get('tab')) ?? 'lock';

  const workspace = useLoad(loadWorkspace, allowed);
  const loadName = useCallback(() => (ownerId ? fetchBusinessName(ownerId) : Promise.resolve(null)), [ownerId]);
  const business = useLoad(loadName, allowed);

  if (!allowed) {
    return (
      <DashboardLayout activeLabel="Consumer protection">
        <EmptyState icon={ShieldAlert} variant="no-permission" title={t('lock.noPerm')} />
      </DashboardLayout>
    );
  }
  const data = workspace.data;

  return (
    <DashboardLayout activeLabel="Consumer protection">
      <div className="mx-auto w-full max-w-6xl space-y-5">
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-text-primary print:hidden">
          <SarahOrb size={28} decorative />{t('title')}
        </h1>
        <nav aria-label={t('tabs.label')} className="flex gap-1 overflow-x-auto border-b border-border print:hidden">
          {TABS.map((x) => (
            <button key={x} type="button" aria-current={tab === x ? 'page' : undefined} onClick={() => setParams({ tab: x })}
              className={`focus-ring min-h-11 whitespace-nowrap border-b-2 px-3 text-sm font-medium ${tab === x ? 'border-accent text-accent' : 'border-transparent text-text-secondary'}`}>
              {t(`tabs.${x}`)}
            </button>
          ))}
        </nav>
        {tab === 'assure' ? <AssuranceTab canBilling={canBilling} paymentsEnabled={paymentsEnabled} />
          : tab === 'pack' ? <TrustPackTab businessName={business.data} paymentsEnabled={paymentsEnabled} />
            : !data ? <Pending failed={workspace.failed} onRetry={workspace.reload} />
              : tab === 'ledger' ? <LedgerTab windows={data.windows} rows={data.rows} canBilling={canBilling} />
                : <LockTab rows={data.rows} canManage={allowed} businessName={business.data} onChanged={workspace.reload} />}
        <p className="text-xs text-text-secondary print:hidden">{t('legal')}</p>
      </div>
    </DashboardLayout>
  );
}
