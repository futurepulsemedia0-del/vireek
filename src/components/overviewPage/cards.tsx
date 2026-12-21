import { useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { OUTCOMES, OUT_COLOR, OUT_PAT, dayDate, type DayStat, type OverviewModel, type Outcome } from '@/lib/overview/model';
import type { LeakState } from '@/hooks/useLeakReport';
import { AreaChart, HourlyChart, Heatmap, Brush, DataTable } from './charts';
import { CardHead, DeltaBars, Ring, I, Spinner } from './ui';
import { dayLabel, outLabel, type Ctx } from './types';

const TableToggle = ({ c, open, onClick }: { c: Ctx; open: boolean; onClick: () => void }) => (
  <button className="ov-btn ov-btn--ghost ov-btn--sm" type="button" aria-expanded={open} onClick={onClick}>{c.t(open ? 'hideTable' : 'showTable')}</button>
);

/* ---------------------------------------------------------------- volume */
export function VolumeCard({ c, M, days, tab, onTab, onBrush, showTable, onToggle, missingIdx = [] }: {
  c: Ctx; M: OverviewModel; days: readonly DayStat[]; tab: 'volume' | 'hour'; onTab: (t: 'volume' | 'hour') => void;
  onBrush: (a: number, b: number) => void; showTable: boolean; onToggle: () => void; missingIdx?: number[];
}) {
  const { t, fmt } = c, today = M.range.today, hourTab = tab === 'hour';
  const rangeText = today ? t('r_today') : `${dayLabel(c, M.range.a)} – ${dayLabel(c, M.range.b)}`;
  const sub = hourTab ? t('vol_sub_h', { a: rangeText }) : today ? t('vol_sub_today') : t('vol_sub', { a: dayLabel(c, M.range.a), b: dayLabel(c, M.range.b), n: fmt.nf(M.range.len) });
  const tabsRef = useRef<HTMLDivElement>(null);
  const [ind, setInd] = useState({ x: 0, w: 0 });
  useLayoutEffect(() => {
    const root = tabsRef.current, sel = root?.querySelector<HTMLElement>('[aria-selected=true]');
    if (!root || !sel) return;
    const r = root.getBoundingClientRect(), s = sel.getBoundingClientRect();
    setInd({ x: c.rtl ? -(r.right - s.right) : s.left - r.left, w: s.width });
  }, [tab, c.lang, c.rtl]);
  const tabKey = (e: React.KeyboardEvent) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    const order: ('volume' | 'hour')[] = ['volume', 'hour'], i = order.indexOf(tab);
    const j = e.key === 'Home' ? 0 : e.key === 'End' ? 1 : (i + (e.key === 'ArrowRight' ? 1 : -1) * (c.rtl ? -1 : 1) + 2) % 2;
    onTab(order[j]);
    requestAnimationFrame(() => tabsRef.current?.querySelectorAll<HTMLElement>('[role=tab]')[j]?.focus());
  };

  let body;
  if (hourTab) {
    body = (
      <>
        <div className="ov-legend" style={{ marginBottom: 12 }}><span><i className="ov-sw" />{t('openH')}</span><span><i className="ov-sw ov-sw--after" />{t('afterH')}</span></div>
        <HourlyChart hours={M.hours} fmtH={(h) => fmt.tfmt(h)} nf={fmt.nf}
          summary={`${t('t_hour')}: ${t('openH')} ${fmt.nf(M.openTotal)}, ${t('afterH')} ${fmt.nf(M.afterTotal)}`}
          tip={(i) => <><strong>{fmt.tfmt(i)}</strong><div className="ov-tip-row"><span><i className="ov-sw" />{t('openH')}</span><span className="ov-num">{fmt.nf(M.hours[i].open)}</span></div><div className="ov-tip-row"><span><i className="ov-sw ov-sw--after" />{t('afterH')}</span><span className="ov-num">{fmt.nf(M.hours[i].after)}</span></div></>}
          say={(i) => t('hour_say', { h: fmt.tfmt(i), o: fmt.nf(M.hours[i].open), a: fmt.nf(M.hours[i].after) })} />
        {showTable ? <DataTable caption={t('vol')} cols={[t('time'), t('openH'), t('afterH')]} rows={M.hours.map((h, i) => [fmt.tfmt(i), fmt.nf(h.open), fmt.nf(h.after)])} /> : null}
      </>
    );
  } else {
    const n = M.cur.length, curL = today ? t('r_today') : t('cur'), prevL = today ? t('yesterday') : t('prevP');
    const cur = M.cur.slice();
    M.idx.forEach((d, i) => { if (missingIdx.includes(d)) cur[i] = null; });
    const fmtX = (i: number) => (today ? fmt.tfmt(i) : dayLabel(c, M.idx[i]));
    const peak = cur.reduce<[number, number]>((p, v, i) => (v != null && v > p[0] ? [v, i] : p), [0, 0]);
    const ann: { i: number; label: string }[] = [];
    if (!today) { // annotate the busiest emergency day in range
      let bi = -1, bv = 0; M.idx.forEach((d, i) => { const e = days[d]?.out.emergency ?? 0; if (e > bv) { bv = e; bi = i; } });
      if (bi >= 0) ann.push({ i: bi, label: `${t('o_emergency')} · ${dayLabel(c, M.idx[bi])}` });
    }
    const val = (a: (number | null)[], i: number) => (a[i] == null ? '—' : fmt.nf(a[i]!));
    const limit = today ? c.now.getHours() + 1 : n;
    body = (
      <>
        <div className="ov-legend" style={{ marginBottom: 12 }}><span><i className="ov-sw" />{curL}</span><span><i className="ov-sw ov-sw--prev" />{prevL}</span></div>
        <AreaChart cur={cur} prev={M.prev} fmtX={fmtX} nf={fmt.nf} annotations={ann} partialAt={today ? c.now.getHours() : n - 1} futureFrom={limit} notLoaded={t('notLoaded')}
          summary={t('vol_summary', { u: today ? t('byHour') : t('byDay'), n: fmt.nf(n), p: fmt.nf(peak[0]), pd: fmtX(peak[1]) })}
          tip={(i) => <><strong>{fmtX(i)}</strong><div className="ov-tip-row"><span><i className="ov-sw" />{curL}</span><span className="ov-num">{cur[i] == null && i < limit ? t('notLoaded') : val(cur, i)}</span></div><div className="ov-tip-row"><span><i className="ov-sw ov-sw--prev" />{prevL}</span><span className="ov-num">{val(M.prev, i)}</span></div></>}
          say={(i) => t('vol_say', { d: fmtX(i), c: val(cur, i), p: val(M.prev, i) })} />
        {!today ? (
          <>
            <Brush rtl={c.rtl} series={days.slice(30).map((d) => d.total)} a={M.range.a - 30} b={M.range.b - 30} labelStart={t('brushA')} labelEnd={t('brushB')} onChange={(a, b) => onBrush(a + 30, b + 30)} />
            <div className="ov-brush-meta ov-note"><span>{dayLabel(c, M.range.a)}</span><span>{dayLabel(c, M.range.b)}</span></div>
          </>
        ) : null}
        {showTable ? <DataTable caption={t('vol')} cols={[t('c_time'), curL, prevL]} rows={cur.map((_, i) => [fmtX(i), val(cur, i), val(M.prev, i)])} /> : null}
      </>
    );
  }
  return (
    <section className="ov-card" aria-labelledby="ov-h-vol" id="ov-sec-vol">
      <CardHead id="ov-h-vol" title={t('vol')} sub={sub} />
      <div className="ov-tabs" role="tablist" aria-label={t('vol')} ref={tabsRef} onKeyDown={tabKey}>
        {(['volume', 'hour'] as const).map((k) => (
          <button key={k} className="ov-tab" type="button" role="tab" id={`ov-tab-${k}`} aria-selected={tab === k} aria-controls="ov-vol-panel" tabIndex={tab === k ? 0 : -1} onClick={() => onTab(k)}>{t(k === 'volume' ? 't_volume' : 't_hour')}</button>
        ))}
        <span className="ov-tabs__ind" aria-hidden="true" style={{ ['--x' as string]: `${ind.x}px`, ['--w' as string]: (ind.w / 100).toFixed(4) } as React.CSSProperties} />
      </div>
      <div id="ov-vol-panel" role="tabpanel" aria-labelledby={`ov-tab-${tab}`} style={{ marginTop: 16 }}>
        {body}
        <div style={{ marginTop: 12 }}><TableToggle c={c} open={showTable} onClick={onToggle} /></div>
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- outcomes */
export function OutcomesCard({ c, M, onFilter, showTable, onToggle }: { c: Ctx; M: OverviewModel; onFilter: (o: Outcome) => void; showTable: boolean; onToggle: () => void }) {
  const { t, fmt } = c, tot = Math.max(1, M.total), keys = OUTCOMES.filter((k) => M.o[k] > 0);
  const [hot, setHot] = useState<Outcome | null>(null);
  return (
    <section className="ov-card" aria-labelledby="ov-h-out" id="ov-sec-out">
      <CardHead id="ov-h-out" title={t('out')} sub={t('out_sub', { n: fmt.nf(M.total) })} />
      <div {...(hot ? { 'data-hot': hot } : {})} onMouseLeave={() => setHot(null)}>
        <div className="ov-obar ov-is-patterned" role="img" aria-label={keys.map((k) => `${outLabel(c, k)} ${fmt.nf(M.o[k])}`).join(', ')}>
          {keys.map((k) => <span key={k} className={`ov-pat-${OUT_PAT[k]}${hot === k ? ' ov-is-hot' : ''}`} style={{ ['--c' as string]: `var(--${OUT_COLOR[k]})`, flex: M.o[k] } as React.CSSProperties} />)}
        </div>
        <div className="ov-orows ov-is-patterned">
          {keys.map((k) => (
            <button key={k} type="button" className="ov-orow ov-btn--ghost" style={{ ['--c' as string]: `var(--${OUT_COLOR[k]})`, border: 0, background: 'transparent', textAlign: 'start', width: 'calc(100% + 12px)', minHeight: 36 } as React.CSSProperties}
              onClick={() => onFilter(k)} onMouseEnter={() => setHot(k)} onFocus={() => setHot(k)} onBlur={() => setHot(null)}>
              <span className={`ov-orow__sw ov-pat-${OUT_PAT[k]}`} /><span>{outLabel(c, k)}</span>
              <span className="ov-num" style={{ fontWeight: 600 }}>{fmt.nf(M.o[k])}</span><span className="ov-muted ov-num">{fmt.pct((M.o[k] / tot) * 100)}</span>
            </button>
          ))}
        </div>
      </div>
      <div style={{ marginTop: 12 }}><TableToggle c={c} open={showTable} onClick={onToggle} /></div>
      {showTable ? <DataTable caption={t('out')} cols={[t('c_outcome'), t('calls'), '%']} rows={keys.map((k) => [outLabel(c, k), fmt.nf(M.o[k]), fmt.pct((M.o[k] / tot) * 100, 1)])} /> : null}
    </section>
  );
}

/* ---------------------------------------------------------------- heatmap */
export function HeatCard({ c, M, showTable, onToggle }: { c: Ctx; M: OverviewModel; showTable: boolean; onToggle: () => void }) {
  const { t, fmt } = c;
  const name = (r: number, w: 'short' | 'long') => fmt.dfmt(new Date(2026, 0, 5 + r), { weekday: w });
  const flat = M.grid.flat(), peak = Math.max(0, ...flat), pi = flat.indexOf(peak);
  const sw = [0, 1, 3, 5, 7, 9];
  return (
    <section className="ov-card" aria-labelledby="ov-h-heat" id="ov-sec-heat">
      <CardHead id="ov-h-heat" title={t('heat')} sub={t('heat_sub', { a: dayLabel(c, M.heatFrom), b: dayLabel(c, M.range.b) })} />
      <Heatmap grid={M.grid} rows={Array.from({ length: 7 }, (_, r) => name(r, 'short'))} fmtH={(h) => fmt.tfmt(h)}
        summary={`${t('heat')}: ${name(Math.floor(pi / 24), 'long')} ${fmt.tfmt(pi % 24)}, ${fmt.nf(peak)} ${t('calls')}`}
        tip={(r, h, v) => <><strong>{name(r, 'long')} · {fmt.tfmt(h)}</strong><div className="ov-tip-row"><span>{t('calls')}</span><span className="ov-num">{fmt.nf(v)}</span></div></>}
        say={(r, h, v) => t('heat_say', { d: name(r, 'long'), h: fmt.tfmt(h), n: fmt.nf(v) })} />
      <div className="ov-heat-meta">
        <div className="ov-heat-legend" aria-hidden="true"><span>{t('heat_less')}</span>{sw.map((s, i) => <i key={s} style={{ background: i ? `rgb(var(--viz-seq-${s}))` : 'rgb(var(--bg-tertiary))' }} />)}<span>{t('heat_more')}</span></div>
        <TableToggle c={c} open={showTable} onClick={onToggle} />
      </div>
      {showTable ? <DataTable caption={t('heat')} cols={['', t('c_time'), t('calls')]} rows={M.grid.map((row, r) => [name(r, 'long'), fmt.tfmt(row.indexOf(Math.max(...row))), fmt.nf(row.reduce((a, b) => a + b, 0))])} /> : null}
    </section>
  );
}

/* ---------------------------------------------------------------- leak */
export function LeakCard({ c, M, state, reload, avgJob }: { c: Ctx; M: OverviewModel; state: LeakState; reload: () => void; avgJob: number }) {
  const { t, fmt } = c;
  const head = <CardHead id="ov-h-leak" title={t('leak')} sub={t('leak_sub')} />;
  if (state.status === 'forbidden') return null;
  if (state.status === 'loading') return <section className="ov-card ov-leak" id="ov-sec-leak" aria-labelledby="ov-h-leak" aria-busy="true">{head}<div className="ov-sk ov-sk--card" style={{ height: 180 }} /></section>;
  if (state.status === 'error') return (
    <section className="ov-card ov-leak" id="ov-sec-leak" aria-labelledby="ov-h-leak">{head}
      <div className="ov-empty"><p className="ov-secondary">{state.message}</p><button className="ov-btn ov-btn--secondary" type="button" onClick={reload}>{t('retry')}</button></div></section>
  );
  const { phase, report: r } = state.data, ready = (phase === 'complete' || phase === 'collecting') && r.inboundTotal > 0 && r.observedDays >= 1 && r.answerRate != null;
  if (!ready) return (
    <section className="ov-card ov-leak" id="ov-sec-leak" aria-labelledby="ov-h-leak">{head}
      <div className="ov-empty"><p className="ov-secondary">{t('leak_wait')}</p><Link className="ov-btn ov-btn--secondary" to="/dashboard/leak-report">{t('leak_cta')}<I as={ArrowRight} sm flip={c.rtl} /></Link></div></section>
  );
  const L = M.leak, scale = 30 / Math.max(1, r.observedDays);
  const beforeMissed = Math.round(r.afterHoursMissed * scale), nowMissed = L.nowMissed;
  const ticket = r.avgTicketCents ? r.avgTicketCents / 100 : avgJob;
  const beforeRisk = r.estimatedLostCents != null ? Math.round((r.estimatedLostCents / 100) * scale) : beforeMissed * ticket, nowRisk = nowMissed * ticket;
  const beforeRate = r.answerRate!, nowRate = L.nowRate ?? 0, kept = Math.max(0, beforeMissed - nowMissed);
  return (
    <section className="ov-card ov-leak" id="ov-sec-leak" aria-labelledby="ov-h-leak">
      {head}
      <div className="ov-leak__top">
        <Ring p={nowRate} size={72} text={fmt.pct(nowRate, 1)} label={`${t('leak_rate')} ${fmt.pct(nowRate, 1)}`} />
        <div><div className="ov-leak__big ov-num">{fmt.money(nowRisk)}</div><p className="ov-note">{t('leak_risk')} · {t('perMonth')} <span className="ov-secondary">({t('before')} {fmt.money(beforeRisk)})</span></p></div>
      </div>
      <div><p className="ov-eyebrow" style={{ marginBottom: 8 }}>{t('leak_missed')}</p>
        <DeltaBars rows={[{ label: t('before'), kind: 'before', value: beforeMissed, text: fmt.nf(beforeMissed) }, { label: t('withSarah'), kind: 'after', value: nowMissed, text: fmt.nf(nowMissed) }]} /></div>
      <div><p className="ov-eyebrow" style={{ marginBottom: 8 }}>{t('leak_rate')}</p>
        <DeltaBars rows={[{ label: t('before'), kind: 'before', value: beforeRate, text: fmt.pct(beforeRate) }, { label: t('withSarah'), kind: 'after', value: nowRate, text: fmt.pct(nowRate, 1) }]} /></div>
      <p className="ov-note">{t('leak_kept', { n: fmt.nf(kept) })}. {t('leak_note', { n: fmt.nf(Math.round(r.observedDays)) })}.</p>
    </section>
  );
}
