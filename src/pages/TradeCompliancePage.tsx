import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/contexts/AuthContext';
import { DashboardLayout } from '@/components/DashboardNav';
import { Button } from '@/components/ui/Button';
import { DataTable, type SortState } from '@/components/ui/DataTable';
import { EmptyNote } from '@/components/ui/EmptyNote';
import { PageHeader } from '@/components/ui/PageHeader';
import { Stat } from '@/components/ui/Stat';
import { StatusDot, type StatusTone } from '@/components/ui/StatusDot';
import { CloseJobCard } from '@/components/compliance/CloseJobCard';
import { DevPanel, type Sim } from '@/components/compliance/DevPanel';
import { SpecTab } from '@/components/compliance/SpecTab';
import { supabase } from '@/lib/supabase';
import { fetchLogRange } from '@/lib/refrigerantCompliance';
import { fetchUsageReport } from '@/lib/pesticideReportsApi';
import { getBreakOptions, listReviews, listShiftsForReport } from '@/lib/breakComplianceApi';
import { applyReviews, evaluateShifts } from '@/lib/breakCompliance';
import { fetchJurisdictions, fetchNodes } from '@/lib/temporalRegulationApi';

const TABS = ['refrigerant', 'pesticide', 'breaks', 'regulations', 'report', 'spec'] as const;
type Tab = (typeof TABS)[number];
type Cell = string | number | { label: string; tone: StatusTone };
interface Data { head: string[]; rows: Cell[][]; kpis: [string, string | number][]; truncated?: boolean; chart?: [string, number][]; sites?: string[]; jobs?: { id: string; label: string }[] }

const DAY = 86_400_000;
const PERIOD_DAYS = 90;
const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const text = (c: Cell) => (typeof c === 'object' ? c.label : c);

async function loadRefrigerant(L: L10n): Promise<Data> {
  const now = Date.now();
  const [log, cases] = await Promise.all([
    fetchLogRange(isoDay(now - PERIOD_DAYS * DAY), isoDay(now)),
    supabase.from('leak_cases').select('trigger_entry_id, equipment_label, rate_pct, threshold_pct').limit(1000),
  ]);
  if (cases.error) throw cases.error;
  const live = log.filter((e) => !e.voided_at);
  const byEntry = new Map((cases.data ?? []).map((c) => [c.trigger_entry_id, c]));
  const perEquipment = new Map<string, number>();
  for (const c of cases.data ?? []) {
    if (c.equipment_label) perEquipment.set(c.equipment_label, (perEquipment.get(c.equipment_label) ?? 0) + 1);
  }
  const repeat = [...perEquipment].filter(([, n]) => n >= 3).map(([label]) => label);
  const chart = [...perEquipment].sort((a, b) => b[1] - a[1]).slice(0, 8);
  const jobs = new Map(live.filter((e) => e.job_id).map((e) => [e.job_id as string, `${e.equipment_label ?? e.refrigerant_type} · ${isoDay(Date.parse(e.performed_at))}`]));
  return {
    chart,
    sites: live.map((e) => e.site_address ?? ''),
    jobs: [...jobs].map(([id, label]) => ({ id, label })),
    head: L('Equipment,Refrigerant,Technician,Pounds,Leak rate %,Limit %,Date,Status', 'تجهیز,مبرد,تکنسین,مقدار (پوند),نرخ نشت ٪,حد ٪,تاریخ,وضعیت').split(','),
    rows: live.map((e) => {
      const c = byEntry.get(e.id);
      return [
        e.equipment_label ?? '—', e.refrigerant_type, e.technician_name ?? '—', e.pounds,
        c ? Number(c.rate_pct) : '—', c ? Number(c.threshold_pct) : '—', isoDay(Date.parse(e.performed_at)),
        c ? { label: L('Leak case', 'پرونده‌ی نشت'), tone: 'danger' as const } : { label: L('No case', 'بدون پرونده'), tone: 'neutral' as const },
      ];
    }),
    kpis: [
      [L('Entries', 'ثبت‌ها'), live.length],
      [L('Entries with a leak case', 'ثبت دارای پرونده‌ی نشت'), live.filter((e) => byEntry.has(e.id)).length],
      [L('Repeat-leak equipment', 'تجهیز با نشت تکراری'), repeat.join(', ') || '—'],
      [L('Missing certification', 'بدون شماره‌ی گواهی'), live.filter((e) => !e.cert_number).length],
    ],
  };
}

