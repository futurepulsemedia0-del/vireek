import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Header } from '@/components/Header';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { HealthBadge } from '@/components/staff/HealthBadge';
import { ImpersonateDialog } from '@/components/staff/ImpersonateDialog';
import { StaffAuditLog } from '@/components/staff/StaffAuditLog';
import { FlagsTab } from '@/components/staff/console/FlagsTab';
import { BillingTab, CasesTab, HealthTab } from '@/components/staff/console/TenantTabs';
import { useConsoleStrings } from '@/components/staff/console/strings';
import { Loaded, useLoad } from '@/components/staff/console/useLoad';
import { fetchAccountOverview, filterAndSortRows, type AccountOverview, type StaffAccount } from '@/lib/staffCustomers';

const TABS = ['health', 'flags', 'billing', 'cases', 'audit'] as const;
type Tab = (typeof TABS)[number];
const LIST_SIZE = 8;

function useOnline(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  return online;
}

/** Staff pages must never be indexed. */
function useNoIndex() {
  useEffect(() => {
    const el = document.createElement('meta');
    el.name = 'robots';
    el.content = 'noindex, nofollow';
    document.head.appendChild(el);
    return () => el.remove();
  }, []);
}

function Console({ overview }: { overview: AccountOverview }) {
  const s = useConsoleStrings();
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState('');
  const [impersonating, setImpersonating] = useState(false);
  const searchBox = useRef<HTMLDivElement>(null);

  const { accounts } = overview;
  const names = useMemo(() => new Map(accounts.map((a) => [a.id, a.companyName || a.email])), [accounts]);
  const list = useMemo(
    () => (filterAndSortRows(accounts, { search: query, band: 'all', sort: 'attention' }) as StaffAccount[]).slice(0, LIST_SIZE),
    [accounts, query],
  );
  // Selection and tab live in the URL so a view can be shared and reloaded.
  const account = accounts.find((a) => a.id === params.get('account')) ?? list[0] ?? null;
  const tab: Tab = TABS.find((t) => t === params.get('tab')) ?? 'health';
  const go = (patch: Record<string, string>) => setParams({ ...Object.fromEntries(params), ...patch }, { replace: true });

  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.key !== '/' || e.ctrlKey || e.metaKey || el.isContentEditable || /INPUT|TEXTAREA|SELECT/.test(el.tagName)) return;
      e.preventDefault();
      searchBox.current?.querySelector('input')?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const onTabKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const forward = (e.key === 'ArrowRight') !== (document.documentElement.dir === 'rtl');
    const next = TABS[(TABS.indexOf(tab) + (forward ? 1 : TABS.length - 1)) % TABS.length];
    go({ tab: next });
    e.currentTarget.querySelector<HTMLButtonElement>(`#console-tab-${next}`)?.focus();
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
      <Card className="h-fit space-y-3 p-3 hover:translate-y-0">
        <div ref={searchBox}>
          <Input label={s.search} type="search" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <h2 className="text-sm font-semibold">{query.trim() ? s.results : s.atRisk}</h2>
        {list.length === 0 && <p className="text-sm text-text-secondary">{s.noMatch}</p>}
        <ul className="divide-y divide-border">
          {list.map((a) => (
            <li key={a.id}>
              <button type="button" aria-current={a.id === account?.id ? 'true' : undefined} onClick={() => go({ account: a.id })} className={`focus-ring flex min-h-[44px] w-full items-center justify-between gap-2 rounded-control px-2 py-2 text-start text-sm ${a.id === account?.id ? 'bg-accent/10' : 'hover:bg-bg-tertiary'}`}>
                <bdi className="min-w-0 truncate font-medium">{a.companyName || a.email}</bdi>
                <HealthBadge band={a.health.band} score={a.health.score} />
              </button>
            </li>
          ))}
        </ul>
        {overview.truncated && <p className="text-xs text-text-secondary">{s.truncated}</p>}
      </Card>

      <Card className="min-w-0 space-y-4 p-4 hover:translate-y-0">
        {account ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="truncate text-lg font-bold"><bdi>{account.companyName || account.email}</bdi></h2>
              <p className="truncate font-mono text-xs text-text-secondary" dir="ltr">{account.id}</p>
            </div>
            <Button type="button" size="sm" disabled={account.isStaff} disabledReason={account.isStaff ? s.staffTarget : undefined} onClick={() => setImpersonating(true)}>{s.impersonate}</Button>
          </div>
        ) : <p className="text-sm text-text-secondary">{s.pick}</p>}

        <div role="tablist" aria-label={s.title} onKeyDown={onTabKey} className="flex gap-1 overflow-x-auto border-b border-border">
          {TABS.map((t) => (
            <button key={t} id={`console-tab-${t}`} type="button" role="tab" aria-selected={tab === t} aria-controls="console-panel" tabIndex={tab === t ? 0 : -1} onClick={() => go({ tab: t })} className={`focus-ring min-h-[44px] whitespace-nowrap rounded-t-control px-4 text-sm ${tab === t ? 'bg-accent/10 font-semibold text-accent' : 'text-text-secondary'}`}>
              {s[t]}
            </button>
          ))}
        </div>

        {/* Keyed by account so no form or response can leak from one tenant to the next. */}
        <div id="console-panel" role="tabpanel" aria-labelledby={`console-tab-${tab}`} key={`${account?.id}-${tab}`}>
          {tab === 'flags' ? <FlagsTab /> : tab === 'audit' ? <StaffAuditLog accountNames={names} /> : !account ? null
            : tab === 'health' ? <HealthTab account={account} />
            : tab === 'billing' ? <BillingTab account={account} />
            : <CasesTab accountId={account.id} />}
        </div>
      </Card>

      {account && <ImpersonateDialog open={impersonating} accountId={account.id} accountLabel={`${account.companyName || account.email} · ${account.email}`} onClose={() => setImpersonating(false)} />}
    </div>
  );
}

export function StaffConsolePage() {
  const s = useConsoleStrings();
  const online = useOnline();
  const overview = useLoad(fetchAccountOverview);
  useNoIndex();
  return (
    <>
      <Header />
      <main className="min-h-screen bg-bg-primary px-4 pb-20 pt-28 text-text-primary sm:px-6">
        <div className="mx-auto max-w-[1500px] space-y-4">
          <h1 className="text-2xl font-bold tracking-tight">{s.title}</h1>
          {!online && <p role="status" className="rounded-control bg-warning-subtle p-3 text-sm">{s.offline}</p>}
          <Loaded result={overview}>{(data) => <Console overview={data} />}</Loaded>
        </div>
      </main>
    </>
  );
}
