import { useTranslation } from 'react-i18next';
import { OverviewPage as DashboardPage } from '@/pages/OverviewPage';
import { GettingStartedCard } from '@/components/GettingStartedCard';
import { TodayHome } from '@/components/today/TodayHome';
import { Button } from '@/components/ui/Button';
import { useSimpleMode } from '@/hooks/useSimpleMode';

/**
 * /dashboard. New owners get the lean view (setup progress + Today: calls, bookings, recovered money, what needs
 * attention). Everyone else, and anyone who chooses "Show all features", gets the full dashboard unchanged.
 */
export function DashboardHome() {
  const { active, setShowEverything } = useSimpleMode();
  const { t } = useTranslation('dashboard');
  if (!active) return <DashboardPage />;
  // A plain <div>: the dashboard shell already provides <main> and the page padding.
  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-page-title text-text-primary">{t('home.today.title', { defaultValue: 'Today' })}</h1>
          <p className="mt-1 text-sm text-text-secondary">
            {t('home.today.subtitle', { defaultValue: 'What your receptionist did today, and what needs you.' })}
          </p>
        </div>
        <Button variant="secondary" size="sm" onClick={() => setShowEverything(true)}>
          {t('nav.simple.show', { defaultValue: 'Show all features' })}
        </Button>
      </header>
      <GettingStartedCard />
      <TodayHome />
    </div>
  );
}