async function loadPesticide(L: L10n): Promise<Data> {
  const now = Date.now();
  const r = await fetchUsageReport(new Date(now - PERIOD_DAYS * DAY).toISOString(), new Date(now).toISOString(), false);
  return {
    head: L('Product,Site,Applicator,Licence,Date', 'محصول,محل,مجری,مجوز,تاریخ').split(','),
    sites: r.rows.map((p) => p.site_address ?? ''),
    rows: r.rows.map((p) => [p.product_name ?? '—', p.site_address ?? '—', p.technician_name ?? '—', p.credential_number ?? '—', isoDay(Date.parse(p.performed_at))]),
    kpis: [[L('Applications', 'کاربردها'), r.entry_count], [L('Voided', 'باطل‌شده'), r.voided_count]],
    truncated: r.truncated,
  };
}

async function loadBreaks(L: L10n, ownerId: string): Promise<Data> {
  const now = Date.now();
  const options = await getBreakOptions();
  const shifts = await listShiftsForReport(ownerId, isoDay(now - PERIOD_DAYS * DAY));
  const reviews = await listReviews(ownerId, shifts.map((s) => s.id));
  const list = applyReviews(evaluateShifts(shifts, options.settings, now), reviews);
  const names = new Map(options.members.map((m) => [m.id, m.name]));
  const rows = list.flatMap((s) =>
    s.violations.map((v): Cell[] => [
      s.workDate,
      options.can_manage ? (names.get(s.memberId) ?? '—') : '•••',
      v.label,
      { label: v.status, tone: v.status === 'open' ? 'live' : 'neutral' },
    ]),
  );
  return {
    head: L('Date,Technician,Rule,Status', 'تاریخ,تکنسین,قانون,وضعیت').split(','),
    rows,
    kpis: [
      [L('Shifts checked', 'شیفت بررسی‌شده'), list.length],
      [L('Violations', 'نقض‌ها'), rows.length],
      [L('Open', 'باز'), list.reduce((n, s) => n + s.violations.filter((v) => v.status === 'open').length, 0)],
    ],
    truncated: shifts.length >= 5000,
  };
}

async function loadRegulations(L: L10n): Promise<Data> {
  const [nodes, places, versions] = await Promise.all([
    fetchNodes(),
    fetchJurisdictions(),
    supabase.from('regulation_versions').select('node_id, effective_from, retracted_at').is('retracted_at', null)
      .order('effective_from', { ascending: false }).limit(1000),
  ]);
  if (versions.error) throw versions.error;
  const today = isoDay(Date.now());
  const recent = isoDay(Date.now() - 30 * DAY);
  const place = new Map(places.map((p) => [p.id, p.name]));
  const rows = nodes.map((n): Cell[] => {
    const all = (versions.data ?? []).filter((v) => v.node_id === n.id);
    const v = all.find((x) => x.effective_from <= today) ?? all[all.length - 1];
    const status: Cell = !v ? { label: L('No version', 'بدون نسخه'), tone: 'neutral' }
      : v.effective_from > today ? { label: L('Upcoming', 'آینده'), tone: 'warning' }
      : v.effective_from >= recent ? { label: L('Changed recently', 'تغییر اخیر'), tone: 'live' }
      : { label: L('In force', 'در اجرا'), tone: 'success' };
    return [n.title, place.get(n.jurisdiction_id) ?? '—', v?.effective_from ?? '—', n.authority ?? '—', status];
  });
  return {
    head: L('Rule,Jurisdiction,Effective,Authority,Status', 'قانون,حوزه,تاریخ اعمال,مرجع,وضعیت').split(','),
    rows,
    kpis: [[L('Rules', 'قوانین'), rows.length]],
    truncated: (versions.data ?? []).length >= 1000,
  };
}

type L10n = (en: string, fa: string) => string;

