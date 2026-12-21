import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Calendar, ChevronDown, Check, Headphones, Phone, RefreshCw, TriangleAlert } from 'lucide-react';
import type { LiveCallRow } from '@/lib/liveCalls';
import { briefFacts, severityOf, type BriefFacts, type OverviewModel, type QueueItem, type Severity } from '@/lib/overview/model';
import { CardHead, Chip, Delta, I, Mark, Orb, Spark, Spinner, type OrbState } from './ui';
import { callName, relTime, type Ctx } from './types';
import { outChip } from './RecentCalls';

/* ---------------------------------------------------------------- header */
export function Header({ c, mode, rangeLabel, open, updatedAt, isEmergency, onRange, onReview, rangeExpanded }: {
  c: Ctx; mode: 'new' | 'active'; rangeLabel: string; open: number; updatedAt: Date | null; isEmergency: boolean; onRange: (el: HTMLButtonElement) => void; onReview: () => void; rangeExpanded: boolean;
}) {
  const { t, fmt } = c;
  const mins = updatedAt ? Math.max(0, Math.round((c.now.getTime() - updatedAt.getTime()) / 60000)) : null;
  const ctx = t('ctx', { date: fmt.dfmt(c.now, { weekday: 'long', day: 'numeric', month: 'long' }), time: mins == null || mins < 1 ? t('updatedJustNow') : t('updatedAgo', { n: fmt.nf(mins) }) });
  return (
    <header className="ov-page-header ov-sec" style={{ ['--i' as string]: 0 } as React.CSSProperties}>
      <div><h1 id="ov-main" tabIndex={-1}>{mode === 'new' ? t('today') : t('title')}</h1><p className="ov-note ov-page-header__ctx">{ctx}</p></div>
      <div className="ov-page-header__actions">
        {mode === 'new' ? null : (
          <button className="ov-btn ov-btn--secondary ov-range-btn" type="button" aria-haspopup="dialog" aria-expanded={rangeExpanded} aria-label={`${t('range')}: ${rangeLabel}`} onClick={(e) => onRange(e.currentTarget)}>
            <I as={Calendar} sm /><span>{rangeLabel}</span><I as={ChevronDown} sm />
          </button>
        )}
        {mode !== 'new' && open && !isEmergency ? <button className="ov-btn ov-btn--primary" type="button" onClick={onReview}>{open === 1 ? t('review1') : t('review', { n: fmt.nf(open) })}</button> : null}
      </div>
    </header>
  );
}

/* ---------------------------------------------------------------- status strip */
export interface Integration { k: string; label: string; ok: boolean }
export function Strip({ c, mode, orb, number, ints, assistant }: { c: Ctx; mode: 'new' | 'active'; orb: OrbState; number: string | null; ints: Integration[]; assistant: string }) {
  const { t, fmt } = c, isNew = mode === 'new';
  return (
    <section className="ov-strip ov-sec" style={{ ['--i' as string]: 1 } as React.CSSProperties} aria-label={t('sarahAnswering')}>
      <div className="ov-strip__who"><Orb state={isNew ? 'offline' : orb} size={24} /><span>{isNew ? t('sarahOffline') : t('sarahAnswering')}</span>{isNew ? null : <span className="ov-live-badge"><Mark k="live" />{t('live')}</span>}</div>
      {number ? <><span className="ov-strip__sep" aria-hidden="true" /><span className="ov-num ov-secondary" dir="ltr">{number}</span></> : null}
      {isNew || !ints.length ? null : (
        <div className="ov-strip__ints">
          {ints.map((i) => <Chip key={i.k} pill><Mark k={i.ok ? 'ok' : 'warning'} />{i.label}<span className="ov-vh">{t(i.ok ? 'int_ok' : 'int_bad', { n: '' })}</span></Chip>)}
        </div>
      )}
      <span className="ov-vh">{assistant}</span>
    </section>
  );
}

