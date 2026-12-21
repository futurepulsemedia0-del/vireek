import { NavLink, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

const TABS = [
  ['/dashboard/reports', 'Library', 'کتابخانه'],
  ['/dashboard/reports/builder', 'Builder', 'گزارش‌ساز'],
  ['/dashboard/reports/metrics', 'Data catalog', 'فهرست داده‌ها'],
  ['/dashboard/reports/scheduled', 'Scheduled', 'زمان‌بندی‌شده'],
  ['/dashboard/reports/executive', 'Executive', 'مدیریتی'],
  ['/dashboard/profitability', 'Profitability', 'سودآوری'],
  ['/dashboard/insights', 'Insights', 'بینش‌ها'],
  ['/dashboard/bi-export', 'Export and BI', 'خروجی و BI'],
  ['/dashboard/goals', 'Goals', 'هدف‌ها'],
] as const;

/** Shared section tabs. Renders nothing outside the reports area. */
export function ReportsHubNav() {
  const { pathname } = useLocation();
  const { i18n } = useTranslation();
  const fa = i18n.language.startsWith('fa');
  if (!TABS.some(([to]) => to === pathname.replace(/\/$/, ''))) return null;
  return (
    <nav aria-label={fa ? 'گزارش‌ها و بینش‌ها' : 'Reports and insights'} className="no-print mb-6 overflow-x-auto border-b border-border">
      <ul className="flex min-w-max gap-1">
        {TABS.map(([to, en, faLabel]) => (
          <li key={to}>
            <NavLink to={to} end
              className={({ isActive }) => `focus-ring inline-flex min-h-11 items-center border-b-2 px-3 text-sm font-medium ${
                isActive ? 'border-accent text-text-primary' : 'border-transparent text-text-secondary hover:text-text-primary'}`}>
              {fa ? faLabel : en}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
