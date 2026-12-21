import { NavLink } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';

/** Links the phone screens that already exist, so they read as one area. */
export function PhoneTabs() {
  const { isOwner, permissions } = useAuth();
  const tabs = [
    { to: '/dashboard/call-routing', label: 'Call flow', show: true },
    { to: '/dashboard/phone-numbers', label: 'Numbers', show: true },
    { to: '/dashboard/power-dialer', label: 'Outbound', show: isOwner || permissions.can_view_all_jobs },
    { to: '/dashboard/on-call', label: 'On-call', show: true },
    { to: '/dashboard/compliance', label: 'Compliance', show: true },
  ];
  return (
    <nav aria-label="Phone and routing" className="mb-4 flex gap-1 overflow-x-auto border-b border-border pb-2">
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
