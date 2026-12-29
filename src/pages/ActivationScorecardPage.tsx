/** /dashboard/activation — live scorecard built only from this account's data. */
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { DashboardLayout } from '@/components/DashboardNav';
import { Button } from '@/components/ui/Button';
import { PageHeader } from '@/components/ui/PageHeader';
import { useAuth } from '@/contexts/AuthContext';
import { useGettingStarted } from '@/hooks/useGettingStarted';
import { FUNNEL_LABELS, FUNNEL_ORDER, type FunnelEvent } from '@/lib/activation';
import { ActivationWizard } from '@/components/ActivationWizard';
import { DECISIONS, EXPERIMENTS, PREMORTEM, USER_TESTS } from '@/lib/activationPlan';
import { byArea, tally, toMarkdown, VERDICT, type Verdict } from '@/lib/activationScorecard';
import { isStuck, track } from '@/lib/activationUi';
import { supabase } from '@/lib/supabase';

const TABS = [['scorecard', 'Scorecard'], ['events', 'Milestones'], ['risks', 'Open risks'], ['adr', 'ADR'], ['premortem', 'Premortem'], ['tests', 'Experiments']] as const;
const STAFF_TABS: readonly string[] = ['adr', 'premortem', 'tests'];
type Tab = (typeof TABS)[number][0];
const TONE: Record<Verdict, string> = { PASS: 'text-success', FAIL: 'text-danger', SKIPPED: 'text-text-secondary', 'NOT CHECKED': 'text-warning' };
const CARD = 'rounded-2xl border border-border bg-bg-secondary p-4 shadow-card dark:shadow-card-dark';

