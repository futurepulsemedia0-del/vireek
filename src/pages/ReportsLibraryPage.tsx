import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/contexts/AuthContext';
import { useCurrency } from '@/contexts/CurrencyContext';
import { DashboardLayout } from '@/components/DashboardNav';
import {
  defaultDefinition, fetchReportRows, formatMetricNumber, listReports, runReport,
  type FetchedRows, type RangePreset, type ReportDefinition, type ReportEntity, type SavedReport,
} from '@/lib/reportBuilder';
import '@/styles/reports-library.css';

type Cat = 'rev' | 'ops' | 'voice' | 'mkt';
const CATS: Record<Cat, [string, string]> = {
  rev: ['Revenue', 'درآمد'], ops: ['Operations', 'عملیات'], voice: ['Calls and Sarah', 'تماس‌ها و سارا'], mkt: ['Marketing', 'بازاریابی'],
};
const PERIODS: [RangePreset, number][] = [['7d', 7], ['30d', 30], ['90d', 90], ['12m', 365]];

interface Template { cat: Cat; entity: ReportEntity; en: string; fa: string; group: string; sum?: string }
const R = (cat: Cat, entity: ReportEntity, en: string, fa: string, group: string, sum?: string): Template => ({ cat, entity, en, fa, group, sum });
const TEMPLATES: Template[] = [
  R('rev', 'jobs', 'Revenue by service', 'درآمد بر اساس خدمت', 'service_type', 'invoice_amount'),
  R('rev', 'jobs', 'Revenue by customer type', 'درآمد بر اساس نوع مشتری', 'customer_type', 'invoice_amount'),
  R('rev', 'jobs', 'Invoice status', 'وضعیت فاکتورها', 'invoice_status', 'invoice_amount'),
  R('rev', 'leads', 'Quoted value by stage', 'مبلغ برآورد بر اساس مرحله', 'stage', 'quote_amount'),
  R('ops', 'jobs', 'Jobs by service', 'کارها بر اساس خدمت', 'service_type'),
  R('ops', 'jobs', 'Rework', 'دوباره‌کاری', 'is_rework'),
  R('voice', 'calls', 'Calls by outcome', 'تماس‌ها بر اساس نتیجه', 'booking_outcome'),
  R('voice', 'calls', 'Calls by sentiment', 'تماس‌ها بر اساس حس تماس', 'sentiment'),
  R('voice', 'calls', 'Emergency calls', 'تماس‌های اضطراری', 'is_emergency'),
  R('mkt', 'calls', 'Calls by lead source', 'تماس‌ها بر اساس منبع', 'lead_source'),
  R('mkt', 'leads', 'Leads by service', 'سرنخ‌ها بر اساس خدمت', 'service_interested'),
  R('mkt', 'customers', 'Customers by source', 'مشتریان بر اساس منبع', 'source'),
];

const define = (r: Template, range: RangePreset): ReportDefinition => ({
  ...defaultDefinition(r.entity, range), groupBy: r.group, chart: 'bar',
  metric: r.sum ? { fn: 'sum', field: r.sum } : { fn: 'count', field: null },
});

