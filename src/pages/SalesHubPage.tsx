import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { DashboardLayout } from '@/components/DashboardNav';
import { SalesLossPanel } from '@/components/sales/SalesLossPanel';
import { FollowUpDraft } from '@/components/sales/FollowUpDraft';
import { LedgerBuilder } from '@/components/sales/LedgerBuilder';
import { PriceMarginPanel } from '@/components/sales/PriceMarginPanel';
import { RenewalsPanel } from '@/components/sales/RenewalsPanel';
import { TakeoffsPanel } from '@/components/sales/TakeoffsPanel';
import { MarginRulesPanel } from '@/components/sales/MarginRulesPanel';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { supabase, type Lead } from '@/lib/supabase';
import { formatMoney } from '@/lib/regional';

const PAGE = 25;
const LIMIT = 500;
const SECTIONS = [
  ['Quote builder', '/dashboard/quotes?new=1'],
  ['Price book', '/dashboard/price-book'],
  ['Memberships', '/dashboard/memberships'],
  ['Takeoff', '/dashboard/takeoff'],
  ['Margin rules', '/dashboard/margin-guardrails'],
] as const;
const FILTERS = [['all', 'All'], ['quoted', 'Open'], ['won', 'Won'], ['lost', 'Lost']] as const;
type Filter = (typeof FILTERS)[number][0];

const card = 'rounded-xl border border-border bg-bg-primary p-4';
const chip = 'focus-ring rounded-xl border border-border px-3 py-1.5 text-sm';

const daysSince = (d: string) => Math.floor((Date.now() - new Date(d).getTime()) / 86400000);
const quietDays = (l: Lead) => daysSince(l.last_follow_up_at ?? l.quote_sent_at ?? l.created_at);

