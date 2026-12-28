import { NavLink } from 'react-router-dom';

const TABS = [
  ['/dashboard/dispatch', 'Board'],
  ['/dashboard/calendar', 'Calendar'],
  ['/dashboard/live-map', 'Live map'],
  ['/dashboard/assignment-rules', 'Rules'],
  ['/dashboard/technician-capacity', 'Capacity'],
  ['/dashboard/calendar-feeds', 'Feeds'],
  ['/dashboard/wallboard', 'Wallboard'],
] as const;

/** Shared navigation between the scheduling pages. Each page keeps its own permission checks. */
export function DispatchTabs() {
  return (
    <nav aria-label="Schedule and dispatch" className="mb-4 flex gap-1 overflow-x-auto border-b border-border">
      {TABS.map(([to, label]) => (
        <NavLink
          key={to}
          to={to}
          className={({ isActive }) =>
            `focus-ring shrink-0 border-b-2 px-3 py-2 text-sm font-medium ${
              isActive ? 'border-accent text-accent' : 'border-transparent text-text-secondary hover:text-text-primary'
            }`
          }
        >
          {label}
        </NavLink>
      ))}
    </nav>
  );
}
