import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { DashboardLayout } from '@/components/DashboardNav';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';
import { gatherSupplierIntelligenceInput } from '@/lib/supplierIntelligenceApi';
import { analyzeSuppliers, buildSupplierContext, type SupplyOutlookRow } from '@/lib/supplierIntelligence';
import { PartsSplit } from '@/components/supply/PartsSplit';
import { loadAuditData } from '@/lib/supplierAudit/api';
import { fetchOemGraphFleet } from '@/lib/oemGraphApi';
import { createPurchaseRequest } from '@/lib/procurement';
import { programSpendSummary } from '@/lib/supplierAudit/engine';

const TABS = ['parts', 'suppliers', 'rebates', 'risk', 'oem', 'fleet'] as const;
type Tab = (typeof TABS)[number];
type Row = { id: string; cells: ReactNode[]; search: string };
type View = { head: string[]; rows: Row[]; to: string; note?: string; kpis?: [string, string][]; picks?: Pick[]; parts?: SupplyOutlookRow[]; extra?: { title: string; head: string[]; rows: Row[] } };
type Pick = { partId: string; part: string; supplier: string; price: string; qty: number; prices: number[] };

const usd = (cents: number | null | undefined, currency = 'USD') =>
  cents == null ? '—' : new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(cents / 100);
const pct = (v: number | null) => (v == null ? '—' : `${Math.round(v * 100)}%`);
const row = (id: string, ...cells: ReactNode[]): Row => ({ id, cells, search: cells.join(' ').toLowerCase() });

