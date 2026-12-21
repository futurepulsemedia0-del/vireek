import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Plus } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { DashboardLayout } from '@/components/DashboardNav';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Skeleton } from '@/components/Skeleton';
import { defaultDefinition, listReports, type ReportDefinition, type SavedReport } from '@/lib/reportBuilder';

type Cat = 'calls' | 'leads' | 'jobs' | 'customers';
const CATS: Record<Cat, [string, string]> = {
  calls: ['Calls', 'تماس‌ها'], leads: ['Leads', 'سرنخ‌ها'], jobs: ['Jobs', 'کارها'], customers: ['Customers', 'مشتریان'],
};

const make = (cat: Cat, patch: Partial<ReportDefinition>): ReportDefinition => ({
  ...defaultDefinition(cat, '90d'), chart: 'bar', ...patch,
});
const sum = { fn: 'sum' as const, field: 'invoice_amount' };

const TEMPLATES: { cat: Cat; en: string; fa: string; def: ReportDefinition }[] = [
  { cat: 'calls', en: 'Calls by outcome', fa: 'تماس‌ها بر اساس نتیجه', def: make('calls', { groupBy: 'booking_outcome' }) },
  { cat: 'calls', en: 'Calls by lead source', fa: 'تماس‌ها بر اساس منبع', def: make('calls', { groupBy: 'lead_source' }) },
  { cat: 'calls', en: 'Call volume over time', fa: 'روند حجم تماس', def: make('calls', { groupBy: 'call_datetime', dateBucket: 'week', chart: 'line', sort: 'label_asc' }) },
  { cat: 'leads', en: 'Leads by stage', fa: 'سرنخ‌ها بر اساس مرحله', def: make('leads', { groupBy: 'stage' }) },
  { cat: 'leads', en: 'Quoted value by service', fa: 'مبلغ برآورد بر اساس خدمت', def: make('leads', { groupBy: 'service_interested', metric: { fn: 'sum', field: 'quote_amount' } }) },
  { cat: 'jobs', en: 'Revenue by service', fa: 'درآمد بر اساس خدمت', def: make('jobs', { groupBy: 'service_type', metric: sum }) },
  { cat: 'jobs', en: 'Revenue by month', fa: 'درآمد ماهانه', def: make('jobs', { groupBy: 'scheduled_datetime', metric: sum, chart: 'line', sort: 'label_asc' }) },
  { cat: 'jobs', en: 'Invoice status', fa: 'وضعیت فاکتورها', def: make('jobs', { groupBy: 'invoice_status', metric: sum, chart: 'donut' }) },
  { cat: 'customers', en: 'Customers by source', fa: 'مشتریان بر اساس منبع', def: make('customers', { groupBy: 'source' }) },
  { cat: 'customers', en: 'Customer lifecycle', fa: 'چرخه‌ی عمر مشتری', def: make('customers', { groupBy: 'lifecycle_stage', chart: 'donut' }) },
];

const chip = 'focus-ring inline-flex min-h-11 items-center rounded-full border border-border px-4 text-sm font-medium text-text-primary hover:bg-bg-tertiary aria-pressed:border-accent aria-pressed:bg-accent/10';