function Table({ head, rows }: { head: string[]; rows: React.ReactNode[][] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[32rem] text-start text-sm">
        <thead><tr>{head.map((h) => <th key={h} scope="col" className="border-b border-border p-2 font-semibold text-text-primary">{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className="border-b border-border p-2 align-top text-text-secondary">{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

/** UI gate only: these notes ship in the JS bundle and contain no secrets or account data. */
function useIsStaff() {
  const { user } = useAuth();
  const [staff, setStaff] = useState(false);
  useEffect(() => {
    let live = true;
    setStaff(false);
    if (user?.id) void supabase.from('profiles').select('is_staff').eq('id', user.id).maybeSingle()
      .then(({ data }) => { if (live) setStaff(Boolean(data?.is_staff)); });
    return () => { live = false; };
  }, [user?.id]);
  return staff;
}

function Milestones() {
  const { profile, teamMember, isOwner } = useAuth();
  const ownerId = isOwner ? profile?.id : teamMember?.account_owner_id;
  const [rows, setRows] = useState<Map<string, string> | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    if (!ownerId) return;
    setFailed(false);
    // Explicit owner filter: staff RLS can read every account.
    const { data, error } = await supabase.from('activation_events').select('event,occurred_at').eq('account_owner_id', ownerId);
    if (error) return setFailed(true);
    setRows(new Map((data as { event: FunnelEvent; occurred_at: string }[]).map((r) => [r.event, r.occurred_at])));
  }, [ownerId]);
  useEffect(() => { void load(); }, [load]);

  if (failed) return <div role="alert" className={CARD}>Couldn’t load milestones. <Button size="sm" variant="secondary" onClick={() => void load()}>Try again</Button></div>;
  if (!rows) return <p role="status" className="text-sm text-text-secondary">Loading milestones…</p>;
  return (
    <div className={CARD}>
      <Table head={['Milestone', 'Reached']} rows={FUNNEL_ORDER.map((e) => {
        const at = rows.get(e);
        return [FUNNEL_LABELS[e], at ? new Date(at).toLocaleString() : 'Not recorded'];
      })} />
    </div>
  );
}

export function ActivationScorecardPage() {
  const navigate = useNavigate();
  const { status, steps, summary, refresh, refreshing, skipStep, unskipStep } = useGettingStarted();
  const [tab, setTab] = useState<Tab>('scorecard');
  const [filter, setFilter] = useState<Verdict | 'ALL'>('ALL');
  const [copy, setCopy] = useState('');
  const staff = useIsStaff();
  const t = tally(steps);
  const next = summary.next;
  const { profile, teamMember, isOwner } = useAuth();
  const ownerId = isOwner ? profile?.id : teamMember?.account_owner_id;
  const [stuck, setStuck] = useState(false);
  const nextKey = next?.key;
  useEffect(() => {
    let live = true;
    setStuck(false);
    if (ownerId && nextKey) void isStuck(ownerId, nextKey).then((v) => { if (live) setStuck(v); });
    return () => { live = false; };
  }, [ownerId, nextKey]);

  const copyMarkdown = async () => {
    try { await navigator.clipboard.writeText(toMarkdown(steps)); setCopy('Copied'); }
    catch { setCopy('Copy was blocked by the browser'); }
  };

  return (
    <DashboardLayout activeLabel="Activation">
      <div className="mx-auto max-w-5xl space-y-4">
        <PageHeader title="Activation scorecard" context="Measured from your account data"
          controls={<Button size="sm" variant="secondary" loading={refreshing} onClick={() => void refresh()}>Refresh</Button>} />
        <div role="group" aria-label="Views" className="flex gap-1 overflow-x-auto">
          {TABS.filter(([k]) => staff || !STAFF_TABS.includes(k)).map(([k, label]) => <Button key={k} size="sm" variant={tab === k ? 'primary' : 'ghost'} aria-pressed={tab === k} onClick={() => setTab(k)}>{label}</Button>)}
        </div>

        {staff && (tab === 'adr' || tab === 'premortem' || tab === 'tests') ? (
          <div className={CARD} dir="rtl" lang="fa">
            {tab === 'tests' ? <><Table head={['فرضیه', 'معیار', 'مدت', 'ریسک']} rows={EXPERIMENTS} /><Table head={['شرکت‌کننده', 'سؤال']} rows={USER_TESTS} /></>
              : tab === 'adr'
              ? <Table head={['تصمیم', 'گزینه‌ها', 'انتخاب', 'چه از دست دادیم', 'شرط بازبینی']} rows={DECISIONS} />
              : <Table head={['چرا شکست می‌خورد', 'احتمال (تخمین)', 'اثر (تخمین)', 'پیشگیری', 'نشانه‌ی هشدار', 'مسئول']} rows={PREMORTEM} />}
          </div>
        ) : tab === 'events' ? <Milestones /> : status === 'loading' ? (
          <p role="status" className="text-sm text-text-secondary">Checking your account…</p>
        ) : status === 'error' ? (
          <p role="alert" className={CARD}>We couldn’t check your account. Use Refresh to try again.</p>
        ) : tab === 'risks' ? (
          <div className={CARD}>
            {t.fail + t.open === 0 ? <p className="text-sm text-text-secondary">No open setup risks.</p> : (
              <Table head={['Step', 'Status', 'Why it matters']} rows={steps.filter((s) => s.status !== 'done').map((s) => [s.title, VERDICT[s.status], s.description])} />
            )}
          </div>
        ) : (
          <>
            <ActivationWizard steps={steps} ownerId={ownerId} isOwner={isOwner} />
            <section className={CARD}>
              <p className="text-base font-semibold text-text-primary">{t.score === null ? 'Not enough data to score' : `Score: ${t.score} / 100`}</p>
              <p className="text-sm text-text-secondary">{t.pass} passed, {t.fail} to do, {t.openPct}% not evaluated</p>
              <div role="progressbar" aria-label="Score" aria-valuemin={0} aria-valuemax={100} aria-valuenow={t.score ?? 0} className="mt-2 h-2 overflow-hidden rounded-full bg-border">
                <div className="h-full bg-accent" style={{ width: `${t.score ?? 0}%` }} />
              </div>
              {next && (
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <span className="text-sm text-text-primary">Next step: {next.title}</span>
                  <Button size="sm" onClick={() => { void track(ownerId, 'act_step_cta_clicked', next.key); navigate(next.href); }}>{next.cta}</Button>
                  {next.skippable && <Button size="sm" variant="ghost" onClick={() => { void track(ownerId, 'act_step_skipped', next.key); skipStep(next.key); }}>Skip</Button>}
                </div>
              )}
              {next && stuck && <p role="status" className="mt-3 text-sm text-text-secondary">This step has been waiting for a while. A test call or a hand from our team can help.</p>}
              {next && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {isOwner && <Button size="sm" variant="secondary" onClick={() => { void track(ownerId, 'act_test_call_opened', next.key); navigate('/onboarding/first-call'); }}>Try a test call</Button>}
                  <Button size="sm" variant="ghost" onClick={() => { void track(ownerId, 'act_help_requested', next.key); navigate('/onboarding/concierge'); }}>Get setup help</Button>
                </div>
              )}
            </section>
            <section className={CARD}>
              <Table head={['Area', 'PASS', 'FAIL', 'Not evaluated', 'Score']} rows={byArea(steps).map((a) => [a.title, a.pass, a.fail, a.open, a.score === null ? '—' : `${a.score}%`])} />
            </section>
            <section className={CARD}>
              <div className="mb-3 flex flex-wrap gap-1">
                {(['ALL', 'PASS', 'FAIL', 'SKIPPED', 'NOT CHECKED'] as const).map((f) => <Button key={f} size="xs" variant={filter === f ? 'primary' : 'ghost'} aria-pressed={filter === f} onClick={() => setFilter(f)}>{f}</Button>)}
                <Button size="xs" variant="secondary" onClick={() => void copyMarkdown()}>Copy Markdown</Button>
                <span role="status" className="text-xs text-text-secondary">{copy}</span>
              </div>
              <Table head={['Item', 'Status', 'Action']} rows={steps.filter((s) => filter === 'ALL' || VERDICT[s.status] === filter).map((s) => [
                s.title,
                <span className={`font-semibold ${TONE[VERDICT[s.status]]}`}>{VERDICT[s.status]}</span>,
                s.status === 'skipped' ? <Button size="xs" variant="ghost" onClick={() => unskipStep(s.key)}>Undo skip</Button>
                  : <Button size="xs" variant="ghost" onClick={() => navigate(s.href)}>Open</Button>,
              ])} />
            </section>
          </>
        )}
      </div>
    </DashboardLayout>
  );
}
