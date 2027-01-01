import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Activity, BookOpen, LifeBuoy, Search, Sparkles } from 'lucide-react';
import { DashboardLayout } from '@/components/DashboardNav';
import { HELP_ARTICLES, searchHelpArticles } from '@/lib/helpArticles';
import { helpUrl } from '@/lib/helpUrl';
import { getSupportStatus } from '@/lib/supportHours';

const ACTIONS = [
  { to: '/dashboard/support', icon: LifeBuoy, title: 'Support tickets', text: 'Send a request and follow the replies.' },
  { to: '/dashboard/help', icon: BookOpen, title: 'Guides and videos', text: 'Step-by-step help for your dashboard.' },
  { to: '/status', icon: Activity, title: 'System status', text: 'Check for a current incident.' },
  { to: '/dashboard/whats-new', icon: Sparkles, title: 'What’s new', text: 'Recent changes to Vireek.' },
];

const card = 'focus-ring rounded-2xl border border-border bg-bg-secondary p-5';

export function SupportHubPage() {
  const [query, setQuery] = useState('');
  const status = getSupportStatus();
  const q = query.trim();
  const results = useMemo(() => (q ? searchHelpArticles(q) : HELP_ARTICLES.slice(0, 6)), [q]);

  return (
    <DashboardLayout activeLabel="Help">
      <div className="mx-auto max-w-4xl space-y-8">
        <header className="space-y-2">
          <h1 className="font-display text-3xl text-text-primary">How can we help?</h1>
          <p className="flex items-center gap-2 text-sm text-text-secondary">
            <span aria-hidden className={`h-2 w-2 rounded-full ${status.online ? 'bg-success' : 'bg-border'}`} />
            {status.label}
          </p>
        </header>

        <label className="relative block">
          <span className="sr-only">Search help articles</span>
          <Search aria-hidden className="absolute start-4 top-1/2 h-4 w-4 -translate-y-1/2 text-text-secondary" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search help articles"
            className="focus-ring min-h-12 w-full rounded-xl border border-border bg-bg-secondary pe-4 ps-11 text-text-primary"
          />
        </label>

        <section aria-labelledby="articles-h">
          <h2 id="articles-h" className="mb-3 font-semibold text-text-primary">{q ? 'Search results' : 'Start here'}</h2>
          {results.length === 0 ? (
            <p className="text-text-secondary">
              No article matches. <Link to="/dashboard/support" className="focus-ring font-semibold underline">Open a ticket</Link>.
            </p>
          ) : (
            <ul className="divide-y divide-border rounded-2xl border border-border bg-bg-secondary">
              {results.map((a) => (
                <li key={a.slug}>
                  <a href={helpUrl(`/help/${a.slug}`)} className="focus-ring block p-4">
                    <span className="font-medium text-text-primary">{a.title}</span>
                    <span className="mt-1 block text-sm text-text-secondary">{a.excerpt}</span>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </section>

        <ul className="grid gap-4 sm:grid-cols-2">
          {ACTIONS.map(({ to, icon: Icon, title, text }) => (
            <li key={to}>
              <Link to={to} className={`${card} flex h-full flex-col gap-2`}>
                <Icon aria-hidden className="h-5 w-5 text-accent" />
                <span className="font-semibold text-text-primary">{title}</span>
                <span className="text-sm text-text-secondary">{text}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </DashboardLayout>
  );
}