export function ReportsLibraryPage() {
  const { i18n } = useTranslation();
  const fa = i18n.language.startsWith('fa');
  const tx = (en: string, f: string) => (fa ? f : en);
  const num = (n: number) => n.toLocaleString(fa ? 'fa-IR' : 'en-US');
  const navigate = useNavigate();
  const { currency } = useCurrency();
  const { profile, teamMember, isOwner, permissions } = useAuth();
  const canAccess = isOwner || permissions.can_view_billing;
  const ownerId = isOwner ? profile?.id : teamMember?.account_owner_id;

  const [range, setRange] = useState<RangePreset>('30d');
  const [cat, setCat] = useState<Cat | null>(null);
  const [ask, setAsk] = useState('');
  const [saved, setSaved] = useState<SavedReport[]>([]);
  const [rows, setRows] = useState<Partial<Record<ReportEntity, FetchedRows>> | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!ownerId || !canAccess) return;
    let live = true;
    setRows(null);
    setFailed(false);
    const entities: ReportEntity[] = ['calls', 'leads', 'jobs', 'customers'];
    Promise.all([listReports(ownerId), ...entities.map((e) => fetchReportRows(e, ownerId, range))])
      .then(([list, ...fetched]) => {
        if (!live) return;
        setSaved(list as SavedReport[]);
        setRows(Object.fromEntries(entities.map((e, i) => [e, fetched[i] as FetchedRows])));
      })
      .catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [ownerId, canAccess, range, attempt]);

  const value = useCallback((r: Template) => {
    const data = rows?.[r.entity];
    if (!data) return '…';
    const result = runReport(data.rows, define(r, range));
    if (!r.sum) return num(result.matched);
    const total = result.rows.reduce((s, row) => s + (Number((row as unknown as Record<string, unknown>)[r.sum!]) || 0), 0);
    return formatMetricNumber(total, 'currency', currency);
  }, [rows, range, currency, fa]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (ask.trim()) navigate('/dashboard/ask-vireek', { state: { q: ask.trim() } });
  };

  const items = TEMPLATES.filter((r) => !cat || r.cat === cat);

  return (
    <DashboardLayout activeLabel="Reports">
      <div className="vr-lib" style={{ background: 'transparent' }}>
        {!canAccess ? (
          <p>{tx('You need billing permission to see reports.', 'برای دیدن گزارش‌ها دسترسی صورت‌حساب لازم است.')}</p>
        ) : (
          <>
            <div className="ph">
              <div>
                <h1>{tx('Report library', 'کتابخانه‌ی گزارش‌ها')}</h1>
                <p>{tx('Ask a question, open a report, or build your own.', 'سؤال بپرسید، یک گزارش باز کنید، یا خودتان بسازید.')}</p>
              </div>
              <Link className="btn primary" to="/dashboard/reports/builder">+ {tx('New report', 'گزارش تازه')}</Link>
            </div>

            <div className="row" style={{ marginBlockEnd: 16 }}>
              <div className="seg" role="group" aria-label={tx('Period', 'بازه')}>
                {PERIODS.map(([p, days]) => (
                  <button key={p} type="button" aria-pressed={range === p} onClick={() => setRange(p)}>{num(days)} {tx('days', 'روز')}</button>
                ))}
              </div>
            </div>

            <div className="card pad" style={{ marginBlockEnd: 16 }}>
              <form className="askbox" role="search" onSubmit={submit}>
                <input className="field" value={ask} onChange={(e) => setAsk(e.target.value)} aria-label={tx('Ask a question', 'سؤال بپرسید')}
                  placeholder={tx('For example: which service earned the most last month?', 'مثلاً: ماه گذشته کدام خدمت بیشترین درآمد را داشت؟')} />
                <button className="btn" type="submit" style={{ minHeight: 48 }}>{tx('Ask', 'بپرس')}</button>
              </form>
            </div>

            {saved.length > 0 && (
              <div className="card pad" style={{ marginBlockEnd: 16 }}>
                <div className="cap">{tx('Your saved reports', 'گزارش‌های ذخیره‌شده‌ی شما')}</div>
                <div className="row" style={{ gap: 8, marginBlockStart: 6 }}>
                  {saved.map((s) => (
                    <Link key={s.id} className="chip cta" style={{ minHeight: 32 }} to="/dashboard/reports/builder" state={{ openId: s.id }}>{s.name}</Link>
                  ))}
                </div>
              </div>
            )}

            {failed && (
              <div className="card pad" role="alert" style={{ marginBlockEnd: 16 }}>
                <p>{tx('Reports did not load.', 'گزارش‌ها بارگذاری نشد.')}</p>
                <button type="button" className="btn" onClick={() => setAttempt((n) => n + 1)}>{tx('Try again', 'تلاش دوباره')}</button>
              </div>
            )}

            <div className="row" role="group" aria-label={tx('Category', 'دسته')} style={{ marginBlockEnd: 16, gap: 8 }}>
              {[null, ...(Object.keys(CATS) as Cat[])].map((c) => (
                <button key={c ?? 'all'} type="button" className={`chip ${cat === c ? 'cta' : ''}`} style={{ minHeight: 32 }}
                  aria-pressed={cat === c} onClick={() => setCat(c)}>
                  {c ? CATS[c][fa ? 1 : 0] : num(TEMPLATES.length)}
                </button>
              ))}
            </div>

            <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fill,minmax(220px,1fr))' }}>
              {items.map((r) => (
                <div key={r.en} className="card pad" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <span className="cap">{CATS[r.cat][fa ? 1 : 0]}</span>
                  <Link to="/dashboard/reports/builder" state={{ def: define(r, range) }}
                    style={{ fontWeight: 600, fontSize: 14, minHeight: 44, color: 'rgb(var(--text-primary))' }}>
                    {fa ? r.fa : r.en}
                  </Link>
                  <div className="row" style={{ justifyContent: 'space-between' }}>
                    <span className="hero num" style={{ fontSize: 22 }}>{failed ? '—' : value(r)}</span>
                    <span className="cap">{rows?.[r.entity]?.truncated ? tx('Partial: choose a shorter period', 'ناقص: بازه‌ی کوتاه‌تر را انتخاب کنید') : tx('This period', 'در این بازه')}</span>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </DashboardLayout>
  );
}