export function TradeCompliancePage() {
  const { i18n } = useTranslation();
  const fa = i18n.language.startsWith('fa');
  const L = useCallback<L10n>((en, f) => (fa ? f : en), [fa]);
  const { isOwner, profile, teamMember, permissions } = useAuth();
  const ownerId = isOwner ? profile?.id : teamMember?.account_owner_id;
  const allowed = isOwner || Boolean(permissions?.can_view_billing);
  // "View as" is a preview for owners. It can only hide things, never grant access.
  const [viewAs, setViewAs] = useState<'owner' | 'technician' | 'csr'>('owner');
  const [site, setSite] = useState('');
  const [sim, setSim] = useState<Sim>('normal');
  const canExport = allowed && viewAs !== 'technician';
  const [params, setParams] = useSearchParams();
  const tab: Tab = TABS.find((t) => t === params.get('tab')) ?? 'refrigerant';

  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<SortState>(null);
  const [report, setReport] = useState('');
  const [chart, setChart] = useState<[string, number][]>([]);
  const [busy, setBusy] = useState(false);

  const names: Record<Tab, string> = {
    refrigerant: L('Refrigerant', 'مبرد'), pesticide: L('Pesticide', 'آفت‌کش'), breaks: L('Breaks', 'وقفه‌ها'),
    regulations: L('Regulations', 'مقررات'), report: L('Audit report', 'گزارش ممیزی'), spec: L('Spec', 'مشخصات'),
  };

  const load = useCallback(
    (t: Exclude<Tab, 'report' | 'spec'>) => {
      if (t === 'refrigerant') return loadRefrigerant(L);
      if (t === 'pesticide') return loadPesticide(L);
      if (t === 'regulations') return loadRegulations(L);
      return loadBreaks(L, ownerId as string);
    },
    [L, ownerId],
  );

  useEffect(() => {
    let stale = false;
    setData(null); setError(false); setSite(''); setQuery(''); setSort(null);
    if (tab === 'report' || tab === 'spec' || !ownerId || !allowed) return;
    load(tab).then((d) => !stale && setData(d)).catch(() => !stale && setError(true));
    return () => { stale = true; };
  }, [tab, ownerId, allowed, load, attempt]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = (data?.rows ?? []).map((cells, id) => ({
        id: String(id),
        site: data?.sites?.[id],
        cells: viewAs === 'csr' ? cells.map((c, i) => (/Technician|Applicator|تکنسین|مجری/.test(data?.head[i] ?? '') ? '•••' : c)) : cells,
      }))
      .filter((r) => !site || r.site === site)
      .filter((r) => !q || r.cells.some((c) => String(text(c)).toLowerCase().includes(q)));
    if (!sort) return list;
    const i = Number(sort.key);
    const d = sort.dir === 'asc' ? 1 : -1;
    return list.sort((a, b) => d * String(text(a.cells[i])).localeCompare(String(text(b.cells[i])), i18n.language, { numeric: true }));
  }, [data, query, sort, site, viewAs, i18n.language]);

  const prepare = async () => {
    setBusy(true); setError(false); setReport('');
    try {
      let bars: [string, number][] = [];
      const parts = await Promise.all((['refrigerant', 'pesticide', 'breaks', 'regulations'] as const).map(async (t) => {
        const d = await load(t);
        if (d.chart) bars = d.chart;
        const warn = d.truncated ? `\n- ${L('Warning: results were truncated', 'هشدار: نتایج ناقص است')}` : '';
        return `## ${names[t]}\n${d.kpis.map(([k, v]) => `- ${k}: ${v}`).join('\n')}${warn}`;
      }));
      setChart(bars);
      setReport([`# ${L('Audit report', 'گزارش ممیزی')}`, `${isoDay(Date.now())} · ${PERIOD_DAYS} ${L('days', 'روز')}`, ...parts,
        L('A record and reminder tool, not legal advice.', 'ابزار ثبت و یادآوری است، نه مشاوره‌ی حقوقی.')].join('\n\n'));
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };

  const download = () => {
    const url = URL.createObjectURL(new Blob([report], { type: 'text/markdown;charset=utf-8' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: 'audit-report.md' });
    a.click();
    URL.revokeObjectURL(url);
  };

  const failed = (
    <EmptyNote action={{ label: L('Retry', 'تلاش دوباره'), onClick: () => (tab === 'report' ? void prepare() : setAttempt((n) => n + 1)) }}>
      {L('This section could not be loaded.', 'این بخش بارگذاری نشد.')}
    </EmptyNote>
  );

  return (
    <DashboardLayout activeLabel="Trade Compliance">
      {!allowed ? (
        <EmptyNote>{L('You do not have access to this page.', 'به این صفحه دسترسی ندارید.')}</EmptyNote>
      ) : (
      <>
      <PageHeader title={L('Trade & regulatory compliance', 'انطباق صنعتی و مقرراتی')} context={`${PERIOD_DAYS} ${L('days', 'روز')}`} />
      <div className="mb-3 flex flex-wrap gap-2 text-sm text-text-primary">
        <select aria-label={L('Location', 'موقعیت')} value={site} onChange={(e) => setSite(e.target.value)} disabled={!data?.sites?.some(Boolean)}
          className="min-h-11 max-w-xs rounded-lg border border-border bg-transparent px-3 disabled:opacity-50">
          <option value="">{L('All locations', 'همه‌ی موقعیت‌ها')}</option>
          {[...new Set(data?.sites?.filter(Boolean))].sort().map((v) => <option key={v} value={v}>{v}</option>)}
        </select>
        {isOwner && (
          <select aria-label={L('View as', 'نمایش به‌عنوان')} value={viewAs} onChange={(e) => { setViewAs(e.target.value as typeof viewAs); setReport(''); }}
            className="min-h-11 rounded-lg border border-border bg-transparent px-3">
            <option value="owner">{L('Owner', 'مالک')}</option>
            <option value="technician">{L('Technician', 'تکنسین')}</option>
            <option value="csr">CSR</option>
          </select>
        )}
      </div>
      {(sim === 'offline' || sim === 'stale') && <StatusDot tone="warning" label={sim === 'offline' ? L('Offline', 'آفلاین') : L('Data may be out of date', 'داده ممکن است قدیمی باشد')} />}
      <nav className="mb-4 flex gap-1 overflow-x-auto border-b border-border">
        {TABS.map((t) => (
          <button key={t} type="button" aria-current={t === tab ? 'page' : undefined} onClick={() => setParams({ tab: t })}
            className={`min-h-11 whitespace-nowrap border-b-2 px-3.5 text-sm font-medium ${t === tab ? 'border-cta text-text-primary' : 'border-transparent text-text-secondary'}`}>
            {names[t]}
          </button>
        ))}
      </nav>

      {tab === 'spec' ? (
        <SpecTab fa={fa} />
      ) : tab === 'report' ? (
        !canExport ? (
          <EmptyNote>{L('You do not have access to export.', 'به خروجی گرفتن دسترسی ندارید.')}</EmptyNote>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <Button variant="primary" loading={busy} disabled={!ownerId} onClick={() => void prepare()}>{L('Prepare report', 'آماده‌سازی گزارش')}</Button>
              {report && <Button onClick={download}>{L('Download Markdown', 'دانلود Markdown')}</Button>}
            </div>
            {error && failed}
            {report && chart.length > 0 && (
              <figure className="space-y-2 rounded-xl border border-border p-4">
                <figcaption className="text-sm font-medium text-text-primary">{L('Leak cases by equipment', 'پرونده‌های نشت به تفکیک تجهیز')}</figcaption>
                {chart.map(([label, n]) => (
                  <div key={label} className="flex items-center gap-2 text-xs text-text-secondary">
                    <span className="w-32 truncate">{label}</span>
                    <span className="flex-1"><span className="block h-2 rounded bg-cta" style={{ width: `${(n / chart[0][1]) * 100}%` }} /></span>
                    <span className="tabular-nums">{n}</span>
                  </div>
                ))}
              </figure>
            )}
            {report && <pre className="whitespace-pre-wrap rounded-xl border border-border p-4 text-xs text-text-primary">{report}</pre>}
          </div>
        )
      ) : error || sim === 'error' ? (
        failed
      ) : (
        <div className="space-y-4">
          {data && (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {data.kpis.map(([label, value]) => <Stat key={label} label={label} value={String(value)} />)}
            </div>
          )}
          {data?.truncated && <StatusDot tone="warning" label={L('Results are truncated.', 'همه‌ی نتایج نمایش داده نشده.')} />}
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} aria-label={L('Search', 'جستجو')} placeholder={L('Search', 'جستجو')}
            className="min-h-11 w-full max-w-xs rounded-lg border border-border bg-transparent px-3 text-sm text-text-primary" />
          <DataTable
            caption={names[tab]}
            loading={!data || sim === 'loading'}
            rows={sim === 'empty' || sim === 'loading' ? [] : rows}
            getRowId={(r) => r.id}
            sort={sort}
            onSortChange={setSort}
            minWidth={640}
            empty={<EmptyNote>{L('No records to show.', 'رکوردی برای نمایش نیست.')}</EmptyNote>}
            columns={(data?.head ?? ['…']).map((header, i) => ({
              key: String(i),
              header,
              sortable: true,
              cell: (r: { cells: Cell[] }) => {
                const c = r.cells[i];
                return typeof c === 'object' ? <StatusDot tone={c.tone} label={c.label} /> : c;
              },
            }))}
          />
          {tab === 'refrigerant' && viewAs !== 'csr' && data?.jobs && <CloseJobCard jobs={data.jobs} fa={fa} />}
        </div>
      )}
      {import.meta.env.DEV && <DevPanel sim={sim} onChange={setSim} />}
      </>
      )}
    </DashboardLayout>
  );
}
