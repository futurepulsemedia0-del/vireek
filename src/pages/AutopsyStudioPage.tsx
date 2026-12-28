// /dashboard/autopsy-studio — one read view over job autopsy, revenue autopsy, counterfactuals and equipment exposure.
import i18n from 'i18next';
import { useTranslation } from 'react-i18next';
import { createTask } from '@/lib/tasksApi';
import { emptyDraft } from '@/lib/tasks';
import { fetchStudioJobs, findContradictions, callbackDrift, firstTimeFix, type StudioJob } from '@/lib/autopsyStudioExtras';
import { useCallback, useEffect, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { DashboardLayout } from '@/components/DashboardNav';
import { Card } from '@/components/ui/Card';
import { PageHeader } from '@/components/ui/PageHeader';
import { useToast } from '@/contexts/ToastContext';
import { fetchJobAutopsyCases, runJobAutopsy, setReportReviewed, computeJobAutopsyPatterns, formatCents, ROOT_CAUSE_LABELS } from '@/lib/jobAutopsy';
import { fetchFindings, buildPatternLibrary, ROOT_CAUSE_LABELS as REVENUE_LABELS } from '@/lib/revenueAutopsy';
import { fetchCounterfactuals } from '@/lib/counterfactuals';
import { fetchMyExposure, humanizeKey } from '@/lib/failureAtlas';
import { buildHypotheses, buildWaterfall, estimateRecoverable } from '@/lib/autopsyStudio';

const FA: Record<string, string> = {
  'Autopsy & Causality Studio': 'استودیوی کالبدشکافی و علیت',
  'Why did it happen? What if we had acted differently?': 'چرا این اتفاق افتاد؟ اگر طور دیگری عمل می‌کردیم چه؟',
  'Job autopsy': 'کالبدشکافی کار',
  'Revenue autopsy': 'کالبدشکافی درآمد',
  'Hypotheses': 'فرضیه‌ها',
  'What if': 'اگر…',
  'Failure atlas': 'اطلس شکست',
  'Signals': 'شاخص‌ها',
  'Studio views': 'نماهای استودیو',
  'Could not load this section.': 'این بخش بارگذاری نشد.',
  'Retry': 'تلاش دوباره',
  'Loading…': 'در حال بارگذاری…',
  'No completed job has cost more than expected yet.': 'هنوز کاری گران‌تر از حد انتظار تمام نشده است.',
  'Blameless view: system conditions only, no names.': 'نگاه بدون سرزنش: فقط شرایط سیستم، بدون نام.',
  'Job': 'کار',
  'Run autopsy': 'اجرای کالبدشکافی',
  'Analyzing…': 'در حال تحلیل…',
  'Autopsy complete': 'کالبدشکافی انجام شد',
  'Cost over expected': 'هزینه‌ی مازاد',
  'Expected': 'مورد انتظار',
  'Actual': 'واقعی',
  'AI estimate. Check before acting.': 'تخمین AI است؛ پیش از اقدام بررسی کنید.',
  'Reviewed (undo)': 'بازبینی شد (بازگردانی)',
  'Mark as reviewed': 'علامت بازبینی',
  'Review updated': 'وضعیت بازبینی ثبت شد',
  'That did not work. Please try again.': 'انجام نشد. دوباره تلاش کنید.',
  'How did lost revenue change?': 'درآمد ازدست‌رفته چه تغییری کرد؟',
  'Previous 30 days to last 30 days. A split by detected cause; it shows what moved, not why.': '۳۰ روز قبل تا ۳۰ روز اخیر. تفکیک بر اساس علت تشخیص‌داده‌شده؛ نشان می‌دهد چه چیزی حرکت کرد، نه چرا.',
  'Previous 30 days': '۳۰ روز قبل',
  'Last 30 days': '۳۰ روز اخیر',
  'Review the individual cases': 'بررسی تک‌تک موارد',
  'Competing hypotheses': 'فرضیه‌های رقیب',
  '“Probable cause” needs 3+ reviewed cases and an average share of 40% or more.': '«علت محتمل» به ۳ مورد بازبینی‌شده یا بیشتر و سهم متوسط دست‌کم ۴۰٪ نیاز دارد.',
  'Hypothesis': 'فرضیه',
  'Cases': 'موارد',
  'Reviewed': 'بازبینی‌شده',
  'Average share': 'سهم متوسط',
  'Status': 'وضعیت',
  'Run autopsies on jobs to build hypotheses.': 'برای ساخت فرضیه، کارها را کالبدشکافی کنید.',
  'Probable cause': 'علت محتمل',
  'Related, not proven': 'مرتبط، ثابت‌نشده',
  'What we don’t know yet': 'آنچه هنوز نمی‌دانیم',
  'Cost that could be avoided': 'هزینه‌ی قابل اجتناب',
  'An estimate from the AI reports’ recoverable amounts, not a promise.': 'تخمینی از گزارش‌های AI است، نه وعده.',
  'Recorded what-ifs': 'تحلیل‌های ثبت‌شده‌ی «اگر»',
  'Question': 'پرسش',
  'Confidence': 'اطمینان',
  'Sample': 'نمونه',
  'No what-if analyses yet.': 'هنوز تحلیلی ثبت نشده است.',
  'Open the Counterfactual Library': 'بازکردن Counterfactual Library',
  'Repeating patterns, by cost': 'الگوهای تکرارشونده بر اساس هزینه',
  'Pattern': 'الگو',
  'Prevention': 'پیشگیری',
  'No patterns yet.': 'هنوز الگویی نیست.',
  'Equipment at risk': 'تجهیز در خطر',
  'Equipment': 'تجهیز',
  'Failure mode': 'نوع خرابی',
  'Failure rate': 'نرخ خرابی',
  'Risk': 'ریسک',
  'No equipment exposure found.': 'تجهیز در معرض خطری پیدا نشد.',
  'Open the Global Failure Atlas': 'بازکردن Global Failure Atlas',
};
const isFa = () => i18n.language?.startsWith('fa');
const tr = (en: string) => (isFa() ? FA[en] ?? en : en);
const tr2 = (en: string, fa: string) => (isFa() ? fa : en);

const TABS = [['job', 'Job autopsy'], ['revenue', 'Revenue autopsy'], ['hypotheses', 'Hypotheses'], ['what-if', 'What if'], ['atlas', 'Failure atlas'], ['signals', 'Signals']] as const;
type TabId = (typeof TABS)[number][0];
const BTN = 'focus-ring min-h-11 rounded-lg border border-border-default px-4 text-sm font-semibold text-text-primary disabled:opacity-50';
const NOTE = 'text-sm text-text-secondary';
const H2 = 'mb-1 text-base font-semibold text-text-primary';

function useLoad<T>(load: () => Promise<T>) {
  const [state, setState] = useState<{ data?: T; failed?: boolean }>({});
  const reload = useCallback(() => {
    load().then((data) => setState({ data }), () => setState({ failed: true }));
  }, [load]);
  useEffect(reload, [reload]);
  return { ...state, reload };
}

/** Each source fails on its own, so one broken query never blanks the page. */
function Gate<T>({ source, children }: { source: { data?: T; failed?: boolean; reload: () => void }; children: (data: T) => ReactNode }) {
  if (source.failed) {
    return (
      <Card padding="md" error role="alert">
        <p className={NOTE}>{tr('Could not load this section.')}</p>
        <button type="button" className={`${BTN} mt-3`} onClick={source.reload}>{tr('Retry')}</button>
      </Card>
    );
  }
  if (source.data === undefined) return <p className={NOTE} role="status">{tr('Loading…')}</p>;
  return <>{children(source.data)}</>;
}

function Table({ head, rows, empty }: { head: string[]; rows: ReactNode[][]; empty: string }) {
  if (rows.length === 0) return <p className={NOTE}>{empty}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead><tr>{head.map((h) => <th key={h} scope="col" className="border-b border-border-default p-2 text-start text-xs font-medium text-text-secondary">{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className="border-b border-border-default p-2 align-top text-text-primary">{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

function Bar({ label, from, size, max, value }: { label: string; from: number; size: number; max: number; value: string }) {
  return (
    <div className="grid grid-cols-[1fr_auto] items-center gap-2 text-sm sm:grid-cols-[10rem_1fr_7rem]">
      <span className="text-text-primary">{label}</span>
      <div className="relative order-3 col-span-2 h-5 sm:order-none sm:col-span-1" aria-hidden="true">
        <div className="absolute top-0.5 h-4 rounded bg-accent-primary" style={{ insetInlineStart: `${(from / max) * 100}%`, width: `${Math.max((size / max) * 100, 0.8)}%` }} />
      </div>
      <span className="text-end font-medium tabular-nums text-text-primary">{value}</span>
    </div>
  );
}

function Orb() {
  return (
    <svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true" className="mb-2">
      <circle cx="20" cy="20" r="19" fill="none" className="stroke-border-default" />
      {[10, 18, 24, 18, 10].map((h, i) => (
        <rect key={i} x={8 + i * 5} y={20 - h / 2} width="3" height={h} rx="1.5"
          className={i === 2 ? 'fill-accent-primary motion-safe:animate-pulse' : 'fill-text-secondary'} />
      ))}
    </svg>
  );
}

function Timeline({ job }: { job?: StudioJob }) {
  if (!job) return null;
  const stages: [string, string | null][] = [
    [tr2('Call', 'تماس'), job.called_at], [tr2('Booking', 'رزرو'), job.created_at], [tr2('Scheduled', 'زمان‌بندی'), job.scheduled_datetime],
    [tr2('Arrival', 'ورود'), job.arrival_confirmed_at], [tr2('Work completed', 'پایان کار'), job.completed_at],
  ];
  return (
    <ol className="my-3 divide-y divide-border-default">
      {stages.map(([label, at]) => {
        const late = at !== null && at === job.arrival_confirmed_at && job.scheduled_datetime !== null && Date.parse(at) > Date.parse(job.scheduled_datetime) + 15 * 60000;
        return (
          <li key={label} className={`grid grid-cols-[8rem_1fr] gap-3 p-2 text-sm ${late ? 'rounded-lg bg-warning-subtle' : ''}`}>
            <span className="text-text-primary">{label}{late ? ` · ${tr2('Deviation', 'انحراف')}` : ''}</span>
            <span className="text-text-secondary">{at ? new Date(at).toLocaleString(i18n.language) : tr2('Not recorded', 'ثبت نشده')}</span>
          </li>
        );
      })}
      <li className="p-2 text-sm text-text-secondary">{tr2('Payment', 'پرداخت')}: {job.invoice_status}</li>
    </ol>
  );
}

function Signals({ rows }: { rows: StudioJob[] }) {
  const d = callbackDrift(rows);
  const max = Math.max(5, ...d.months.map((m) => m.rate ?? 0));
  return (
    <>
      <Card padding="md">
        <h2 className={H2}>{tr2('Callback rate by month', 'نرخ Callback ماهانه')}</h2>
        {d.alert && <p className="text-sm text-warning">{tr2('First alert', 'اولین هشدار')}: {d.alert}</p>}
        <div className="mt-3 space-y-2">
          {d.months.map((m) => <Bar key={m.key} label={m.key} from={0} size={m.rate ?? 0} max={max} value={m.rate === null ? '—' : `${m.rate}%`} />)}
        </div>
      </Card>
      <Card padding="md">
        <h2 className={H2}>{tr2('First-time fix by service type', 'حل در بار اول بر اساس نوع سرویس')}</h2>
        <Table head={[tr2('Service type', 'نوع سرویس'), tr('Cases'), 'FTF']} empty="—"
          rows={firstTimeFix(rows).map((r) => [r.type, r.count < 5 ? `${r.count} (${tr2('small sample', 'نمونه‌ی کم')})` : r.count, `${r.ftf}%`])} />
      </Card>
    </>
  );
}

export function AutopsyStudioPage() {
  const { toast } = useToast();
  useTranslation(); // re-render on language change
  const studio = useLoad(fetchStudioJobs);
  const [dev, setDev] = useState(false);
  const [sim, setSim] = useState<'ok' | 'loading' | 'error'>('ok');
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const onKey = (e: globalThis.KeyboardEvent) => { if (e.altKey && e.code === 'KeyD') setDev((v) => !v); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const simulate = <T,>(src: { data?: T; failed?: boolean; reload: () => void }) =>
    sim === 'ok' ? src : { data: undefined, failed: sim === 'error', reload: () => setSim('ok') };
  const { hash } = useLocation();
  const navigate = useNavigate();
  const tab: TabId = TABS.find(([id]) => `#${id}` === hash)?.[0] ?? 'job';
  const jobs = useLoad(fetchJobAutopsyCases);
  const findings = useLoad(fetchFindings);
  const whatIfs = useLoad(fetchCounterfactuals);
  const exposure = useLoad(fetchMyExposure);
  const [jobId, setJobId] = useState('');
  const [busy, setBusy] = useState(false);
  const [strength, setStrength] = useState(60);

  const act = async (work: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await work();
      jobs.reload();
      toast(done, 'success');
    } catch {
      toast(tr('That did not work. Please try again.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const onTabKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const rtl = document.documentElement.dir === 'rtl';
    const step = (e.key === 'ArrowRight') !== rtl ? 1 : -1;
    const next = TABS[(TABS.findIndex(([id]) => id === tab) + step + TABS.length) % TABS.length][0];
    navigate({ hash: next }, { replace: true });
    document.getElementById(`tab-${next}`)?.focus();
  };

  return (
    <DashboardLayout activeLabel="Autopsy Studio">
      <div dir={isFa() ? 'rtl' : 'ltr'}>
      <Orb />
      <PageHeader
        controls={<button type="button" className={BTN} disabled={!findings.data} onClick={() => {
          const w = buildWaterfall(buildPatternLibrary(findings.data ?? []));
          const text = `${tr2('Lost revenue, previous 30 days', 'درآمد ازدست‌رفته، ۳۰ روز قبل')}: ${formatCents(w.prev)} → ${tr('Last 30 days')}: ${formatCents(w.curr)}`;
          navigator.clipboard.writeText(text).then(() => toast(tr2('Copied', 'کپی شد'), 'success'), () => toast(text, 'error'));
        }}>{tr2('Copy masked summary', 'کپی خلاصه‌ی ماسک‌شده')}</button>} title={tr('Autopsy & Causality Studio')} context={tr('Why did it happen? What if we had acted differently?')} />
      <div role="tablist" aria-label={tr('Studio views')} onKeyDown={onTabKey} className="my-4 flex gap-1 overflow-x-auto border-b border-border-default pb-2">
        {TABS.map(([id, label]) => (
          <button key={id} id={`tab-${id}`} type="button" role="tab" aria-selected={tab === id} aria-controls="studio-panel" tabIndex={tab === id ? 0 : -1}
            onClick={() => navigate({ hash: id }, { replace: true })}
            className={`focus-ring min-h-11 whitespace-nowrap rounded-lg px-4 text-sm ${tab === id ? 'bg-bg-tertiary font-semibold text-text-primary' : 'text-text-secondary'}`}>
            {tr(label)}
          </button>
        ))}
      </div>

      <div id="studio-panel" role="tabpanel" aria-labelledby={`tab-${tab}`} className="space-y-5">
        {tab === 'job' && (
          <Gate source={simulate(jobs)}>{(cases) => {
            const job = cases.find((c) => c.job_id === jobId) ?? cases[0];
            if (!job) return <p className={NOTE}>{tr('No completed job has cost more than expected yet.')}</p>;
            const report = job.report;
            const name = (c: typeof job) => `${c.service_type ?? tr('Job')} · ${c.completed_at?.slice(0, 10) ?? '—'} · ${c.job_id.slice(0, 8)}`;
            return (
              <div className="grid gap-5 lg:grid-cols-2">
                <Card padding="md">
                  <h2 className={H2}>{tr('Job autopsy')}</h2>
                  <p className={NOTE}>{tr('Blameless view: system conditions only, no names.')}</p>
                  <select aria-label={tr('Job')} value={job.job_id} onChange={(e) => setJobId(e.target.value)} className={`${BTN} my-3 w-full bg-bg-secondary`}>
                    {cases.map((c) => <option key={c.job_id} value={c.job_id}>{name(c)}</option>)}
                  </select>
                  <Gate source={simulate(studio)}>{(rows) => <Timeline job={rows.find((r) => r.id === job.job_id)} />}</Gate>
                  {report ? (
                    <ol className="divide-y divide-border-default">
                      {report.root_causes.map((rc) => (
                        <li key={rc.category} className="py-3">
                          <Bar label={ROOT_CAUSE_LABELS[rc.category]} from={0} size={rc.pct} max={100} value={`${rc.pct}%`} />
                          <p className={NOTE}>{rc.evidence}</p>
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <button type="button" className={BTN} disabled={busy} onClick={() => void act(() => runJobAutopsy(job.job_id), tr('Autopsy complete'))}>
                      {busy ? tr('Analyzing…') : tr('Run autopsy')}
                    </button>
                  )}
                </Card>
                <Card padding="md">
                  <h2 className={H2}>{tr('Cost over expected')}</h2>
                  <p className="font-display text-4xl text-text-primary">{formatCents(job.variance_cents)}</p>
                  <p className={NOTE}>{tr('Expected')} {formatCents(job.expected_cost_cents)} · {tr('Actual')} {formatCents(job.actual_cost_cents)}</p>
                  {report && (
                    <div className="mt-4 space-y-3 text-sm text-text-primary">
                      {report.ai_summary && <p>{report.ai_summary}</p>}
                      {report.counterfactual_summary && <p>{report.counterfactual_summary}</p>}
                      {report.recommended_prevention_action && <p className="font-semibold">{report.recommended_prevention_action}</p>}
                      <button type="button" className={`${BTN} me-2`} disabled={busy} onClick={() => void act(() => createTask({
                        ...emptyDraft(), jobId: job.job_id,
                        title: (report.recommended_prevention_action ?? tr2('Follow up on job autopsy', 'پیگیری کالبدشکافی کار')).slice(0, 120),
                        description: report.counterfactual_summary ?? '',
                      }, null), tr2('Action created', 'اقدام ایجاد شد'))}>{tr2('Create action', 'ایجاد اقدام')}</button>
                      <Link className="focus-ring me-2 text-sm underline" to="/dashboard/callback-root-cause">{tr2('Link to playbook', 'پیوند به Playbook')}</Link>
                      <p className={NOTE}>{tr('AI estimate. Check before acting.')} ({report.confidence})</p>
                      <button type="button" className={BTN} disabled={busy} aria-pressed={report.reviewed}
                        onClick={() => void act(() => setReportReviewed(report.id, !report.reviewed), tr('Review updated'))}>
                        {report.reviewed ? tr('Reviewed (undo)') : tr('Mark as reviewed')}
                      </button>
                    </div>
                  )}
                </Card>
              </div>
            );
          }}</Gate>
        )}

        {tab === 'revenue' && (
          <Gate source={simulate(findings)}>{(list) => {
            const w = buildWaterfall(buildPatternLibrary(list));
            const pct = w.prev ? Math.round(((w.curr - w.prev) / w.prev) * 100) : null;
            return (
              <Card padding="md">
                <h2 className={H2}>{tr('How did lost revenue change?')}</h2>
                <p className="font-display text-4xl text-text-primary">{pct === null ? '—' : `${pct > 0 ? '+' : ''}${pct}%`}</p>
                <p className={NOTE}>{tr('Previous 30 days to last 30 days. A split by detected cause; it shows what moved, not why.')}</p>
                <div className="my-4 space-y-2">
                  <Bar label={tr('Previous 30 days')} from={0} size={w.prev} max={w.max} value={formatCents(w.prev)} />
                  {w.steps.map((s) => <Bar key={s.cause} label={REVENUE_LABELS[s.cause]} from={s.from} size={s.size} max={w.max} value={`${s.delta > 0 ? '+' : '−'}${formatCents(s.size)}`} />)}
                  <Bar label={tr('Last 30 days')} from={0} size={w.curr} max={w.max} value={formatCents(w.curr)} />
                </div>
                <Link className="focus-ring text-sm underline" to="/dashboard/revenue-autopsy">{tr('Review the individual cases')}</Link>
              </Card>
            );
          }}</Gate>
        )}

        {tab === 'hypotheses' && (
          <Gate source={simulate(jobs)}>{(cases) => (
            <>
              <Card padding="md">
                <h2 className={H2}>{tr('Competing hypotheses')}</h2>
                <p className={`${NOTE} mb-3`}>{tr('“Probable cause” needs 3+ reviewed cases and an average share of 40% or more.')}</p>
                <Table head={[tr('Hypothesis'), tr('Cases'), tr('Reviewed'), tr('Average share'), tr('Status')]} empty={tr('Run autopsies on jobs to build hypotheses.')}
                  rows={buildHypotheses(cases).map((h) => [h.label, h.cases, h.reviewed, `${h.avgShare}%`, h.status === 'probable' ? tr('Probable cause') : tr('Related, not proven')])} />
              </Card>
              <Gate source={simulate(studio)}>{(rows) => {
                const c = findContradictions(rows);
                return (
                  <Card padding="md">
                    <h2 className={H2}>{tr2('Data that disagrees', 'داده‌های متناقض')}</h2>
                    <p className={NOTE}>{tr2('Arrival recorded after completion', 'ورود ثبت‌شده بعد از پایان کار')}: {c.arrivedAfterDone}</p>
                    <p className={NOTE}>{tr2('Completed but not invoiced', 'تمام‌شده ولی بدون invoice')}: {c.doneNotInvoiced}</p>
                  </Card>
                );
              }}</Gate>
              <Card padding="md">
                <h2 className={H2}>{tr('What we don’t know yet')}</h2>
                <p className={NOTE}>{tr2('Jobs not analyzed', 'کارهای تحلیل‌نشده')}: {cases.filter((c) => !c.report).length} · {tr2('Reports not reviewed', 'گزارش‌های بازبینی‌نشده')}: {cases.filter((c) => c.report && !c.report.reviewed).length}</p>
              </Card>
            </>
          )}</Gate>
        )}

        {tab === 'what-if' && (
          <>
            <Gate source={simulate(jobs)}>{(cases) => (
              <Card padding="md">
                <h2 className={H2}>{tr('Cost that could be avoided')}</h2>
                <label className={NOTE} htmlFor="strength">{tr2('How well the prevention actions work', 'اثر اقدام‌های پیشگیرانه')}: {strength}%</label>
                <input id="strength" type="range" min={0} max={100} step={5} value={strength} onChange={(e) => setStrength(Number(e.target.value))} className="min-h-11 w-full" />
                <p className="font-display text-4xl text-text-primary">{formatCents(estimateRecoverable(cases, strength))}</p>
                <p className={NOTE}>{tr('An estimate from the AI reports’ recoverable amounts, not a promise.')}</p>
              </Card>
            )}</Gate>
            <Gate source={whatIfs}>{(items) => (
              <Card padding="md">
                <h2 className={H2}>{tr('Recorded what-ifs')}</h2>
                <Table head={[tr('Question'), tr('Confidence'), tr('Sample')]} empty={tr('No what-if analyses yet.')} rows={items.map((i) => [i.question, i.confidence, i.sample_size])} />
                <Link className="focus-ring mt-3 inline-block text-sm underline" to="/dashboard/counterfactuals">{tr('Open the Counterfactual Library')}</Link>
              </Card>
            )}</Gate>
          </>
        )}

        {tab === 'atlas' && (
          <>
            <Gate source={simulate(jobs)}>{(cases) => (
              <Card padding="md">
                <h2 className={H2}>{tr('Repeating patterns, by cost')}</h2>
                <Table head={[tr('Pattern'), tr('Cases'), tr('Cost over expected'), tr('Prevention')]} empty={tr('No patterns yet.')}
                  rows={[...computeJobAutopsyPatterns(cases)].sort((a, b) => b.totalVarianceCents - a.totalVarianceCents)
                    .map((p) => [p.label, p.jobCount < 3 ? `${p.jobCount} (${tr2('small sample', 'نمونه‌ی کم')})` : p.jobCount, formatCents(p.totalVarianceCents), p.topPreventionAction ?? '—'])} />
              </Card>
            )}</Gate>
            <Gate source={exposure}>{(rows) => (
              <Card padding="md">
                <h2 className={H2}>{tr('Equipment at risk')}</h2>
                <Table head={[tr('Equipment'), tr('Failure mode'), tr('Failure rate'), tr('Risk')]} empty={tr('No equipment exposure found.')}
                  rows={[...rows].sort((a, b) => b.failure_rate_pct - a.failure_rate_pct).slice(0, 20)
                    .map((r) => [[r.make, r.model].filter(Boolean).join(' ') || humanizeKey(r.equipment_type), humanizeKey(r.failure_mode), `${r.failure_rate_pct}%`, humanizeKey(r.risk_band)])} />
                <Link className="focus-ring mt-3 inline-block text-sm underline" to="/dashboard/failure-atlas">{tr('Open the Global Failure Atlas')}</Link>
              </Card>
            )}</Gate>
          </>
        )}
        {tab === 'signals' && <Gate source={simulate(studio)}>{(rows) => <Signals rows={rows} />}</Gate>}
      </div>
      {dev && (
        <Card padding="md" className="mt-5">
          <select aria-label="Simulate state" value={sim} onChange={(e) => setSim(e.target.value as typeof sim)} className={BTN}>
            <option value="ok">Normal</option><option value="loading">Loading</option><option value="error">Error</option>
          </select>
        </Card>
      )}
      </div>
    </DashboardLayout>
  );
}
