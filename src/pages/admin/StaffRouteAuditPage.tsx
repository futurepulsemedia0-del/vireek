import { useDeferredValue, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Header } from '@/components/Header';
import { Button } from '@/components/ui/Button';
import { useSEO } from '@/lib/seo';
import { matchPath } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import data from '@/lib/routeAudit/data.json';
import { CHAINS, VERDICT_LABEL, chainOf, toCsv, verdictOf, type RouteRow, type Verdict } from '@/lib/routeAudit/model';

const ROWS = data as RouteRow[];
const PAGE = 50;
interface Usage { path: string; users: number; views: number; since: string }

/** Exact path first, so /jobs/new is not counted as /jobs/:jobId. */
function byRoute(usage: Usage[]) {
  const map = new Map<string, { users: number; views: number }>();
  for (const u of usage) {
    const row = ROWS.find((r) => r.path === u.path) ?? ROWS.find((r) => matchPath(r.path, u.path));
    if (!row) continue;
    const prev = map.get(row.path) ?? { users: 0, views: 0 };
    map.set(row.path, { users: Math.max(prev.users, u.users), views: prev.views + u.views });
  }
  return map;
}
const count = (f: (r: RouteRow) => boolean) => ROWS.filter(f).length;
const fa = (n: number) => n.toLocaleString('fa-IR');
const FIELD = 'rounded-lg border border-border bg-bg-secondary px-3 py-2 text-sm text-text-primary';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="border-b border-border pb-2 text-lg font-semibold text-text-primary">{title}</h2>
      {children}
    </section>
  );
}

