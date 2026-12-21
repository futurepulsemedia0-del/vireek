import { NavLink } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';

/** Links the knowledge screens that already exist, so they read as one area. */
export function KnowledgeTabs() {
  const { isOwner, permissions } = useAuth();
  const tabs = [
    { to: '/dashboard/playbook-library', label: 'Library', show: isOwner || permissions.can_edit_business_profile },
    { to: '/dashboard/knowledge-capture', label: 'Capture', show: true },
    { to: '/dashboard/org-memory', label: 'Memory', show: true },
    { to: '/dashboard/constitution', label: 'Constitution', show: true },
    { to: '/dashboard/experiments', label: 'Experiments', show: isOwner || permissions.can_view_billing },
  ];
  return (
    <nav aria-label="Playbooks and knowledge" className="mb-4 flex gap-1 overflow-x-auto border-b border-border pb-2">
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