export function ErrorBanner({ c, items, retrying, onRetry }: { c: Ctx; items: string[]; retrying: boolean; onRetry: () => void }) {
  const { t } = c;
  return (
    <section className="ov-banner ov-banner--warning ov-sec" style={{ ['--i' as string]: 2 } as React.CSSProperties} role="alert">
      <span className="ov-banner__icon"><I as={TriangleAlert} /></span>
      <div className="ov-banner__body"><p className="ov-banner__title">{t('banner_t')}</p><ul>{items.map((k) => <li key={k}><Mark k="warning" /><span>{t(k)}</span></li>)}</ul></div>
      <button className="ov-btn ov-btn--secondary ov-btn--sm" type="button" onClick={onRetry} disabled={retrying}>{retrying ? <><Spinner />{t('retrying')}</> : <><I as={RefreshCw} sm />{t('retry')}</>}</button>
    </section>
  );
}

export function LiveBar({ c, live }: { c: Ctx; live: LiveCallRow }) {
  const { t, fmt } = c, em = live.is_emergency;
  const [sec, setSec] = useState(() => Math.max(0, Math.round((Date.now() - new Date(live.started_at).getTime()) / 1000)));
  useEffect(() => { const id = setInterval(() => setSec(Math.max(0, Math.round((Date.now() - new Date(live.started_at).getTime()) / 1000))), 1000); return () => clearInterval(id); }, [live.started_at]);
  const who = live.caller_name || live.caller_phone || t('unknown');
  const title = em ? t('emerg_t') : t('live_t', { n: who });
  const sub = [em ? who : '', live.last_line_preview ?? ''].filter(Boolean).join(' · ');
  return (
    <section className={`ov-livebar${em ? ' ov-livebar--danger' : ''} ov-sec`} style={{ ['--i' as string]: 2 } as React.CSSProperties} role="region" aria-label={title}>
      <Orb state={em ? 'emergency' : 'speaking'} size={40} />
      <div className="ov-livebar__main"><div className="ov-livebar__title"><bdi>{title}</bdi></div><div className="ov-note">{sub ? <bdi>{sub} · </bdi> : null}<span className="ov-num" dir="ltr">{fmt.dur(sec)}</span></div></div>
      <div className="ov-livebar__actions">
        <Link className="ov-btn ov-btn--secondary" to="/dashboard/live-calls"><I as={Headphones} sm />{t('listen')}</Link>
        {em ? <Link className="ov-btn ov-btn--primary" to="/dashboard/live-calls"><I as={Headphones} sm />{t('takeover')}</Link> : null}
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- KPI band */
export function KpiBand({ c, M, onKpi, hasError }: { c: Ctx; M: OverviewModel; onKpi: (k: 'answered' | 'booked' | 'emergencies' | 'recovered') => void; hasError: boolean }) {
  const { t, fmt } = c;
  const defs: [keyof OverviewModel['kpi'], string, string, (n: number) => string, string, boolean, string][] = [
    ['answered', 'k_answered', 'k_answered_d', fmt.nf, 'vsYest', false, ''],
    ['booked', 'k_booked', 'k_booked_d', fmt.nf, 'vsYest', false, ''],
    ['emergencies', 'k_emerg', 'k_emerg_d', fmt.nf, 'vsYest', true, ''],
    ...(c.canMoney ? [['recovered', 'k_recovered', 'k_recovered_d', fmt.money, 'vsPrevWeek', false, t('unit_week')] as [keyof OverviewModel['kpi'], string, string, (n: number) => string, string, boolean, string]] : []),
  ];
  return (
    <div className="ov-row ov-row--kpi ov-sec" style={{ ['--i' as string]: 3, gridTemplateColumns: defs.length === 3 ? 'repeat(3,minmax(0,1fr))' : undefined } as React.CSSProperties}>
      {defs.map(([key, lab, dd, f, vs, neutral, unit]) => {
        const k = M.kpi[key], bad = hasError && key === 'recovered';
        return (
          <div key={key} className="ov-card ov-card--interactive ov-stat" role="button" tabIndex={0} aria-label={`${t(lab)}: ${bad ? t('notLoaded') : f(k.v)}`}
            onClick={() => onKpi(key)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onKpi(key); } }}>
            <div className="ov-stat__top"><span className="ov-eyebrow">{t(lab)}</span>{bad ? null : <Spark vals={k.spark} color={key === 'emergencies' ? 'viz-1' : 'viz-2'} />}</div>
            <div className="ov-stat__value"><CountUp to={bad ? null : k.v} fmt={f} />{unit && !bad ? <span className="ov-stat__unit">{unit}</span> : null}</div>
            <div className="ov-stat__meta">{bad ? <span className="ov-delta ov-delta--down"><Mark k="warning" />{t('notLoaded')}</span> : <Delta d={k.d} fmt={f} vs={t(vs)} neutral={neutral} />}</div>
            <p className="ov-note">{t(dd)}</p>
          </div>
        );
      })}
    </div>
  );
}