function Table({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-border bg-bg-secondary">
      <table className="w-full min-w-[560px] text-sm">
        <thead><tr>{head.map((h) => <th key={h} scope="col" className="px-4 py-2 text-start font-semibold text-text-primary">{h}</th>)}</tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-border align-top">
              {r.map((c, j) => <td key={j} className="px-4 py-2 text-text-secondary">{c}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const Path = ({ children }: { children: string }) => <code dir="ltr" className="inline-block font-mono text-xs text-text-primary">{children}</code>;
const yes = (v: boolean) => (v ? '✓' : '—');

export function StaffRouteAuditPage() {
  useSEO({ title: 'Route audit — Staff', description: 'Internal: dashboard route consolidation.', canonical: 'https://vireek.com/staff/route-audit' });
  const [query, setQuery] = useState('');
  const [verdict, setVerdict] = useState<Verdict | ''>('');
  const [page, setPage] = useState(0);
  const q = useDeferredValue(query.trim().toLowerCase());
  const [usage, setUsage] = useState<Usage[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const seen = useMemo(() => byRoute(usage ?? []), [usage]);

  useEffect(() => {
    let live = true;
    setFailed(false);
    void supabase.rpc('route_usage', { p_days: 30 }).then(({ data: rows, error }) => {
      if (!live) return;
      if (error) setFailed(true);
      else setUsage((rows ?? []) as Usage[]);
    }, () => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [attempt]);

  const filtered = useMemo(
    () => ROWS.filter((r) => (!verdict || verdictOf(r) === verdict) && `${r.path} ${r.component}`.toLowerCase().includes(q)),
    [q, verdict],
  );
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE));
  const current = Math.min(page, pages - 1);

  function download() {
    const url = URL.createObjectURL(new Blob(['\uFEFF', toCsv(filtered)], { type: 'text/csv;charset=utf-8' }));
    Object.assign(document.createElement('a'), { href: url, download: 'route-audit.csv' }).click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  const kpis: [string, number][] = [
    ['مسیر داشبورد', ROWS.length],
    ['در منو', count((r) => r.inNav)],
    ['بدون جستجو و Command', count((r) => !r.redirect && !r.inSearch)],
    ['بدون تست', count((r) => !r.redirect && !r.tested)],
    ['نیازمند بازبینی', count((r) => verdictOf(r) === 'review')],
  ];

  return (
    <div className="min-h-screen bg-bg-primary">
      <Header />
      <main dir="rtl" lang="fa" className="mx-auto max-w-6xl space-y-10 px-6 pb-24 pt-28">
        <header>
          <h1 className="text-page-title text-text-primary">ممیزی و تلفیق مسیرها</h1>
          <p className="mt-1 text-sm text-text-secondary">دامنه: <Path>/dashboard/**</Path> · برگرفته از کد پروژه</p>
        </header>

        <dl className="grid grid-cols-2 gap-3 md:grid-cols-5">
          {kpis.map(([label, n]) => (
            <div key={label} className="rounded-2xl border border-border bg-bg-secondary p-4">
              <dt className="text-xs text-text-secondary">{label}</dt>
              <dd className="mt-1 text-2xl font-semibold tabular-nums text-text-primary">{fa(n)}</dd>
            </div>
          ))}
        </dl>

        <Section title="مسیرها">
          <div className="flex flex-wrap gap-2">
            <input type="search" value={query} onChange={(e) => { setQuery(e.target.value); setPage(0); }} placeholder="جستجوی مسیر یا کامپوننت" aria-label="جستجوی مسیر" className={`${FIELD} min-w-60 flex-1`} />
            <select value={verdict} onChange={(e) => { setVerdict(e.target.value as Verdict | ''); setPage(0); }} aria-label="فیلتر تصمیم" className={FIELD}>
              <option value="">همه‌ی تصمیم‌ها</option>
              {Object.entries(VERDICT_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <Button type="button" variant="secondary" onClick={download} disabled={!filtered.length}>دانلود CSV</Button>
          </div>
          {failed ? (
            <div role="alert" className="flex items-center gap-3 text-sm text-danger">
              آمار استفاده دریافت نشد.
              <Button type="button" variant="secondary" onClick={() => setAttempt((n) => n + 1)}>تلاش دوباره</Button>
            </div>
          ) : (
            <p role="status" className="text-sm text-text-secondary">
              {usage === null ? 'در حال دریافت آمار…' : usage[0] ? `آمار ۳۰ روز اخیر، ثبت از ${new Date(usage[0].since).toLocaleDateString('fa-IR')}` : 'هنوز بازدیدی ثبت نشده است.'}
            </p>
          )}
          {filtered.length ? (
            <Table
              head={['مسیر', 'خط', 'منو', 'جستجو', 'تست', 'i18n', 'کاربر', 'بازدید', 'پیشنهاد']}
              rows={filtered.slice(current * PAGE, (current + 1) * PAGE).map((r) => [
                <Path key="p">{r.path}</Path>, fa(r.lines), yes(r.inNav), yes(r.inSearch), yes(r.tested), yes(r.i18n), usage ? fa(seen.get(r.path)?.users ?? 0) : '—', usage ? fa(seen.get(r.path)?.views ?? 0) : '—', VERDICT_LABEL[verdictOf(r)],
              ])}
            />
          ) : <p role="status" className="text-sm text-text-secondary">مسیری با این فیلتر پیدا نشد.</p>}
          <div className="flex items-center gap-3 text-sm text-text-secondary">
            <Button type="button" variant="secondary" disabled={current === 0} onClick={() => setPage(current - 1)}>قبلی</Button>
            <span aria-live="polite">صفحه‌ی {fa(current + 1)} از {fa(pages)} · {fa(filtered.length)} مسیر</span>
            <Button type="button" variant="secondary" disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>بعدی</Button>
          </div>
        </Section>

        <Section title="هسته‌ی محصول">
          <p className="text-sm text-text-secondary">هر صفحه‌ی هسته باید در منو باشد، تست داشته باشد و به زنجیره‌ی تماس ← Job ← پول، Sarah یا تیم بخورد.</p>
          <Table head={['زنجیره', 'همه‌ی مسیرها', 'نامزد هسته']} rows={CHAINS.map((c) => [c.name, fa(count((r) => chainOf(r) === c.name)), fa(count((r) => chainOf(r) === c.name && verdictOf(r) === 'core'))])} />
        </Section>

        <Section title="سیاست Labs">
          <ul className="list-disc space-y-1 ps-5 text-sm text-text-secondary">
            <li>ورود: مالک، فرضیه‌ی قابل‌اندازه‌گیری، فلگ <Path>{'labs.<slug>'}</Path> خاموش، نشان «آزمایشی»، رویداد Analytics و تاریخ انقضا.</li>
            <li>ممنوع: حضور در Sidebar اصلی یا لینک‌شدن در ایمیل، Push و Webhook مشتری.</li>
          </ul>
          <Table head={['روز', 'اقدام']} rows={[['۰', 'ثبت در رجیستری'], ['۶۰', 'بازبینی میان‌دوره'], ['۹۰', 'Promote، یک‌بار Extend سی‌روزه، یا Retire'], ['بعد از ۹۰', 'بدون تصمیم: فلگ خاموش و redirect']]} />
        </Section>

        <Section title="برنامه‌ی Deprecation و Redirect">
          <Table head={['زمان', 'اقدام']} rows={[
            ['هفته ۰', 'بررسی لینک ورودی، ایمیل، Push، Webhook، Edge و جدول'],
            ['هفته ۰ تا ۲', 'بنر در صفحه، یادداشت انتشار و اعلان به ادمین'],
            ['هفته ۲', 'Navigate با حفظ query و hash'],
            ['هفته ۲ تا ۸', 'پایش تا صفر شدن مراجعه'],
            ['هفته ۸ به بعد', 'حذف صفحه، تست و ترجمه؛ redirect باقی بماند'],
            ['جداگانه', 'Backend: ابتدا rename و بعد از ۳۰ روز drop'],
          ]} />
        </Section>
      </main>
    </div>
  );
}
