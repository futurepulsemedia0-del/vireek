import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { DashboardLayout } from '@/components/DashboardNav';
import { UsageAlertBanner } from '@/components/billing/UsageAlertBanner';
import { useAuth } from '@/contexts/AuthContext';
import { WonBackCard } from '@/components/dashboard/WonBackCard';
import { useToast } from '@/contexts/ToastContext';
import { useFormat } from '@/hooks/useFormat';
import { useOverviewData, OV_ROW_CAP } from '@/hooks/useOverviewData';
import { useSimpleMode } from '@/hooks/useSimpleMode';
import { useLeakReport } from '@/hooks/useLeakReport';
import { useSystemHealth } from '@/hooks/useSystemHealth';
import { refreshBriefing } from '@/lib/dailyBriefingApi';
import { useOverviewT } from '@/i18n/overviewNamespace';
import { makeFmt } from '@/lib/overview/fmt';
import { buildModel, buildQueue, briefFacts, hasBusinessHours, rangeBounds, type RangeSel, type QueueItem } from '@/lib/overview/model';
import { Skeleton, Header, Strip, ErrorBanner, LiveBar, KpiBand, AttentionCard, BriefCard, NewState, type SetupStep, type Integration } from '@/components/overviewPage/sections';
import { VolumeCard, OutcomesCard, HeatCard, LeakCard } from '@/components/overviewPage/cards';
import { RecentCalls, callBack } from '@/components/overviewPage/RecentCalls';
import { RangePicker } from '@/components/overviewPage/RangePicker';
import { dayLabel, type Ctx } from '@/components/overviewPage/types';
import type { OrbState } from '@/components/overviewPage/ui';
import '@/styles/overview.css';

