import { Link } from 'react-router-dom';
import { ArrowRight, BadgeCheck, IdCard, Landmark, Layers } from 'lucide-react';
import { DashboardLayout } from '@/components/DashboardNav';

const ITEMS = [
  { to: '/dashboard/trust-passport', icon: IdCard, title: 'Technician passport', text: 'Credentials and job record for each technician.' },
  { to: '/dashboard/trust-layer', icon: Layers, title: 'Job trust layer', text: 'What customers can see and verify about a job.' },
  { to: '/dashboard/trust-bank', icon: Landmark, title: 'Customer trust', text: 'Trust history and events for each customer.' },
  { to: '/dashboard/trust-pack', icon: BadgeCheck, title: 'Trust pack', text: 'Security and data documents for your account.' },
];

export function TrustHubPage() {
  return (
    <DashboardLayout activeLabel="Trust Hub">
      <div className="mx-auto max-w-4xl space-y-6">
        <h1 className="font-display text-3xl text-text-primary">Trust Hub</h1>
        <ul className="grid gap-4 sm:grid-cols-2">
          {ITEMS.map(({ to, icon: Icon, title, text }) => (
            <li key={to}>
              <Link to={to} className="focus-ring flex h-full flex-col gap-2 rounded-2xl border border-border bg-bg-secondary p-5">
                <Icon aria-hidden className="h-5 w-5 text-accent" />
                <span className="flex items-center gap-2 font-semibold text-text-primary">
                  {title}
                  <ArrowRight aria-hidden className="h-4 w-4 rtl:rotate-180" />
                </span>
                <span className="text-sm text-text-secondary">{text}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </DashboardLayout>
  );
}