async function loadView(tab: Tab, T: (en: string, fa: string) => string): Promise<View> {
  if (tab === 'parts' || tab === 'suppliers' || tab === 'risk') {
    const { input, warnings } = await gatherSupplierIntelligenceInput();
    const r = analyzeSuppliers(buildSupplierContext(input));
    const s = r.summary;
    const note = warnings.length ? `${T('Not loaded', 'بارگذاری نشد')}: ${warnings.join(', ')}` : undefined;
    const kpis: [string, string][] = [
      [T('Spend, 12 months', 'خرید ۱۲ ماه'), usd(s.totalSpend12mCents)],
      [T('On-time rate', 'تحویل به‌موقع'), pct(s.weightedOnTimeRate)],
      [T('Parts to order now', 'قطعه برای سفارش فوری'), String(s.partsToOrderNow)],
      [T('Savings opportunity', 'امکان صرفه‌جویی'), usd(s.savingsOpportunityCents)],
    ];
    if (tab === 'suppliers') {
      return {
        note, kpis, to: '/dashboard/supplier-intelligence',
        head: [T('Rank', 'رتبه'), T('Supplier', 'تأمین‌کننده'), T('Score', 'امتیاز'), T('On time', 'به‌موقع'), T('Spend 12m', 'خرید ۱۲ ماه'), T('Risk', 'ریسک')],
        rows: [...r.profiles]
          .sort((a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity))
          .map((p) => row(p.key, p.rank ?? '—', p.name, p.composite == null ? '—' : Math.round(p.composite), pct(p.onTimeRate), usd(p.spend12mCents), p.risk.level)),
      };
    }
    // Sarah: urgent parts with a priced supplier. Parts with an open request have another status, so they are not offered twice.
    const picks = tab !== 'parts' ? undefined : r.outlook
      .filter((o) => o.status === 'order_now' && o.primary && o.recommendedQty > 0)
      .slice(0, 3)
      .map((o) => ({
        partId: o.partId, part: o.partName, supplier: o.primary!.name, price: usd(o.primary!.unitPriceCents), qty: o.recommendedQty,
        prices: input.priceHistory.filter((h) => h.part_id === o.partId)
          .sort((a, b) => a.observed_at.localeCompare(b.observed_at)).map((h) => h.unit_price_cents),
      }));
    const list = tab === 'risk' ? r.outlook.filter((o) => o.status === 'order_now' || o.status === 'watch') : r.outlook;
    return {
      parts: tab === 'parts' ? r.outlook : undefined,
      note, kpis, picks, to: tab === 'risk' ? '/dashboard/supplier-intelligence' : '/dashboard/parts-intelligence',
      head: [T('Part', 'قطعه'), T('Available', 'موجودی'), T('Days of stock', 'روز موجودی'), T('Status', 'وضعیت'), T('Best supplier', 'بهترین تأمین‌کننده'), T('Unit price', 'قیمت واحد'), T('Order qty', 'تعداد سفارش')],
      rows: list.map((o) =>
        row(o.partId, [o.partName, o.partNumber].filter(Boolean).join(' · '), o.available,
          o.daysOfStock == null ? '—' : Math.round(o.daysOfStock), o.status.replace(/_/g, ' '),
          o.primary?.name ?? '—', usd(o.primary?.unitPriceCents), o.recommendedQty)),
    };
  }
  if (tab === 'rebates') {
    const d = await loadAuditData();
    const names = new Map(d.vendors.map((v) => [v.id, v.name]));
    return {
      to: '/dashboard/supplier-audit',
      kpis: [[T('Programs', 'برنامه‌ها'), String(d.programs.length)], [T('Open findings', 'یافته‌های باز'), String(d.findings.filter((f) => f.status === 'open').length)]],
      extra: {
        title: T('Open findings', 'یافته‌های باز'),
        head: [T('Finding', 'یافته'), T('Supplier', 'تأمین‌کننده'), T('Estimate', 'برآورد'), T('Deadline', 'مهلت')],
        rows: d.findings.filter((f) => f.status === 'open').map((f) => row(f.id, f.title, names.get(f.vendor_id) ?? '—', usd(f.likely_cents, f.currency), f.deadline ?? '—')),
      },
      head: [T('Program', 'برنامه'), T('Supplier', 'تأمین‌کننده'), T('Status', 'وضعیت'), T('Period end', 'پایان دوره'), T('Claim deadline', 'مهلت مطالبه'), T('Open estimate', 'برآورد باز'), T('Top tier progress', 'پیشرفت تا بالاترین پله')],
      rows: d.programs.map((p) => {
        // Totals are kept per currency; different currencies are never added together.
        const totals = new Map<string, number>();
        d.findings
          .filter((f) => f.program_id === p.id && f.is_opportunity && !['dismissed', 'recovered', 'superseded'].includes(f.status))
          .forEach((f) => totals.set(f.currency, (totals.get(f.currency) ?? 0) + f.likely_cents));
        const top = p.tiers[p.tiers.length - 1]?.thresholdCents;
        const done = top ? Math.min(100, Math.round((programSpendSummary(p, d.input).acceptedCents / top) * 100)) : null;
        return row(p.id, p.name, names.get(p.vendorId) ?? '—', p.status, p.periodEnd ?? '—', p.claimDeadline ?? '—',
          [...totals].map(([c, v]) => usd(v, c)).join(' + ') || '—',
          done == null ? '—' : <span className="flex items-center gap-2"><progress className="w-24 accent-accent" max={100} value={done} />{done}%</span>);
      }),
    };
  }
  if (tab === 'oem') {
    const units = await fetchOemGraphFleet();
    return {
      to: '/dashboard/oem-graph',
      kpis: [[T('Units', 'دستگاه‌ها'), String(units.length)], [T('Units with recalls', 'دستگاه دارای فراخوان'), String(units.filter((u) => u.recall_count > 0).length)]],
      head: [T('Make / model', 'برند / مدل'), T('Serial', 'سریال'), T('Customer', 'مشتری'), T('Warranty until', 'پایان گارانتی'), T('Recalls', 'فراخوان'), T('Known issues', 'ایراد شناخته‌شده')],
      rows: units.map((u) => row(u.equipment_id, [u.make, u.model].filter(Boolean).join(' ') || u.equipment_type,
        u.serial_number ?? '—', u.customer_name ?? '—', u.warranty_expires_at ?? '—', u.recall_count, u.issue_count)),
    };
  }
  const { data, error } = await supabase
    .from('vehicles')
    .select('id, label, make, model, status, monthly_payment_cost, monthly_insurance_cost')
    .order('label');
  if (error) throw error;
  const money = (v: number | null) => (v == null ? '—' : usd(Number(v) * 100));
  return {
    to: '/dashboard/fleet-economics',
    kpis: [[T('Vehicles', 'خودروها'), String((data ?? []).length)]],
    head: [T('Vehicle', 'خودرو'), T('Make / model', 'برند / مدل'), T('Status', 'وضعیت'), T('Monthly payment', 'قسط ماهانه'), T('Insurance', 'بیمه')],
    rows: (data ?? []).map((v) => row(v.id, v.label, [v.make, v.model].filter(Boolean).join(' ') || '—', v.status, money(v.monthly_payment_cost), money(v.monthly_insurance_cost))),
  };
}

