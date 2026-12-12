// /staff/partner-programmes — staff overview of the partner programme: one place to reach each partner console (Vireek employees only).
// This page reads and writes no data of its own; every link opens an existing staff page that does its own is_vireek_staff() checks.
// English-only like its siblings /staff/partner-commissions, /staff/partner-payouts and /staff/partner-tiers (internal console).
import { Link } from 'react-router-dom';
import { BadgeCheck, FileText, Handshake, Layers, Wallet } from 'lucide-react';
import { Header } from '@/components/Header';
import { useSEO } from '@/lib/seo';

function SEO() {
  useSEO({
    title: 'Partner programmes — Staff',
    description: 'Internal: overview of the partner programme consoles.',
    canonical: 'https://vireek.com/staff/partner-programmes',
  });
  return null;
}

const SECTIONS = [
  {
    to: '/staff/partners',
    title: 'Applications',
    text: 'Review and decide partner applications.',
    Icon: Handshake,
  },
  {
    to: '/staff/partner-tiers',
    title: 'Tiers',
    text: 'Tier definitions, tier change requests and staff-proposed changes.',
    Icon: Layers,
  },
  {
    to: '/staff/partner-commissions',
    title: 'Commissions',
    text: 'Commission records and the partners behind them.',
    Icon: BadgeCheck,
  },
  {
    to: '/staff/partner-payouts',
    title: 'Payouts',
    text: 'Partner payouts and their status.',
    Icon: Wallet,
  },
  {
    to: '/staff/design-partners',
    title: 'Design partners',
    text: 'Design partner programme and its grants.',
    Icon: FileText,
  },
] as const;

export function StaffPartnerProgrammesPage() {
  return (
    <>
      <SEO />
      <Header />
      <main className="min-h-screen bg-bg-primary px-4 pb-20 pt-28 sm:px-6">
        <div className="mx-auto max-w-6xl">
          <div className="flex items-center gap-2">
            <Handshake className="text-accent" size={22} aria-hidden="true" />
            <h1 className="text-2xl font-bold tracking-tight text-text-primary">Partner programmes</h1>
          </div>
          <p className="mt-1 max-w-2xl text-sm text-text-secondary">
            Shortcuts to every partner console. Each page keeps its own rules and audit trail.
          </p>

          <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {SECTIONS.map(({ to, title, text, Icon }) => (
              <li key={to}>
                <Link
                  to={to}
                  className="focus-ring flex h-full flex-col rounded-xl border border-border bg-bg-secondary p-4 hover:bg-bg-tertiary"
                >
                  <span className="flex items-center gap-2 font-semibold text-text-primary">
                    <Icon size={18} className="text-accent" aria-hidden="true" />
                    {title}
                  </span>
                  <span className="mt-2 text-sm text-text-secondary">{text}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </main>
    </>
  );
}
