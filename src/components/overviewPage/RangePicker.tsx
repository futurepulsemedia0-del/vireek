import { useState } from 'react';
import { dayDate, DAYS, TODAY, type RangeSel, type RangeKind } from '@/lib/overview/model';
import { Popover } from './overlays';
import type { Ctx } from './types';

const MIN_SPAN = 2;
export function RangePicker({ c, anchor, cur, a, b, onApply, onClose }: { c: Ctx; anchor: HTMLElement; cur: RangeKind; a: number; b: number; onApply: (r: RangeSel) => void; onClose: () => void }) {
  const { t, fmt } = c;
  const [draft, setDraft] = useState<{ kind: RangeKind; a: number; b: number }>({ kind: cur, a, b });
  const [picking, setPicking] = useState(false);
  const first = c.lang === 'fa' ? 6 : 0;
  // Months that contain at least one selectable day.
  const months: { start: number; days: number }[] = [];
  for (let i = 0; i < DAYS; i++) {
    const d = dayDate(i, c.now), last = months[months.length - 1];
    if (!last || dayDate(last.start, c.now).getMonth() !== d.getMonth()) months.push({ start: i, days: 1 }); else last.days++;
  }
  const dow = (i: number) => dayDate(i, c.now).getDay();
  const pick = (i: number) => {
    if (!picking) { setDraft({ kind: 'custom', a: i, b: i }); setPicking(true); return; }
    let x = Math.min(draft.a, i), y = Math.max(draft.a, i);
    if (y - x < MIN_SPAN) { y = Math.min(TODAY, x + MIN_SPAN); x = y - MIN_SPAN; }
    setDraft({ kind: 'custom', a: x, b: y }); setPicking(false);
  };
  const presets: [RangeKind, string][] = [['today', 'r_today'], ['7d', 'r_7d'], ['30d', 'r_30d'], ['custom', 'r_custom']];
  return (
    <Popover anchor={anchor} label={t('range')} rtl={c.rtl} lang={c.lang} placement="bottom-end" onClose={onClose}>
      <div className="ov-drp">
        <div className="ov-drp__presets" role="group" aria-label={t('range')}>
          {presets.map(([k, l]) => (
            <button key={k} type="button" className="ov-chip ov-chip--filter" aria-pressed={draft.kind === k}
              onClick={() => { if (k === 'custom') { setDraft({ kind: 'custom', a: Math.min(a, TODAY - 2), b }); setPicking(false); } else { onClose(); onApply({ kind: k }); } }}>{t(l)}</button>
          ))}
        </div>
        <p className="ov-note">{picking ? t('pickEnd') : t('pickStart')}</p>
        {months.map((m) => {
          const lead = (dow(m.start) - first + 7) % 7;
          return (
            <div className="ov-cal" key={m.start}>
              <div className="ov-cal__title">{fmt.dfmt(dayDate(m.start, c.now), { month: 'long', year: 'numeric' })}</div>
              <div className="ov-cal__grid">
                {Array.from({ length: 7 }, (_, k) => <span key={k} className="ov-cal__dow" aria-hidden="true">{fmt.dfmt(new Date(2026, 0, 4 + ((first + k) % 7)), { weekday: 'narrow' })}</span>)}
                {Array.from({ length: lead }, (_, k) => <span key={`l${k}`} />)}
                {Array.from({ length: m.days }, (_, k) => {
                  const i = m.start + k, off = i < TODAY - 29, isCustom = draft.kind === 'custom';
                  const edge = !off && isCustom && (i === draft.a || i === draft.b), inr = !off && isCustom && i >= draft.a && i <= draft.b;
                  return (
                    <button key={i} type="button" className={`ov-cal__d${edge ? ' ov-edge' : inr ? ' ov-in' : ''}`} disabled={off} aria-pressed={edge}
                      aria-label={fmt.dfmt(dayDate(i, c.now), { weekday: 'long', month: 'long', day: 'numeric' })} onClick={() => pick(i)}>{fmt.nf(dayDate(i, c.now).getDate())}</button>
                  );
                })}
              </div>
            </div>
          );
        })}
        <div className="ov-drp__foot">
          <button type="button" className="ov-btn ov-btn--ghost ov-btn--sm" onClick={onClose}>{t('cancel')}</button>
          <button type="button" className="ov-btn ov-btn--primary ov-btn--sm" disabled={draft.kind !== 'custom'} onClick={() => { onClose(); onApply({ kind: 'custom', a: draft.a, b: draft.b }); }}>{t('apply')}</button>
        </div>
      </div>
    </Popover>
  );
}
