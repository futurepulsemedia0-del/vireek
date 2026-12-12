/** Staff call QA - /dashboard/staff-call-qa. Access to data is enforced by RLS, not by this page. */
import { DashboardLayout } from '@/components/DashboardNav';
import { CsrQaPanel } from '@/components/csr-qa/CsrQaPanel';
import { useAutopilotT } from '@/i18n/autopilotNamespace';

export function StaffCallQaPage() {
  const { t } = useAutopilotT();
  return (
    <DashboardLayout activeLabel="Staff Call QA">
      <div className="mx-auto max-w-4xl space-y-4 p-4 sm:p-6">
        <h1 className="text-2xl font-semibold text-text-primary">{t('tabs.qa')}</h1>
        <CsrQaPanel />
      </div>
    </DashboardLayout>
  );
}
