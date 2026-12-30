import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Home, Briefcase, RefreshCw, HelpCircle, Navigation, Phone, AlertTriangle } from 'lucide-react';
import { formatTime, mapsLink, nextStatus, telLink, STATUS_ORDER, type JobBrief, type TechnicianJob } from '@/lib/technicianOS';
import { useComplianceStartGuard } from '@/components/jobs/ComplianceStartGuard';
import { SyncStatusIndicator } from '@/components/technician/SyncStatusIndicator';
import { advanceStatusLocal, loadBrief, loadToday } from '@/lib/offline/fieldApi';
import { dismissOp, enqueue, listOutbox } from '@/lib/offline/outbox';
import type { OutboxOp } from '@/lib/offline/db';
import { fetchQualityGateReport } from '@/lib/jobQualityGate';
import { addNoteLocal } from '@/lib/offline/fieldApi';
import { optionTotals, type EstimateOption } from '@/lib/estimates';
import { supabase, type Job } from '@/lib/supabase';
import { createExpertAssistRequest, snapshotFromBrief } from '@/lib/expertAssist';
import { FieldCapturePanel } from '@/components/technician/FieldCapturePanel';
import { VoiceLogPanel } from '@/components/technician/VoiceLogPanel';
import { NameplateScanCard } from '@/components/technician/NameplateScanCard';
import { FieldFormsCard } from '@/components/technician/FieldFormsCard';
import { JobPaymentPanel } from '@/components/technician/JobPaymentPanel';
import { CollectPaymentPanel } from '@/components/technician/CollectPaymentPanel';
import { JobQualityGatePanel } from '@/components/jobs/JobQualityGatePanel';
import { JobCompletionSignature } from '@/components/jobs/JobCompletionSignature';
import { LoneWorkerPanel } from '@/components/safety/LoneWorkerPanel';