export function ReportsLibraryPage() {
  const { i18n } = useTranslation();
  const fa = i18n.language.startsWith('fa');
  const tx = (en: string, f: string) => (fa ? f : en);
  const { profile, teamMember, isOwner, permissions } = useAuth();
  const canAccess = isOwner || permissions.can_view_billing;
  const ownerId = isOwner ? profile?.id : teamMember?.account_owner_id;

  const [saved, setSaved] = useState<SavedReport[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [cat, setCat] = useState<Cat | null>(null);
  const [query, setQuery] = useState('');

  const load = useCallback(async () => {
    if (!ownerId || !canAccess) return;
    setFailed(false);
    try { setSaved(await listReports(ownerId)); } catch { setFailed(true); }
  }, [ownerId, canAccess]);
  useEffect(() => { void load(); }, [load]);

  const q = query.trim().toLowerCase();
  const items = TEMPLATES.filter((r) => (!cat || r.cat === cat) && `${r.en} ${r.fa}`.toLowerCase().includes(q));
  const mine = (saved ?? []).filter((r) => r.name.toLowerCase().includes(q));

  if (!canAccess) {
    return (
      <DashboardLayout activeLabel="Reports">
        <Card><p className="text-text-secondary">{tx('You need billing permission to see reports.', 'برای دیدن گزارش‌ها دسترسی صورت‌حساب لازم است.')}</p></Card>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout activeLabel="Reports">
      <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-text-primary">{tx('Reports', 'گزارش‌ها')}</h1>
          <p className="mt-1 text-sm text-text-secondary">{tx('Start from a ready report or open one you saved.', 'از یک گزارش آماده شروع کنید یا گزارش ذخیره‌شده را باز کنید.')}</p>
        </div>
        <Link to="/dashboard/reports/builder" className="focus-ring inline-flex min-h-11 items-center gap-2 rounded-xl bg-accent px-4 text-sm font-semibold text-on-accent">
          <Plus size={16} aria-hidden="true" /> {tx('New report', 'گزارش تازه')}
        </Link>
      </header>

      <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={tx('Search reports', 'جست‌وجوی گزارش')} aria-label={tx('Search reports', 'جست‌وجوی گزارش')} />

      <section className="mt-6" aria-busy={!saved && !failed}>
        <h2 className="mb-2 text-sm font-semibold text-text-primary">{tx('Saved reports', 'گزارش‌های ذخیره‌شده')}</h2>
        {failed ? (
          <div className="flex flex-wrap items-center gap-3">
            <p role="alert" className="text-sm text-danger">{tx('Saved reports did not load.', 'گزارش‌های ذخیره‌شده بارگذاری نشد.')}</p>
            <Button size="sm" variant="secondary" onClick={() => void load()}>{tx('Try again', 'تلاش دوباره')}</Button>
          </div>
        ) : !saved ? (
          <Skeleton className="h-11 w-full rounded-full" />
        ) : mine.length === 0 ? (
          <p className="text-sm text-text-secondary">{q ? tx('No saved report matches.', 'گزارش ذخیره‌شده‌ای پیدا نشد.') : tx('Reports you save appear here.', 'گزارش‌هایی که ذخیره کنید این‌جا دیده می‌شوند.')}</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {mine.map((r) => (
              <Link key={r.id} to="/dashboard/reports/builder" state={{ openId: r.id }} className={chip}>{r.name}</Link>
            ))}
          </div>
        )}
      </section>

      <div role="group" aria-label={tx('Category', 'دسته')} className="mb-4 mt-8 flex flex-wrap gap-2">
        {[null, ...(Object.keys(CATS) as Cat[])].map((c) => (
          <button key={c ?? 'all'} type="button" className={chip} aria-pressed={cat === c} onClick={() => setCat(c)}>
            {c ? CATS[c][fa ? 1 : 0] : tx('All', 'همه')}
          </button>
        ))}
      </div>

      {items.length === 0 && <p className="py-10 text-center text-text-secondary">{tx('No ready report matches.', 'گزارش آماده‌ای پیدا نشد.')}</p>}
      <ul className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(220px,1fr))]">
        {items.map((r) => (
          <li key={r.en}>
            <Link to="/dashboard/reports/builder" state={{ def: r.def }} className="focus-ring block h-full rounded-2xl border border-border bg-bg-secondary p-4 hover:border-accent">
              <span className="text-xs text-text-secondary">{CATS[r.cat][fa ? 1 : 0]}</span>
              <span className="mt-2 block text-sm font-semibold text-text-primary">{fa ? r.fa : r.en}</span>
              <span className="mt-3 block text-xs text-text-secondary">{tx('Last 90 days', '۹۰ روز اخیر')}</span>
            </Link>
          </li>
        ))}
      </ul>
    </DashboardLayout>
  );
}