export function OverviewPage() {
  const nav = useNavigate();
  const { profile, isOwner, permissions } = useAuth();
  const { toast } = useToast();
  const f = useFormat();
  const data = useOverviewData();
  const { t, lang, rtl, assistant } = useOverviewT(data.business?.assistant_name);
  const canMoney = isOwner || !!permissions?.can_view_billing;
  const canHealth = isOwner || !!permissions?.can_manage_numbers || !!permissions?.can_view_billing || !!permissions?.can_edit_business_profile;
  const health = useSystemHealth(canHealth);
  const leak = useLeakReport(60_000);
  const simple = useSimpleMode();

  const [range, setRange] = useState<RangeSel>({ kind: '30d' });
  const [tab, setTab] = useState<'volume' | 'hour'>('volume');
  const [tables, setTables] = useState({ vol: false, out: false, heat: false });
  const [filters, setFilters] = useState<Set<string>>(new Set());
  const [limit, setLimit] = useState(12);
  const [rangeBtn, setRangeBtn] = useState<HTMLButtonElement | null>(null);
  const [retrying, setRetrying] = useState(false);
  const [briefBusy, setBriefBusy] = useState(false);
  const [briefAt, setBriefAt] = useState('');
  const [forceActive, setForceActive] = useState(false);
  const [announce, setAnnounce] = useState('');

  const fmt = useMemo(() => makeFmt(f.locale), [f.locale]);
  const c: Ctx = useMemo(() => ({ t, fmt, lang, rtl, now: data.now, locale: f.locale, canMoney }), [t, fmt, lang, rtl, data.now, f.locale, canMoney]);
  const M = useMemo(() => buildModel(range, data.rows, data.days, data.now, data.avgJob), [range, data.rows, data.days, data.now, data.avgJob]);
  const queue = useMemo(() => buildQueue(data.rows, new Set()), [data.rows]);
  const facts = useMemo(() => briefFacts(data.rows, queue), [data.rows, queue]);
  const { a, b } = rangeBounds(range);
  const rangeLabel = range.kind === 'today' ? t('r_today') : range.kind === '7d' ? t('r_7d') : range.kind === '30d' ? t('r_30d') : `${dayLabel(c, a)} – ${dayLabel(c, b)}`;

  useEffect(() => { document.title = `${t('title')} · Vireek`; }, [t]);

  const isNew = !data.loading && !forceActive && !data.issues.includes('calls') && data.rows.length === 0;
  const hc = (id: string) => health.checks.find((x) => x.id === id);
  const ints: Integration[] = health.status === 'ready' ? (['calendar', 'quickbooks', 'phone'] as const).flatMap((id) => {
    const x = hc(id); return x ? [{ k: id, label: x.label, ok: x.state === 'green' }] : [];
  }) : [];
  const steps: SetupStep[] = [
    { key: 'details', done: !!(profile?.company_name && data.business?.services_offered?.length), href: '/dashboard/business-profile' },
    { key: 'hours', done: hasBusinessHours(data.business?.business_hours), href: '/dashboard/business-profile' },
    { key: 'calendar', done: hc('calendar')?.state === 'green', href: '/dashboard/integrations' },
    { key: 'forward', done: !!profile?.forwarding_number || hc('phone')?.state === 'green', href: '/dashboard/phone-numbers' },
    { key: 'test', done: data.rows.length > 0, href: '/onboarding/first-call' },
  ];

  const issueKeys = [...(data.issues.includes('calls') ? ['b_calls'] : []), ...(data.issues.includes('value') ? ['b_value'] : []), ...(data.issues.includes('business') ? ['b_int'] : []),
    ...(health.status === 'error' && canHealth ? ['b_health'] : []), ...(leak.state.status === 'error' ? ['b_leak'] : [])];

  const goto = useCallback((id: string) => {
    const el = document.getElementById(id); if (!el) return;
    el.scrollIntoView({ behavior: document.documentElement.dataset.motion ? 'auto' : 'smooth', block: 'start' });
    el.tabIndex = -1; el.focus({ preventScroll: true });
  }, []);

  const retry = async () => {
    setRetrying(true);
    await data.retry(); health.refresh(); setRetrying(false);
    setAnnounce(t('loadedSr'));
  };
  const applyRange = (r: RangeSel) => { setRange(r); setAnnounce(t('live_say', { r: r.kind === 'today' ? t('r_today') : t(r.kind === '7d' ? 'r_7d' : r.kind === '30d' ? 'r_30d' : 'r_custom') })); };
  const kpi = (k: 'answered' | 'booked' | 'emergencies' | 'recovered') => {
    if (k === 'recovered') { goto('ov-sec-leak'); return; }
    setFilters(new Set(k === 'booked' ? ['o:booked'] : k === 'emergencies' ? ['o:emergency'] : [])); setLimit(12); goto('ov-sec-recent');
  };
  const done = async (q: QueueItem) => {
    if (!(await data.setReviewed([q.id], true))) { toast(t('toastReviewFail'), 'error'); return; }
    toast(t('resolved'), 'success', { action: { label: t('undo'), onClick: () => { void data.setReviewed([q.id], false); } } });
  };
  const build = async () => {
    if (briefBusy) return;
    setBriefBusy(true);
    const ok = await refreshBriefing().catch(() => false);
    await data.retry();
    setBriefBusy(false);
    if (ok) { setBriefAt(t('brief_updated', { time: fmt.time(new Date()) })); toast(t('brief_done'), 'success'); } else toast(t('toastBrief'), 'error');
  };

  const mode = isNew ? 'new' : 'active';
  const orb: OrbState = data.live ? (data.live.is_emergency ? 'emergency' : 'speaking') : 'idle';

  return (
    <DashboardLayout activeLabel="Overview">
      <UsageAlertBanner onUpgrade={() => nav('/dashboard/billing')} />
      <div className="ov-root ov-app" dir={rtl ? 'rtl' : undefined} lang={lang}>
        <div className="ov-stack ov-enter">
          <Header c={c} mode={mode} rangeLabel={rangeLabel} open={queue.length} updatedAt={data.updatedAt} isEmergency={!!data.live?.is_emergency} rangeExpanded={!!rangeBtn} onRange={setRangeBtn} onReview={() => goto('ov-sec-attention')} />
          {data.loading ? <Skeleton c={c} /> : (
            <>
              <Strip c={c} mode={mode} orb={orb} number={profile?.forwarding_number ? f.phone(profile.forwarding_number) : null} ints={ints} assistant={assistant} />
              {issueKeys.length ? <ErrorBanner c={c} items={issueKeys} retrying={retrying} onRetry={() => void retry()} /> : null}
              {data.live && !isNew ? <LiveBar c={c} live={data.live} /> : null}
              {canMoney ? <WonBackCard /> : null}
              {isNew ? <NewState c={c} steps={steps} onShowAll={simple.active ? () => { simple.setShowEverything(true); setForceActive(true); } : undefined} /> : (
                <>
                  {data.capped ? <p className="ov-note" role="note">{t('capped', { n: fmt.nf(OV_ROW_CAP) })}</p> : null}
                  <KpiBand c={c} M={M} onKpi={kpi} hasError={leak.state.status === 'error' || data.issues.includes('value')} />
                  <div className="ov-row ov-row--a ov-sec" style={{ ['--i' as string]: 4 } as React.CSSProperties}>
                    <AttentionCard c={c} queue={queue} onCall={(q) => callBack(c, q.row, toast)} onDone={(q) => void done(q)} onOpenCalls={() => goto('ov-sec-recent')} onShowAll={() => { setFilters(new Set(['f:follow'])); setLimit(12); goto('ov-sec-recent'); }} />
                    <BriefCard c={c} rowsFacts={facts} queue={queue} busy={briefBusy} at={briefAt} onBuild={() => void build()} />
                  </div>
                  <div className="ov-row ov-row--b ov-sec" style={{ ['--i' as string]: 5 } as React.CSSProperties}>
                    <VolumeCard c={c} M={M} days={data.days} tab={tab} onTab={setTab} showTable={tables.vol} onToggle={() => setTables((s) => ({ ...s, vol: !s.vol }))}
                      onBrush={(x, y) => applyRange({ kind: 'custom', a: x, b: y })} />
                    <OutcomesCard c={c} M={M} showTable={tables.out} onToggle={() => setTables((s) => ({ ...s, out: !s.out }))} onFilter={(o) => { setFilters(new Set([`o:${o}`])); setLimit(12); goto('ov-sec-recent'); }} />
                  </div>
                  <div className="ov-sec" style={{ ['--i' as string]: 6 } as React.CSSProperties}>
                    <RecentCalls c={c} rows={data.rows} assistant={assistant} newestId={data.newestId} filters={filters} setFilters={setFilters} limit={limit} setLimit={setLimit}
                      onReview={data.setReviewed} onSpam={(id) => data.setStatus(id, 'spam')} onRevert={data.setStatus} />
                  </div>
                  <div className="ov-row ov-row--c ov-sec" style={{ ['--i' as string]: 7 } as React.CSSProperties}>
                    <HeatCard c={c} M={M} showTable={tables.heat} onToggle={() => setTables((s) => ({ ...s, heat: !s.heat }))} />
                    <LeakCard c={c} M={M} state={leak.state} reload={() => void leak.reload()} avgJob={data.avgJob} />
                  </div>
                </>
              )}
            </>
          )}
        </div>
        <div className="ov-vh" aria-live="polite">{announce}</div>
      </div>
      {rangeBtn ? <RangePicker c={c} anchor={rangeBtn} cur={range.kind} a={a} b={b} onApply={applyRange} onClose={() => setRangeBtn(null)} /> : null}
    </DashboardLayout>
  );
}