const EN = {
  title: 'Vireek Field', today: 'Today', job: 'Job', sync: 'Sync', help: 'Help', next: 'Next job', others: 'Other jobs today',
  nav: 'Navigate', call: 'Call', open: 'Full job details', empty: 'No jobs scheduled today.', loading: 'Loading…',
  loadErr: "Couldn't load your jobs.", retry: 'Try again', saveErr: 'Status was not saved. Try again.', hv: 'High visibility',
  offline: 'No signal. Status changes are saved and sent later.', expert: 'Ask an expert', sent: 'Request sent', expertErr: 'Request failed. Try again.', issues: 'Changes that need attention', discard: 'Keep office version', mine: 'Send mine again', arrived: "I've arrived", gate: 'Photos or checklist are not confirmed. Choose a reason to finish anyway.', reasons: ['Customer in a hurry', 'Camera not working', 'Not needed here'], quote: 'Estimate options', picked: 'Selected by customer', emg: 'Emergency', emgAsk: 'Call 911 now?', yes: 'Call 911', cancel: 'Cancel', confirm: 'Tap again to delete', safety: 'Safety', diagnosis: 'Likely diagnosis on file, severity', noDx: 'No diagnosis on file for this job.',
  go: 'Start driving', arrive: 'Start work', finish: 'Finish job', done: 'Job complete', back: 'Back',
  st: { scheduled: 'Scheduled', en_route: 'En route', in_progress: 'In progress', completed: 'Completed' },
};
const FA: typeof EN = {
  title: 'Vireek Field', today: 'امروز', job: 'کار', sync: 'همگام‌سازی', help: 'کمک', next: 'کار بعدی', others: 'بقیه‌ی کارهای امروز',
  nav: 'مسیریابی', call: 'تماس', open: 'جزئیات کامل کار', empty: 'امروز کاری زمان‌بندی نشده است.', loading: 'در حال بارگذاری…',
  loadErr: 'کارها بارگذاری نشد.', retry: 'دوباره امتحان کنید', saveErr: 'وضعیت ذخیره نشد. دوباره امتحان کنید.', hv: 'دید بالا',
  offline: 'آنتن نیست. وضعیت ذخیره می‌شود و بعداً ارسال می‌شود.', expert: 'کمک از متخصص', sent: 'درخواست ارسال شد', expertErr: 'ارسال نشد. دوباره امتحان کنید.', issues: 'تغییرهای نیازمند بررسی', discard: 'نسخه‌ی دفتر بماند', mine: 'نسخه‌ی من دوباره ارسال شود', arrived: 'رسیدم', gate: 'عکس یا چک‌لیست تأیید نشده است. برای پایان دادن دلیل انتخاب کنید.', reasons: ['مشتری عجله داشت', 'دوربین کار نمی‌کند', 'اینجا لازم نیست'], quote: 'گزینه‌های قیمت', picked: 'انتخاب مشتری', emg: 'کمک اورژانسی', emgAsk: 'همین حالا با ۹۱۱ تماس بگیرم؟', yes: 'تماس با ۹۱۱', cancel: 'انصراف', confirm: 'برای حذف دوباره بزنید', safety: 'ایمنی', diagnosis: 'تشخیص احتمالی ثبت‌شده، شدت', noDx: 'برای این کار تشخیصی ثبت نشده است.',
  go: 'راه افتادم', arrive: 'شروع کار', finish: 'تمام شد', done: 'کار تمام شد', back: 'بازگشت',
  st: { scheduled: 'در انتظار', en_route: 'در راه', in_progress: 'در حال کار', completed: 'انجام شد' },
};
type Tab = 'today' | 'job' | 'sync' | 'help';
const TABS = [['today', Home], ['job', Briefcase], ['sync', RefreshCw], ['help', HelpCircle]] as const;
const card = 'grid gap-2 rounded-xl border border-border bg-bg-secondary p-4';
const btn = 'focus-ring flex min-h-[48px] items-center justify-center gap-2 rounded-lg border border-border px-3 text-sm font-semibold text-text-primary';
const read = (k: string) => { try { return localStorage.getItem(k) === '1'; } catch { return false; } };
const write = (k: string, v: boolean) => { try { localStorage.setItem(k, v ? '1' : '0'); } catch { /* storage blocked */ } };

