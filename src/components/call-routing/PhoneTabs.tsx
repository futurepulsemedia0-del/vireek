import { NavLink } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { usePhoneFlagshipT } from '@/i18n/phoneFlagshipNamespace';

/** Links the phone screens that already exist, so they read as one area. */
export function PhoneTabs() {
  const { isOwner, permissions } = useAuth();
  const { t: tr } = usePhoneFlagshipT();
  const tabs = [
    { to: '/dashboard/call-routing', label: tr('tabs.flow'), show: true },
    { to: '/dashboard/phone-numbers', label: tr('tabs.numbers'), show: true },
    { to: '/dashboard/power-dialer', label: tr('tabs.outbound'), show: isOwner || Boolean(permissions?.can_view_all_jobs) },
    { to: '/dashboard/on-call', label: tr('tabs.oncall'), show: true },
    { to: '/dashboard/compliance', label: tr('tabs.compliance'), show: true },
  ];
  return (
    <nav aria-label={tr('tabs.label')} className="mb-4 flex gap-1 overflow-x-auto border-b border-border pb-2">
      {tabs.filter((t) => t.show).map((t) => (
        <NavLink
          key={t.to}
          to={t.to}
          end
          className={({ isActive }) =>
            `focus-ring whitespace-nowrap rounded-control px-3 py-1.5 text-sm font-medium ${isActive ? 'bg-bg-tertiary text-text-primary' : 'text-text-secondary hover:text-text-primary'}`
          }
        >
          {t.label}
        </NavLink>
      ))}
    </nav>
  );
}