function Spark({ values, label }: { values: number[]; label: string }) {
  if (values.length < 2) return null;
  const min = Math.min(...values), span = Math.max(...values) - min || 1;
  const points = values.map((v, i) => `${(i / (values.length - 1)) * 100},${28 - ((v - min) / span) * 26}`).join(' ');
  return (
    <svg viewBox="0 0 100 30" className="h-8 w-24 text-accent" role="img" aria-label={label}>
      <polyline points={points} fill="none" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}

export function SupplyIntelligencePage() {
  const { i18n } = useTranslation();
  const { isOwner, permissions } = useAuth();
  const allowed = isOwner || Boolean(permissions?.can_view_billing);
  const fa = i18n.language?.startsWith('fa');
  const T = useCallback((en: string, faText: string) => (fa ? faText : en), [fa]);
  const [tab, setTab] = useState<Tab>('parts');
  const [state, setState] = useState<{ view?: View; error?: boolean }>({});
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(50);
  const [attempt, setAttempt] = useState(0);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const request = async (p: Pick) => {
    if (busy) return;
    setBusy(true);
    try {
      await createPurchaseRequest({ part_id: p.partId, quantity_requested: p.qty, reason: 'low_stock', notes: `Suggested supplier: ${p.supplier} at ${p.price}` });
      setMessage(T('Purchase request created.', 'درخواست خرید ثبت شد.'));
      setAttempt((n) => n + 1);
    } catch {
      setMessage(T('The request was not saved. Check your permissions and try again.', 'درخواست ثبت نشد. دسترسی خود را بررسی و دوباره تلاش کنید.'));
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  };

  // "/" jumps to search, unless the person is already typing somewhere.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setConfirm(null);
      if (e.key !== '/' || (e.target as HTMLElement).closest('input, textarea, select, [contenteditable]')) return;
      e.preventDefault();
      document.getElementById('supply-search')?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (!allowed) return;
    let stale = false; // a slow earlier tab must not overwrite the current one
    setState({});
    loadView(tab, T).then(
      (view) => { if (!stale) setState({ view }); },
      () => { if (!stale) setState({ error: true }); },
    );
    return () => { stale = true; };
  }, [tab, T, allowed, attempt]);

  const labels: Record<Tab, string> = {
    parts: T('Parts', 'قطعات'), suppliers: T('Suppliers', 'تأمین‌کنندگان'), rebates: T('Rebates', 'ریبیت‌ها'),
    risk: T('Supply risk', 'ریسک تأمین'), oem: T('OEM graph', 'گراف OEM'), fleet: T('Fleet', 'ناوگان'),
  };
  const { view, error } = state;
  const rows = view?.rows.filter((r) => r.search.includes(query.trim().toLowerCase())) ?? [];
  const card = 'rounded-2xl border border-border bg-bg-secondary';

  return (
    <DashboardLayout activeLabel="Supply Intelligence">
      <div className="mx-auto max-w-7xl" dir={fa ? 'rtl' : 'ltr'}>
        <h1 className="mb-4 text-2xl font-bold text-text-primary">{T('Supply intelligence', 'هوش تأمین')}</h1>
        {!allowed ? (
          <p className="text-text-secondary">{T('You do not have permission to view this page.', 'اجازه‌ی دیدن این صفحه را ندارید.')}</p>
        ) : (
          <>
            <div role="tablist" className="mb-4 flex gap-1 overflow-x-auto border-b border-border">
              {TABS.map((k) => (
                <button key={k} type="button" role="tab" aria-selected={tab === k}
                  onClick={() => { setTab(k); setQuery(''); setLimit(50); setState({}); setConfirm(null); setMessage(''); }}
                  className={`focus-ring min-h-[44px] whitespace-nowrap border-b-2 px-4 text-sm font-medium ${tab === k ? 'border-accent text-text-primary' : 'border-transparent text-text-secondary'}`}>
                  {labels[k]}
                </button>
              ))}
            </div>
            {error && (
              <div role="alert" className={`${card} p-4 text-text-primary`}>
                {T('This data could not be loaded.', 'داده‌ها بارگذاری نشد.')}{' '}
                <button type="button" className="focus-ring underline" onClick={() => setAttempt((n) => n + 1)}>{T('Retry', 'تلاش دوباره')}</button>
              </div>
            )}
            {!view && !error && <p role="status" className="text-text-secondary">{T('Loading…', 'در حال بارگذاری…')}</p>}
            {view && (
              <>
                {view.note && <p role="status" className="mb-3 text-sm text-text-secondary">{view.note}</p>}
                {view.kpis && (
                  <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
                    {view.kpis.map(([k, v]) => (
                      <div key={k} className={`${card} p-4`}>
                        <p className="text-xs text-text-secondary">{k}</p>
                        <p className="mt-1 text-2xl font-semibold text-text-primary">{v}</p>
                      </div>
                    ))}
                  </div>
                )}
                {message && <p role="status" className="mb-3 text-sm text-text-primary">{message}</p>}
                {view.picks && view.picks.length > 0 && (
                  <section className={`${card} mb-4 p-4`}>
                    <h2 className="mb-2 flex items-center gap-2 text-base font-semibold text-text-primary">
                      <span aria-hidden="true" className={`h-3 w-3 rounded-full bg-accent ${busy ? 'motion-safe:animate-pulse' : ''}`} />{T('Sarah suggests', 'پیشنهاد Sarah')}</h2>
                    {view.picks.map((p) => (
                      <div key={p.partId} className="flex flex-wrap items-center justify-between gap-2 border-t border-border py-2 text-sm text-text-primary">
                        <span>{p.part}: {p.qty} × {p.price} · {p.supplier}</span>
                        <Spark values={p.prices} label={T('Price history', 'تاریخچه‌ی قیمت')} />
                        <span className="flex gap-2">
                          <button type="button" disabled={busy} onClick={() => (confirm === p.partId ? request(p) : setConfirm(p.partId))}
                            className="focus-ring min-h-[44px] rounded-xl border border-accent px-4">
                            {confirm === p.partId ? T('Confirm request', 'تأیید درخواست') : T('Request purchase', 'درخواست خرید')}
                          </button>
                          {confirm === p.partId && (
                            <button type="button" disabled={busy} onClick={() => setConfirm(null)} className="focus-ring min-h-[44px] px-3 underline">{T('Cancel', 'انصراف')}</button>
                          )}
                        </span>
                      </div>
                    ))}
                  </section>
                )}
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <input id="supply-search" type="search" value={query} onChange={(e) => { setQuery(e.target.value); setLimit(50); }}
                    aria-label={T('Search', 'جستجو')} placeholder={T('Search', 'جستجو')}
                    className="focus-ring min-h-[44px] w-full max-w-xs rounded-xl border border-border bg-bg-secondary px-3 text-sm text-text-primary" />
                  <Link to={view.to} className="focus-ring text-sm text-text-primary underline">{T('Open full tool', 'بازکردن ابزار کامل')}</Link>
                </div>
                {view.parts ? (
                  <PartsSplit parts={view.parts} query={query} T={T} busy={busy}
                    onRequest={(o) => request({ partId: o.partId, part: o.partName, supplier: o.primary!.name, price: usd(o.primary!.unitPriceCents), qty: o.recommendedQty, prices: [] })} />
                ) : (
                <div className={`${card} overflow-x-auto`}>
                  <table className="w-full min-w-[720px] text-start text-sm">
                    <thead>
                      <tr>{view.head.map((h) => <th key={h} scope="col" className="p-3 text-start text-xs font-medium text-text-secondary">{h}</th>)}</tr>
                    </thead>
                    <tbody>
                      {rows.slice(0, limit).map((r) => (
                        <tr key={r.id} className="border-t border-border text-text-primary">
                          {r.cells.map((c, i) => <td key={i} className="p-3">{c}</td>)}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {!rows.length && <p className="p-6 text-center text-sm text-text-secondary">{T('No records found.', 'موردی پیدا نشد.')}</p>}
                </div>
                )}
                {view.extra && view.extra.rows.length > 0 && (
                  <div className={`${card} mt-4 overflow-x-auto`}>
                    <h2 className="p-3 text-base font-semibold text-text-primary">{view.extra.title}</h2>
                    <table className="w-full min-w-[560px] text-sm">
                      <thead><tr>{view.extra.head.map((h) => <th key={h} scope="col" className="p-3 text-start text-xs font-medium text-text-secondary">{h}</th>)}</tr></thead>
                      <tbody>{view.extra.rows.map((r) => <tr key={r.id} className="border-t border-border text-text-primary">{r.cells.map((c, i) => <td key={i} className="p-3">{c}</td>)}</tr>)}</tbody>
                    </table>
                  </div>
                )}
                {!view.parts && rows.length > limit && (
                  <button type="button" onClick={() => setLimit(limit + 50)} className="focus-ring mt-3 min-h-[44px] rounded-xl border border-border px-4 text-sm text-text-primary">
                    {T('Show more', 'نمایش بیشتر')}
                  </button>
                )}
              </>
            )}
          </>
        )}
      </div>
    </DashboardLayout>
  );
}