export function TechnicianFieldPage() {
  const [jobs, setJobs] = useState<TechnicianJob[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<Tab>('today');
  const [picked, setPicked] = useState<string | null>(null);
  const [brief, setBrief] = useState<JobBrief | null>(null);
  const [fa, setFa] = useState(() => read('vf.fa'));
  const [hv, setHv] = useState(() => read('vf.hv'));
  const [online, setOnline] = useState(() => navigator.onLine);
  const { guardStart, complianceDialog } = useComplianceStartGuard();
  const t = fa ? FA : EN;

  const load = useCallback(async () => {
    try { setJobs(await loadToday()); setFailed(false); } catch { setFailed(true); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const update = () => { setOnline(navigator.onLine); if (navigator.onLine) void load(); };
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => { window.removeEventListener('online', update); window.removeEventListener('offline', update); };
  }, [load]);

  const next = jobs?.find((j) => j.job_status !== 'completed') ?? null;
  const current = jobs?.find((j) => j.id === picked) ?? next;
  const currentId = current?.id;
  useEffect(() => {
    setBrief(null);
    if (!currentId) return;
    let live = true;
    loadBrief(currentId).then((b) => { if (live && !b.error) setBrief(b); }).catch(() => undefined);
    return () => { live = false; };
  }, [currentId]);

  const [row, setRow] = useState<Job | null>(null);
  const [issues, setIssues] = useState<OutboxOp[]>([]);
  const [armed, setArmed] = useState<string | null>(null);
  const [expert, setExpert] = useState<'idle' | 'busy' | 'sent' | 'error'>('idle');
  const loadRow = useCallback(async () => {
    if (!currentId) return;
    const { data } = await supabase.from('jobs').select('*').eq('id', currentId).maybeSingle();
    setRow(data as Job | null);
  }, [currentId]);
  useEffect(() => { setRow(null); setExpert('idle'); void loadRow(); }, [loadRow]);
  const loadIssues = useCallback(() => {
    listOutbox().then((ops) => setIssues(ops.filter((o) => o.state !== 'pending'))).catch(() => undefined);
  }, []);
  useEffect(() => { if (tab === 'sync') loadIssues(); }, [tab, loadIssues]);

  async function askExpert() {
    if (!brief || !currentId) return;
    setExpert('busy');
    try { await createExpertAssistRequest(currentId, null, snapshotFromBrief(brief)); setExpert('sent'); } catch { setExpert('error'); }
  }

  const [quote, setQuote] = useState<{ options: EstimateOption[]; tax_percent: number; selected_option_id: string | null } | null>(null);
  const quoteId = row?.quote_id;
  useEffect(() => {
    setQuote(null);
    if (!quoteId) return;
    let live = true;
    void supabase.from('quotes').select('options, tax_percent, selected_option_id').eq('id', quoteId).maybeSingle()
      .then(({ data }) => { if (live) setQuote(data as typeof quote); });
    return () => { live = false; };
  }, [quoteId]);
  const [, setArrivals] = useState(0);
  const [gateFor, setGateFor] = useState<string | null>(null);
  const [emergency, setEmergency] = useState(false);
  const needsArrival = (job: TechnicianJob) => job.job_status === 'en_route' && !read(`vf.arrived.${job.id}`);
  async function retry(op: OutboxOp) {
    await enqueue(op.type, op.job_id, op.payload);
    await dismissOp(op.id);
    loadIssues();
  }

  async function advance(job: TechnicianJob, reason?: string) {
    if (needsArrival(job)) { write(`vf.arrived.${job.id}`, true); setArrivals((n) => n + 1); return; }
    const status = nextStatus(job.job_status);
    if (!status || busy) return;
    setBusy(true);
    setSaveFailed(false);
    try {
      if (status !== 'completed' && !(await guardStart(job.id))) return;
      if (status === 'completed' && !reason) {
        const ok = await fetchQualityGateReport(job.id).then((r) => !r.gaps.includes('photos') && !r.gaps.includes('checklist')).catch(() => false);
        if (!ok) { setGateFor(job.id); setTab('job'); setPicked(job.id); return; }
      }
      if (reason) await addNoteLocal(job.id, `Finished without full checks: ${reason}`);
      await advanceStatusLocal(job.id, status);
      setGateFor(null);
      await load();
    } catch {
      setSaveFailed(true);
    } finally {
      setBusy(false);
    }
  }

  const action = (job: TechnicianJob) => (
    <button type="button" disabled={busy || job.job_status === 'completed'} onClick={() => void advance(job)}
      className={`focus-ring w-full rounded-lg bg-accent px-4 text-lg font-semibold text-white disabled:opacity-50 ${hv ? 'min-h-[72px]' : 'min-h-[64px]'}`}>
      {{ scheduled: t.go, en_route: needsArrival(job) ? t.arrived : t.arrive, in_progress: t.finish, completed: t.done }[job.job_status]}
    </button>
  );
  const summary = (job: TechnicianJob, label: string) => (
    <>
      <div className="flex items-center justify-between gap-2 text-xs text-text-secondary">
        <span>{label} · {formatTime(job.scheduled_datetime)}</span>
        <span className="rounded-md border border-border px-2 py-0.5 font-semibold">{t.st[job.job_status]}</span>
      </div>
      <h2 className="flex items-center gap-2 font-semibold text-text-primary">
        {job.safety_flag && <AlertTriangle className="h-4 w-4 text-danger" aria-label={t.safety} />}{job.service_type || job.customer_name}
      </h2>
      <p className="text-sm text-text-secondary">{job.customer_name}{job.address ? ` · ${job.address}` : ''}</p>
    </>
  );
  const links = (job: TechnicianJob) => (
    <div className="grid grid-cols-2 gap-2">
      {job.address && <a className={btn} href={mapsLink(job.address)} target="_blank" rel="noreferrer"><Navigation className="h-4 w-4" aria-hidden="true" />{t.nav}</a>}
      {brief?.job.id === job.id && brief.customer?.phone && <a className={btn} href={telLink(brief.customer.phone)}><Phone className="h-4 w-4" aria-hidden="true" />{t.call}</a>}
    </div>
  );

  return (
    <div dir={fa ? 'rtl' : 'ltr'} lang={fa ? 'fa' : 'en'} className={`mx-auto flex min-h-screen max-w-[430px] flex-col bg-bg-primary ${hv ? 'text-lg contrast-125' : ''}`}>
      {complianceDialog}
      <header className="flex items-center gap-2 border-b border-border px-4 py-3">
        <Link to="/tech/today" aria-label={t.back} className={btn}><ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" /></Link>
        <h1 className="me-auto font-display text-xl text-text-primary">{t.title}</h1>
        <button type="button" className={btn} onClick={() => { write('vf.fa', !fa); setFa(!fa); }}>{fa ? 'English' : 'فارسی'}</button>
        <button type="button" className={btn} aria-pressed={hv} onClick={() => { write('vf.hv', !hv); setHv(!hv); }}>{t.hv}</button>
      </header>
      {!online && <p role="status" className="bg-bg-secondary px-4 py-2 text-sm text-danger">{t.offline}</p>}
      <main className="grid flex-1 content-start gap-3 p-4">
        {saveFailed && <p role="alert" className="text-sm text-danger">{t.saveErr}</p>}
        {failed && <div className={card} role="alert"><p>{t.loadErr}</p><button type="button" className={btn} onClick={() => void load()}>{t.retry}</button></div>}
        {tab === 'sync' ? (
            <>
              <SyncStatusIndicator />
              {issues.length > 0 && <h2 className="font-semibold text-text-primary">{t.issues}</h2>}
              {issues.map((o) => (
                <div key={o.id} className={card}>
                  <p className="text-sm text-text-primary">{jobs?.find((j) => j.id === o.job_id)?.customer_name} · {o.type} · {o.state}</p>
                  {!o.blob_id && <button type="button" className={btn} onClick={() => void retry(o)}>{t.mine}</button>}
                  <button type="button" className={`${btn} text-danger`} onClick={() => { if (armed !== o.id) { setArmed(o.id); return; } void dismissOp(o.id).then(loadIssues); }}>{armed === o.id ? t.confirm : t.discard}</button>
                </div>
              ))}
            </>
          )
          : jobs === null ? !failed && <p className="text-text-secondary">{t.loading}</p>
          : !current ? <p className={card}>{t.empty}</p>
          : tab === 'today' ? (
            <>
              {next && <><article className={`${card} border-accent`}>{summary(next, t.next)}{links(next)}</article>{action(next)}</>}
              {jobs.length > (next ? 1 : 0) && <h2 className="font-semibold text-text-primary">{t.others}</h2>}
              {jobs.filter((j) => j !== next).map((j) => (
                <button type="button" key={j.id} className={`${card} focus-ring text-start`} onClick={() => { setPicked(j.id); setTab('job'); }}>{summary(j, t.job)}</button>
              ))}
            </>
          ) : tab === 'job' ? (
            <>
              <article className={card}>{summary(current, t.job)}{links(current)}</article>
              <div className="flex gap-1" aria-hidden="true">
                {[1, 2, 3].map((i) => <span key={i} className={`h-1.5 flex-1 rounded ${STATUS_ORDER.indexOf(current.job_status) >= i ? 'bg-accent' : 'bg-border'}`} />)}
              </div>
              {action(current)}
              {gateFor === current.id && current.job_status === 'in_progress' && (
                <div className={card} role="alert">
                  <p className="text-sm text-text-primary">{t.gate}</p>
                  {t.reasons.map((label, i) => <button type="button" key={label} className={btn} disabled={busy} onClick={() => void advance(current, EN.reasons[i])}>{label}</button>)}
                </div>
              )}
              {current.job_status !== 'scheduled' && (
                <div key={current.id} className="grid gap-3">
                  <FieldCapturePanel jobId={current.id} customerName={current.customer_name} />
                  <VoiceLogPanel jobId={current.id} />
                  <NameplateScanCard jobId={current.id} customerId={brief?.customer?.id ?? null} />
                  <FieldFormsCard jobId={current.id} />
                  {row && <JobQualityGatePanel job={row} />}
                  {row && <JobCompletionSignature job={row as unknown as Parameters<typeof JobCompletionSignature>[0]['job']} onChanged={() => void loadRow()} />}
                  {quote && quote.options.length > 0 && (
                    <section className="grid gap-2" aria-label={t.quote}>
                      <h2 className="font-semibold text-text-primary">{t.quote}</h2>
                      {quote.options.map((o) => (
                        <div key={o.id} className={`${card} ${o.id === quote.selected_option_id ? 'border-accent' : ''}`}>
                          <p className="flex justify-between gap-2 font-semibold text-text-primary"><span>{o.name || o.tier}</span><span dir="ltr">${(optionTotals(o, quote.tax_percent).totalCents / 100).toFixed(2)}</span></p>
                          {o.summary && <p className="text-sm text-text-secondary">{o.summary}</p>}
                          {o.id === quote.selected_option_id && <p className="text-xs text-accent">{t.picked}</p>}
                        </div>
                      ))}
                    </section>
                  )}
                  <JobPaymentPanel jobId={current.id} onChanged={() => void loadRow()} />
                  {brief?.job.id === current.id && <CollectPaymentPanel jobId={current.id} invoiceAmount={brief.job.invoice_amount} customerPhone={brief.customer?.phone ?? null} />}
                </div>
              )}
              <Link className={btn} to={`/tech/job/${current.id}`}>{t.open}</Link>
            </>
          ) : (
            <>
              <p className={card}>{brief?.likely_diagnosis ? `${t.diagnosis}: ${brief.likely_diagnosis.severity}` : t.noDx}</p>
              <button type="button" className={btn} disabled={!brief || !online || expert === 'busy' || expert === 'sent'} onClick={() => void askExpert()}>{expert === 'sent' ? t.sent : t.expert}</button>
              {expert === 'error' && <p role="alert" className="text-sm text-danger">{t.expertErr}</p>}
              {emergency ? (
                <div className={card} role="alertdialog" aria-label={t.emg}>
                  <p className="font-semibold text-danger">{t.emgAsk}</p>
                  <a className={`${btn} text-danger`} href="tel:911">{t.yes}</a>
                  <button type="button" className={btn} onClick={() => setEmergency(false)}>{t.cancel}</button>
                </div>
              ) : <button type="button" className={`${btn} text-danger`} onClick={() => setEmergency(true)}>{t.emg}</button>}
              <LoneWorkerPanel key={current.id} jobId={current.id} expectedMinutes={current.expected_duration_minutes} />
              <Link className={`${btn} text-danger`} to="/tech/safety"><AlertTriangle className="h-4 w-4" aria-hidden="true" />{t.safety}</Link>
            </>
          )}
      </main>
      <nav className="sticky bottom-0 grid grid-cols-4 border-t border-border bg-bg-secondary pb-[env(safe-area-inset-bottom)]">
        {TABS.map(([id, Icon]) => (
          <button type="button" key={id} aria-current={tab === id ? 'page' : undefined} onClick={() => { if (id === 'today') setPicked(null); setTab(id); }}
            className={`focus-ring grid min-h-[56px] justify-items-center gap-0.5 py-1.5 text-xs ${tab === id ? 'text-accent' : 'text-text-secondary'}`}>
            <Icon className="h-5 w-5" aria-hidden="true" />{t[id]}
          </button>
        ))}
      </nav>
    </div>
  );
}