/** Count-up (<=400ms, once per mount); honours reduced motion. */
function CountUp({ to, fmt }: { to: number | null; fmt: (n: number) => string }) {
  const [v, setV] = useState(to ?? 0), first = useRef(true);
  useEffect(() => {
    if (to == null) return;
    const reduce = document.documentElement.dataset.motion === 'reduce' || document.documentElement.dataset.motion === 'stop' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (!first.current || reduce || to === 0) { setV(to); first.current = false; return; }
    first.current = false;
    const t0 = performance.now(); let raf = 0;
    const step = (t: number) => { const k = Math.min(1, (t - t0) / 400); setV(Math.round(to * (1 - Math.pow(1 - k, 3)))); if (k < 1) raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [to]);
  return <span className="ov-num">{to == null ? '—' : fmt(v)}</span>;
}

/* ---------------------------------------------------------------- attention + briefing */
const DUE: Record<string, string> = { emergency: 'q_emergency', missed: 'q_missed', message: 'q_message', quote: 'q_quote', transferred: 'q_transferred' };
export function AttentionCard({ c, queue, onCall, onDone, onOpenCalls, onShowAll }: { c: Ctx; queue: QueueItem[]; onCall: (q: QueueItem) => void; onDone: (q: QueueItem) => void; onOpenCalls: () => void; onShowAll: () => void }) {
  const { t, fmt } = c, shown = queue.slice(0, 5);
  return (
    <section className="ov-card" id="ov-sec-attention" aria-labelledby="ov-h-att">
      <CardHead id="ov-h-att" title={t('attention')} sub={t('attention_sub')} right={queue.length ? <Chip pill kind={queue.some((x) => x.kind === 'emergency') ? 'danger' : 'warning'} className="ov-count-chip">{fmt.nf(queue.length)}</Chip> : undefined} />
      {shown.length ? (
        <>
          <ul className="ov-queue">
            {shown.map((q) => {
              const r = q.row, em = q.kind === 'emergency';
              return (
                <li key={q.id} className={`ov-queue__item${em ? ' ov-queue__item--danger' : ''}`}>
                  <Mark k={em ? 'emergency' : 'warning'} />
                  <div className="ov-queue__main">
                    <div className="ov-queue__title">{em ? <Chip kind="danger" className="ov-chip-gap">{t('emergencyTag')}</Chip> : null}<bdi>{callName(c, r)}</bdi>{r.topic ? <> · {r.topic}</> : null}</div>
                    <div className="ov-note">{relTime(c, r)}{c.canMoney && r.value ? ` · ${fmt.money(r.value)}` : ''}</div>
                    <div className="ov-note" style={{ color: 'rgb(var(--text-primary))', fontWeight: 600 }}>{t(DUE[r.outcome] ?? 'q_follow')}</div>
                  </div>
                  <div className="ov-queue__actions">
                    <button className="ov-btn ov-btn--secondary ov-btn--sm" type="button" onClick={() => onCall(q)}><I as={Phone} sm />{t('callBack')}</button>
                    <button className="ov-btn ov-btn--ghost ov-btn--sm" type="button" onClick={() => onDone(q)}><I as={Check} sm />{t('resolve')}</button>
                  </div>
                </li>
              );
            })}
          </ul>
          {queue.length > shown.length ? <div style={{ marginTop: 12 }}><button className="ov-btn ov-btn--ghost ov-btn--sm" type="button" onClick={onShowAll}>{t('q_more', { n: fmt.nf(queue.length) })}</button></div> : null}
        </>
      ) : <div className="ov-empty"><p className="ov-secondary">{t('q_empty')}</p><button className="ov-btn ov-btn--secondary" type="button" onClick={onOpenCalls}>{t('openCalls')}</button></div>}
    </section>
  );
}

export function briefText(c: Ctx, f: BriefFacts): string {
  const { t, fmt } = c;
  if (!f.answered && !f.emergencies && !f.followups && !f.afterToday) return t('brief_none');
  const parts = [t('brief_lead', { n: fmt.nf(f.answered), b: fmt.nf(f.booked) })];
  if (f.emergencies) parts.push(t('brief_emerg', { count: f.emergencies, n: fmt.nf(f.emergencies) }));
  if (f.followups) parts.push(t('brief_follow', { count: f.followups, n: fmt.nf(f.followups) }));
  if (!f.emergencies && !f.followups) parts.push(t('brief_clear'));
  if (f.afterToday) parts.push(f.afterMissed ? t('brief_after_miss', { n: fmt.nf(f.afterToday), missed: fmt.nf(f.afterMissed) }) : t('brief_after_ok', { n: fmt.nf(f.afterToday) }));
  return parts.join(' ');
}

export function BriefCard({ c, rowsFacts, queue, busy, at, onBuild }: { c: Ctx; rowsFacts: BriefFacts; queue: QueueItem[]; busy: boolean; at: string; onBuild: () => void }) {
  const { t } = c, sev: Severity = severityOf(queue);
  const cls = { attention: 'danger', look: 'warning', clear: 'success' }[sev] as 'danger' | 'warning' | 'success', mk = { attention: 'emergency', look: 'warning', clear: 'ok' }[sev] as 'emergency' | 'warning' | 'ok';
  return (
    <section className="ov-card" id="ov-sec-brief" aria-labelledby="ov-h-brief">
      <CardHead id="ov-h-brief" title={t('brief')} sub={t('brief_sub')} />
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}><Chip kind={cls}><Mark k={mk} />{t('sev_' + sev)}</Chip>{at ? <span className="ov-note">{at}</span> : null}</div>
      <p className="ov-brief__text" lang={c.lang}>{briefText(c, rowsFacts)}</p>
      <div className="ov-brief__foot"><button className="ov-btn ov-btn--secondary" type="button" aria-busy={busy || undefined} disabled={busy} onClick={onBuild}>{busy ? <><Spinner />{t('brief_busy')}</> : t('brief_btn')}</button></div>
    </section>
  );
}

/* ---------------------------------------------------------------- loading + new-user states */
export function Skeleton({ c }: { c: Ctx }) {
  const s = (cls: string, i: number) => <div className={`ov-sk ${cls} ov-sec`} style={{ ['--i' as string]: i } as React.CSSProperties} />;
  return (
    <div role="status" aria-busy="true" className="ov-stack"><span className="ov-vh">{c.t('loading')}</span>{s('ov-sk--strip', 1)}
      <div className="ov-row ov-row--kpi ov-sec" style={{ ['--i' as string]: 2 } as React.CSSProperties}>{s('ov-sk--kpi', 0)}{s('ov-sk--kpi', 0)}{s('ov-sk--kpi', 0)}{s('ov-sk--kpi', 0)}</div>
      <div className="ov-row ov-row--a ov-sec" style={{ ['--i' as string]: 3 } as React.CSSProperties}>{s('ov-sk--card', 0)}{s('ov-sk--card', 0)}</div>
      <div className="ov-row ov-row--b ov-sec" style={{ ['--i' as string]: 4 } as React.CSSProperties}>{s('ov-sk--chart', 0)}{s('ov-sk--chart', 0)}</div>{s('ov-sk--table', 5)}
    </div>
  );
}

export interface SetupStep { key: 'details' | 'hours' | 'calendar' | 'forward' | 'test'; done: boolean; href: string }
export function NewState({ c, steps, onShowAll }: { c: Ctx; steps: SetupStep[]; onShowAll?: () => void }) {
  const { t, fmt } = c, done = steps.filter((s) => s.done).length, now = steps.find((s) => !s.done) ?? steps[steps.length - 1];
  const empty = (msg: string, to?: string, lbl?: string) => <div className="ov-empty"><p className="ov-secondary">{msg}</p>{to && lbl ? <Link className="ov-btn ov-btn--secondary" to={to}>{lbl}</Link> : null}</div>;
  const tile = <div className="ov-ph ov-ph--tile" />;
  return (
    <>
      <section className="ov-card ov-card--lg ov-sec ov-setup" style={{ ['--i' as string]: 2 } as React.CSSProperties} aria-labelledby="ov-h-setup">
        <div>
          <p className="ov-eyebrow">{t('new_eyebrow')}</p>
          <h2 className="ov-display" id="ov-h-setup">{t('new_h_' + now.key)}</h2>
          <p className="ov-secondary" style={{ maxWidth: '46ch' }}>{t('new_p_' + now.key)}</p>
          <div style={{ marginTop: 20 }}><Link className="ov-btn ov-btn--primary ov-btn--lg" to={now.href}>{t('new_cta_' + now.key)}</Link></div>
          <div className="ov-prog" role="progressbar" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={done} aria-label={t('new_prog', { a: fmt.nf(done), b: fmt.nf(steps.length) })}><span style={{ width: `${(done / steps.length) * 100}%` }} /></div>
          <p className="ov-note" style={{ marginTop: 8 }}>{t('new_prog', { a: fmt.nf(done), b: fmt.nf(steps.length) })}</p>
        </div>
        <ol className="ov-steps">
          {steps.map((s) => { const k = s.done ? 'done' : s === now ? 'now' : 'todo'; return <li key={s.key} className={`ov-step ov-step--${k}`}><span className="ov-step__mark">{s.done ? <I as={Check} sm /> : null}</span><span>{t('step_' + s.key)}</span>{k === 'now' ? <span className="ov-vh">{t('new_eyebrow')}</span> : null}</li>; })}
        </ol>
      </section>
      <section className="ov-card ov-preview ov-sec" style={{ ['--i' as string]: 3 } as React.CSSProperties} aria-labelledby="ov-h-prev">
        <div className="ov-card__head"><h2 className="ov-card__title" id="ov-h-prev">{t('prev_t')}</h2><Chip kind="info">{t('prev_label')}</Chip></div>
        <div className="ov-preview__grid" aria-hidden="true">{tile}{tile}{tile}{tile}</div>
        <div className="ov-ph ov-ph--chart" aria-hidden="true"><svg viewBox="0 0 400 120" preserveAspectRatio="none"><polyline points="0,90 40,70 80,80 120,50 160,60 200,35 240,55 280,30 320,45 360,25 400,40" fill="none" stroke="rgb(var(--graphic-muted))" strokeWidth="2" vectorEffect="non-scaling-stroke" /></svg></div>
        <div className="ov-row ov-row--a" style={{ marginTop: 16 }}><p className="ov-note">{t('prev_a')}</p><p className="ov-note">{t('prev_b')}</p></div>
      </section>
      <div className="ov-row ov-row--a ov-sec" style={{ ['--i' as string]: 4 } as React.CSSProperties}>
        <section className="ov-card" aria-labelledby="ov-h-a1"><CardHead id="ov-h-a1" title={t('attention')} />{empty(t('e_queue'))}</section>
        <section className="ov-card" aria-labelledby="ov-h-a2"><CardHead id="ov-h-a2" title={t('vol')} />{empty(t('e_chart'))}</section>
      </div>
      <div className="ov-row ov-row--a ov-sec" style={{ ['--i' as string]: 5 } as React.CSSProperties}>
        <section className="ov-card" aria-labelledby="ov-h-a3"><CardHead id="ov-h-a3" title={t('recent')} />{empty(t('e_table'))}</section>
        <section className="ov-card" aria-labelledby="ov-h-a4"><CardHead id="ov-h-a4" title={t('leak')} />{empty(t('e_leak'), '/dashboard/leak-report', t('leak_cta'))}</section>
      </div>
      {onShowAll ? <div className="ov-sec" style={{ ['--i' as string]: 6 } as React.CSSProperties}><button className="ov-btn ov-btn--ghost" type="button" onClick={onShowAll}>{t('showAll')}</button></div> : null}
    </>
  );
}