export function SalesHubPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [leads, setLeads] = useState<Lead[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [filter, setFilter] = useState<Filter>('all');
  const [search, setSearch] = useState('');
  const [shown, setShown] = useState(PAGE);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    const { data, error } = await supabase
      .from('leads')
      .select('*')
      .eq('user_id', user.id)
      .in('stage', ['quoted', 'won', 'lost'])
      .order('created_at', { ascending: false })
      .limit(LIMIT);
    if (error) {
      setState('error');
      return;
    }
    setLeads((data as Lead[]) ?? []);
    setState('ready');
  }, [user]);

  useEffect(() => {
    void load();
  }, [load]);

  const view = useMemo(() => {
    const open = leads.filter((l) => l.stage === 'quoted');
    const won = leads.filter((l) => l.stage === 'won').length;
    const decided = leads.length - open.length;
    const queue = open.filter((l) => quietDays(l) >= 3).sort((a, b) => quietDays(b) - quietDays(a));
    const q = search.trim().toLowerCase();
    return {
      open,
      won,
      decided,
      queue,
      openValue: open.reduce((s, l) => s + (l.quote_amount ?? 0), 0),
      rows: leads.filter(
        (l) =>
          (filter === 'all' || l.stage === filter) &&
          (!q || `${l.name} ${l.service_interested ?? ''}`.toLowerCase().includes(q)),
      ),
      quiet: [
        ['No follow-up yet', queue.filter((l) => !l.follow_up_count).length],
        ['1–2 follow-ups', queue.filter((l) => l.follow_up_count >= 1 && l.follow_up_count <= 2).length],
        ['3 or more follow-ups', queue.filter((l) => l.follow_up_count >= 3).length],
      ] as const,
    };
  }, [leads, filter, search]);

  const logFollowUp = async (lead: Lead) => {
    if (!user) return;
    setBusy(lead.id);
    // Matching the old count stops a second tab from logging the same follow-up twice.
    const { data, error } = await supabase
      .from('leads')
      .update({ follow_up_count: (lead.follow_up_count ?? 0) + 1, last_follow_up_at: new Date().toISOString() })
      .eq('id', lead.id)
      .eq('user_id', user.id)
      .eq('follow_up_count', lead.follow_up_count ?? 0)
      .select('id');
    if (error) toast('Could not log follow-up', 'error');
    else if (!data?.length) toast('This quote changed. List refreshed.', 'error');
    else toast('Follow-up logged', 'success');
    await load();
    setBusy(null);
  };

  const kpis = [
    ['Close rate', view.decided ? `${Math.round((view.won / view.decided) * 100)}%` : '—', `${view.won} won of ${view.decided} decided`],
    ['Open quote value', formatMoney(view.openValue), `${view.open.length} open quotes`],
    ['Average open quote', view.open.length ? formatMoney(view.openValue / view.open.length) : '—', 'Open quotes only'],
    ['Need follow-up', String(view.queue.length), 'Quiet for 3 days or more'],
  ];

  return (
    <DashboardLayout activeLabel="Sales">
      <div className="mx-auto max-w-7xl space-y-6 text-text-primary">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-semibold">Sales</h1>
          <nav aria-label="Sales sections" className="flex flex-wrap gap-2">
            {SECTIONS.map(([label, to]) => (
              <Link key={to} to={to} className={chip}>{label}</Link>
            ))}
          </nav>
        </header>

        {user && <LedgerBuilder userId={user.id} />}
        <PriceMarginPanel />
        <RenewalsPanel />
        <TakeoffsPanel />
        {user && <MarginRulesPanel userId={user.id} />}

        {state === 'loading' && <p role="status" className="text-text-secondary">Loading quotes…</p>}
        {state === 'error' && (
          <div role="alert" className={card}>
            Failed to load quotes. <button type="button" className={chip} onClick={() => void load()}>Retry</button>
          </div>
        )}

        {state === 'ready' && (
          <>
            <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {kpis.map(([label, value, sub]) => (
                <div key={label} className={card}>
                  <p className="text-xs text-text-secondary">{label}</p>
                  <p className="text-2xl font-semibold tabular-nums">{value}</p>
                  <p className="text-xs text-text-secondary">{sub}</p>
                </div>
              ))}
            </section>
            {leads.length === LIMIT && <p className="text-xs text-text-secondary">Figures cover the newest {LIMIT} quotes.</p>}

            <div className="grid gap-6 lg:grid-cols-3">
              <section className={`${card} min-w-0 lg:col-span-2`}>
                <div className="mb-3 flex flex-wrap gap-2">
                  {FILTERS.map(([key, label]) => (
                    <button key={key} type="button" aria-pressed={filter === key} className={`${chip} ${filter === key ? 'bg-bg-secondary font-semibold' : ''}`} onClick={() => { setFilter(key); setShown(PAGE); }}>
                      {label}
                    </button>
                  ))}
                  <input aria-label="Search quotes" placeholder="Search customer or service" value={search} onChange={(e) => { setSearch(e.target.value); setShown(PAGE); }} className={`${chip} min-w-0 flex-1 bg-bg-primary`} />
                </div>
                {view.rows.length === 0 ? (
                  <p className="py-6 text-center text-sm text-text-secondary">No quotes to show.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="text-left text-text-secondary">
                          {['Customer', 'Service', 'Status', 'Total', 'Created'].map((h) => <th key={h} scope="col" className="py-2 pr-3 font-medium">{h}</th>)}
                        </tr>
                      </thead>
                      <tbody>
                        {view.rows.slice(0, shown).map((l) => (
                          <tr key={l.id} className="border-t border-border">
                            <td className="py-2 pr-3">{l.name}</td>
                            <td className="py-2 pr-3">{l.service_interested ?? '—'}</td>
                            <td className="py-2 pr-3">{FILTERS.find(([k]) => k === l.stage)?.[1]}</td>
                            <td className="py-2 pr-3 tabular-nums">{formatMoney(l.quote_amount)}</td>
                            <td className="py-2">{new Date(l.created_at).toLocaleDateString()}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                {view.rows.length > shown && <button type="button" className={`${chip} mt-3`} onClick={() => setShown(shown + PAGE)}>Show more</button>}
              </section>

              <aside className="space-y-6">
                {user && <SalesLossPanel leads={leads} userId={user.id} onSaved={load} />}
                <section className={card}>
                  <h2 className="mb-3 font-semibold">Why quotes went quiet</h2>
                  {view.quiet.map(([label, n]) => (
                    <div key={label} className="mb-2 text-sm">
                      <div className="flex justify-between"><span>{label}</span><span className="tabular-nums">{n}</span></div>
                      <div className="h-2 rounded bg-bg-secondary"><div className="h-2 rounded bg-current opacity-60" style={{ width: `${view.queue.length ? (n / view.queue.length) * 100 : 0}%` }} /></div>
                    </div>
                  ))}
                </section>
                <section className={card}>
                  <h2 className="mb-3 font-semibold">Follow-up queue</h2>
                  {view.queue.length === 0 && <p className="text-sm text-text-secondary">Nothing is waiting.</p>}
                  {view.queue.slice(0, 10).map((l) => (
                    <div key={l.id} className="flex items-center justify-between gap-3 border-t border-border py-2 text-sm">
                      <div className="min-w-0">
                        <p className="truncate">{l.name}</p>
                        <p className="text-xs text-text-secondary">Quiet {quietDays(l)} days</p>
                        <FollowUpDraft lead={l} />
                      </div>
                      <button type="button" disabled={busy !== null} className={`${chip} disabled:opacity-50`} onClick={() => void logFollowUp(l)}>Log follow-up</button>
                    </div>
                  ))}
                </section>
              </aside>
            </div>
          </>
        )}
      </div>
    </DashboardLayout>
  );
}
