import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode, type PointerEvent as RPE } from 'react';
import { niceMax } from '@/lib/overview/model';

/** Width of an element, kept in sync with ResizeObserver. */
export function useWidth<T extends HTMLElement>(min: number) {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current; if (!el) return;
    setW(Math.round(el.clientWidth));
    const ro = new ResizeObserver(() => setW((p) => { const n = Math.round(el.clientWidth); return Math.abs(n - p) < 2 ? p : n; }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return { ref, w: Math.max(min, w || min) };
}

const rgb = (v: string, a?: number) => `rgb(var(--${v})${a != null ? ` / ${a}` : ''})`;
function linePath(vals: (number | null)[], x: (i: number) => number, y: (v: number) => number) {
  let d = '', pen = false;
  vals.forEach((v, i) => { if (v == null) { pen = false; return; } d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`; pen = true; });
  return d;
}
function areaPath(vals: (number | null)[], x: (i: number) => number, y: (v: number) => number, base: number) {
  let d = '', start = -1;
  const close = (end: number) => { if (start >= 0) d += `L${x(end).toFixed(1)},${base}L${x(start).toFixed(1)},${base}Z`; start = -1; };
  vals.forEach((v, i) => { if (v == null) { close(i - 1); return; } d += `${start < 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(v).toFixed(1)}`; if (start < 0) start = i; });
  close(vals.length - 1);
  return d;
}
function barPath(x: number, y: number, w: number, h: number, r = 4, top = true) {
  if (h <= 0) return '';
  r = Math.min(r, h, w / 2);
  return top ? `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z` : `M${x},${y}H${x + w}V${y + h}H${x}Z`;
}

/** Tooltip + live-region wrapper shared by every chart: pointer, touch and arrow-key inspection. */
function Inspectable({ hostRef, w, n, xOf, label, say, tip, onIdx, children, onKey }: {
  hostRef: React.RefObject<HTMLDivElement>; w: number; n: number; xOf: (i: number) => number; label: string; say: (i: number) => string; tip: (i: number) => ReactNode;
  onIdx?: (i: number) => void; children: (svgProps: { onPointerMove: (e: RPE<SVGSVGElement>) => void; onPointerDown: (e: RPE<SVGSVGElement>) => void; onPointerLeave: () => void }, idx: number) => ReactNode; onKey?: never;
}) {
  const [idx, setIdx] = useState(-1);
  const tipRef = useRef<HTMLDivElement>(null);
  const [left, setLeft] = useState(4);
  const show = useCallback((i: number) => { const k = Math.max(0, Math.min(n - 1, i)); setIdx(k); onIdx?.(k); }, [n, onIdx]);
  const hide = useCallback(() => { setIdx(-1); onIdx?.(-1); }, [onIdx]);
  useLayoutEffect(() => {
    if (idx < 0 || !tipRef.current) return;
    const hx = xOf(idx), tw = tipRef.current.offsetWidth;
    let l = hx + 14; if (l + tw > w - 4) l = hx - tw - 14;
    setLeft(Math.max(4, l));
  }, [idx, w, xOf]);
  const at = (e: RPE<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect(), px = e.clientX - r.left;
    let best = 0, bd = Infinity;
    for (let i = 0; i < n; i++) { const d = Math.abs(xOf(i) - px); if (d < bd) { bd = d; best = i; } }
    return best;
  };
  const key = (e: React.KeyboardEvent) => {
    const k = e.key;
    if (k === 'ArrowRight' || k === 'ArrowDown') { e.preventDefault(); show(idx < 0 ? 0 : idx + 1); }
    else if (k === 'ArrowLeft' || k === 'ArrowUp') { e.preventDefault(); show(idx < 0 ? n - 1 : idx - 1); }
    else if (k === 'Home') { e.preventDefault(); show(0); } else if (k === 'End') { e.preventDefault(); show(n - 1); }
    else if (k === 'Escape' && idx >= 0) { e.stopPropagation(); hide(); }
  };
  return (
    <div ref={hostRef} className="ov-chart" tabIndex={0} role="img" aria-label={label} onKeyDown={key} onFocus={() => { if (idx < 0) show(n - 1); }} onBlur={hide}>
      {children({ onPointerMove: (e) => show(at(e)), onPointerDown: (e) => show(at(e)), onPointerLeave: () => { if (document.activeElement !== hostRef.current) hide(); } }, idx)}
      {idx >= 0 ? <div ref={tipRef} className="ov-chart__tip" style={{ transform: `translate(${left}px,8px)` }}>{tip(idx)}</div> : null}
      <div className="ov-vh" aria-live="polite">{idx >= 0 ? say(idx) : ''}</div>
    </div>
  );
}

/* ---------------------------------------------------------------- area / line */
export interface AreaProps {
  cur: (number | null)[]; prev: (number | null)[]; fmtX: (i: number) => string; nf: (n: number) => string;
  annotations?: { i: number; label: string }[]; height?: number; partialAt?: number; futureFrom?: number; notLoaded: string;
  summary: string; tip: (i: number) => ReactNode; say: (i: number) => string;
}
export function AreaChart(p: AreaProps) {
  const { ref, w: W } = useWidth<HTMLDivElement>(280);
  const H = p.height ?? 260, m = { l: 34, r: 14, t: 34, b: 28 }, pw = W - m.l - m.r, ph = H - m.t - m.b, n = p.cur.length;
  const all = p.cur.concat(p.prev).filter((v): v is number => v != null), nm = niceMax(Math.max(0, ...all));
  const x = useCallback((i: number) => m.l + (n === 1 ? pw / 2 : (i * pw) / (n - 1)), [m.l, n, pw]);
  const y = (v: number) => m.t + ph - (v / nm.max) * ph, base = m.t + ph;
  const clip = useId().replace(/:/g, ''), pa = p.partialAt ?? -1, partial = pa > 0 && p.cur[pa] != null, stop = partial ? pa : n, futureFrom = p.futureFrom ?? n;
  const grid: ReactNode[] = [];
  for (let v = 0; v <= nm.max + 0.001; v += nm.step) grid.push(
    <g key={v}><line className={`ov-ch-grid${v === 0 ? ' ov-ch-grid--base' : ''}`} x1={m.l} x2={W - m.r} y1={y(v)} y2={y(v)} /><text className="ov-ch-ax" x={m.l - 8} y={y(v)} textAnchor="end" dominantBaseline="central">{p.nf(v)}</text></g>);
  const every = Math.max(1, Math.ceil(72 / (pw / Math.max(1, n - 1)))), xl: ReactNode[] = [];
  for (let i = n - 1; i >= 0; i -= every) xl.push(<text key={i} className="ov-ch-ax" x={x(i)} y={H - 8} textAnchor={i === n - 1 ? 'end' : 'middle'}>{p.fmtX(i)}</text>);
  const miss = p.cur.map((v, i) => (v == null && i < futureFrom ? i : -1)).filter((i) => i >= 0);
  const ma = miss.length ? x(miss[0]) - 6 : 0, mb = miss.length ? x(miss[miss.length - 1]) + 6 : 0;
  return (
    <Inspectable hostRef={ref} w={W} n={n} xOf={x} label={p.summary} say={p.say} tip={p.tip}>
      {(sp, idx) => (
        <svg className="ov-chart__svg" width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden="true" {...sp}>
          <defs><pattern id={`${clip}h`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" stroke={rgb('graphic-muted', 0.5)} strokeWidth="1.5" /></pattern></defs>
          {grid}{xl}
          {miss.length ? <g><rect x={ma} y={m.t} width={mb - ma} height={ph} fill={`url(#${clip}h)`} /><text className="ov-ch-ax" x={(ma + mb) / 2} y={m.t + 16} textAnchor="middle">{p.notLoaded}</text></g> : null}
          <path className="ov-ch-prev" d={linePath(p.prev, x, y)} />
          <path className="ov-ch-area" d={areaPath(p.cur.slice(0, stop), x, y, base)} />
          <path className="ov-ch-cur" d={linePath(p.cur.slice(0, stop), x, y)} />
          {partial && p.cur[pa - 1] != null ? <><path className="ov-ch-cur ov-ch-cur--partial" d={`M${x(pa - 1)},${y(p.cur[pa - 1]!)}L${x(pa)},${y(p.cur[pa]!)}`} /><circle cx={x(pa)} cy={y(p.cur[pa]!)} r="5" className="ov-ch-open" /></> : null}
          {(p.annotations ?? []).map((a) => {
            const v = p.cur[a.i]; if (a.i < 0 || a.i >= n || v == null) return null;
            const px = x(a.i), tw = a.label.length * 6.6 + 26, lx = px > pw * 0.55 ? px - tw : px;
            return (
              <g key={a.i}>
                <line className="ov-ch-ann" x1={px} x2={px} y1={m.t - 6} y2={y(v) - 6} />
                <g transform={`translate(${lx},${m.t - 28})`}><rect width={tw} height="22" rx="6" className="ov-ch-pill" /><path className="ov-ch-tri" d="M10 6l5 10H5z" /><text className="ov-ch-txt" x="22" y="11" dominantBaseline="central">{a.label}</text></g>
                <circle cx={px} cy={y(v)} r="4" className="ov-ch-dot" />
              </g>
            );
          })}
          {idx >= 0 ? (
            <g><line className="ov-xh__line" x1={x(idx)} x2={x(idx)} y1={m.t} y2={base} />
              {p.prev[idx] != null ? <circle className="ov-xh__prev" r="3.5" cx={x(idx)} cy={y(p.prev[idx]!)} /> : null}
              {p.cur[idx] != null ? <circle className="ov-xh__cur" r="5" cx={x(idx)} cy={y(p.cur[idx]!)} /> : null}</g>
          ) : null}
        </svg>
      )}
    </Inspectable>
  );
}

/* ---------------------------------------------------------------- hourly stacked bars */
export function HourlyChart({ hours, fmtH, nf, summary, tip, say }: { hours: { open: number; after: number }[]; fmtH: (h: number) => string; nf: (n: number) => string; summary: string; tip: (i: number) => ReactNode; say: (i: number) => string }) {
  const { ref, w: W } = useWidth<HTMLDivElement>(280);
  const H = 260, m = { l: 34, r: 8, t: 14, b: 28 }, pw = W - m.l - m.r, ph = H - m.t - m.b, n = 24;
  const nm = niceMax(Math.max(1, ...hours.map((h) => h.open + h.after))), slot = pw / n, bw = Math.max(5, Math.min(22, slot * 0.62));
  const y = (v: number) => m.t + ph - (v / nm.max) * ph, base = m.t + ph, xc = useCallback((i: number) => m.l + slot * (i + 0.5), [m.l, slot]);
  const every = slot * 3 < 46 ? 6 : 3, grid: ReactNode[] = [];
  for (let v = 0; v <= nm.max + 0.001; v += nm.step) grid.push(<g key={v}><line className={`ov-ch-grid${v === 0 ? ' ov-ch-grid--base' : ''}`} x1={m.l} x2={W - m.r} y1={y(v)} y2={y(v)} /><text className="ov-ch-ax" x={m.l - 8} y={y(v)} textAnchor="end" dominantBaseline="central">{nf(v)}</text></g>);
  return (
    <Inspectable hostRef={ref} w={W} n={n} xOf={xc} label={summary} say={say} tip={tip}>
      {(sp, idx) => (
        <svg className="ov-chart__svg" width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden="true" {...sp}>
          {grid}
          {hours.map((h, i) => {
            const x0 = xc(i) - bw / 2, ho = (h.open / nm.max) * ph, ha = (h.after / nm.max) * ph, hasA = h.after > 0;
            return (
              <g key={i}>
                {i % every === 0 ? <text className="ov-ch-ax" x={xc(i)} y={H - 8} textAnchor="middle">{fmtH(i)}</text> : null}
                {h.open ? <path className="ov-hb__open" d={barPath(x0, base - ho, bw, ho, 4, !hasA)} /> : null}
                {hasA ? <path className="ov-hb__after" d={barPath(x0, base - ho - ha - (h.open ? 2 : 0), bw, Math.max(0, ha), 4, true)} /> : null}
              </g>
            );
          })}
          {idx >= 0 ? <rect className="ov-hb__hover" x={m.l + slot * idx} y={m.t} width={slot} height={ph} rx="4" /> : null}
        </svg>
      )}
    </Inspectable>
  );
}

/* ---------------------------------------------------------------- heatmap 7x24 */
export function Heatmap({ grid, rows, fmtH, summary, tip, say }: { grid: number[][]; rows: string[]; fmtH: (h: number) => string; summary: string; tip: (r: number, h: number, v: number) => ReactNode; say: (r: number, h: number, v: number) => string }) {
  const { ref, w: W } = useWidth<HTMLDivElement>(300);
  const lw = 40, top = 4, ch = 22, gap = 2, cw = (W - lw) / 24, H = top + 7 * ch + 26;
  const max = Math.max(1, ...grid.flat()), step = [1, 3, 5, 7, 9];
  const lvl = (v: number) => (v === 0 ? 0 : Math.min(5, Math.ceil((v / max) * 5)));
  const [cell, setCell] = useState<[number, number] | null>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x: 4, y: 0 });
  const show = (r: number, h: number) => setCell([Math.max(0, Math.min(6, r)), Math.max(0, Math.min(23, h))]);
  useLayoutEffect(() => {
    if (!cell || !tipRef.current) return;
    const [r, h] = cell, tw = tipRef.current.offsetWidth; let l = lw + h * cw + cw + 8; if (l + tw > W - 4) l = lw + h * cw - tw - 8;
    setPos({ x: Math.max(4, l), y: Math.max(0, top + r * ch - 6) });
  }, [cell, W, cw]);
  const every = cw * 3 < 46 ? 6 : 3, xl: ReactNode[] = [];
  for (let h = 0; h < 24; h += every) xl.push(<text key={h} className="ov-ch-ax" x={lw + h * cw + cw / 2} y={H - 8} textAnchor="middle">{fmtH(h)}</text>);
  const onKey = (e: React.KeyboardEvent) => {
    const d = ({ ArrowRight: [0, 1], ArrowLeft: [0, -1], ArrowDown: [1, 0], ArrowUp: [-1, 0] } as Record<string, number[]>)[e.key];
    if (d) { e.preventDefault(); show(cell ? cell[0] + d[0] : 0, cell ? cell[1] + d[1] : 0); } else if (e.key === 'Escape' && cell) { e.stopPropagation(); setCell(null); }
  };
  const hit = (e: RPE<SVGSVGElement>) => { const t = (e.target as Element).closest('[data-r]') as SVGElement | null; if (t) show(Number(t.dataset.r), Number(t.dataset.h)); };
  return (
    <div ref={ref} className="ov-chart" tabIndex={0} role="img" aria-label={summary} onKeyDown={onKey} onFocus={() => { if (!cell) show(0, 9); }} onBlur={() => setCell(null)}>
      <svg className="ov-chart__svg" width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden="true" onPointerMove={hit} onPointerDown={hit} onPointerLeave={() => { if (document.activeElement !== ref.current) setCell(null); }}>
        {grid.map((row, r) => (
          <g key={r}>
            <text className="ov-ch-ax" x={lw - 8} y={top + r * ch + ch / 2} textAnchor="end" dominantBaseline="central">{rows[r]}</text>
            {row.map((v, h) => { const l = lvl(v); return <rect key={h} className={`ov-hm ov-hm--${l}`} data-r={r} data-h={h} x={(lw + h * cw + gap / 2).toFixed(1)} y={top + r * ch + gap / 2} width={(cw - gap).toFixed(1)} height={ch - gap} rx="3" fill={l ? rgb('viz-seq-' + step[l - 1]) : undefined} />; })}
          </g>
        ))}
        {xl}
        {cell ? <rect className="ov-hm__focus" rx="4" width={cw} height={ch} x={lw + cell[1] * cw} y={top + cell[0] * ch} /> : null}
      </svg>
      {cell ? <div ref={tipRef} className="ov-chart__tip" style={{ transform: `translate(${pos.x}px,${pos.y}px)` }}>{tip(cell[0], cell[1], grid[cell[0]][cell[1]])}</div> : null}
      <div className="ov-vh" aria-live="polite">{cell ? say(cell[0], cell[1], grid[cell[0]][cell[1]]) : ''}</div>
    </div>
  );
}

/* ---------------------------------------------------------------- brush */
export function Brush({ series, a, b, labelStart, labelEnd, onChange, rtl }: { series: number[]; a: number; b: number; labelStart: string; labelEnd: string; onChange: (a: number, b: number, dragging: boolean) => void; rtl: boolean }) {
  const { ref, w } = useWidth<HTMLDivElement>(200);
  const n = series.length, H = 40, max = Math.max(1, ...series);
  const x = (i: number) => 2 + (i * (w - 4)) / (n - 1), y = (v: number) => H - 4 - (v / max) * (H - 10);
  const pc = (i: number) => (i / (n - 1)) * 100;
  const drag = useRef<{ k: string; i0: number; a: number; b: number } | null>(null);
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  const idxAt = (e: { clientX: number }) => { const r = ref.current!.getBoundingClientRect(), f = clamp((e.clientX - r.left) / r.width, 0, 1); return Math.round((rtl ? 1 - f : f) * (n - 1)); };
  const down = (e: RPE<HTMLDivElement>) => {
    const t = (e.target as HTMLElement).closest('[data-drag]') as HTMLElement | null; if (!t) return;
    drag.current = { k: t.dataset.drag!, i0: idxAt(e), a, b }; e.currentTarget.setPointerCapture(e.pointerId); e.preventDefault();
  };
  const move = (e: RPE<HTMLDivElement>) => {
    const d = drag.current; if (!d) return;
    const i = idxAt(e); let na = a, nb = b;
    if (d.k === 'a') na = clamp(i, 0, b - 2); else if (d.k === 'b') nb = clamp(i, a + 2, n - 1);
    else { const len = d.b - d.a; na = clamp(d.a + (i - d.i0), 0, n - 1 - len); nb = na + len; }
    if (na !== a || nb !== b) onChange(na, nb, true);
  };
  const up = () => { if (drag.current) { drag.current = null; onChange(a, b, false); } };
  const key = (e: React.KeyboardEvent) => {
    const h = (e.target as HTMLElement).closest('.ov-brush__h') as HTMLElement | null; if (!h) return;
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (!d) return; e.preventDefault();
    const step = rtl ? -d : d;
    if (h.dataset.drag === 'a') onChange(clamp(a + step, 0, b - 2), b, false); else onChange(a, clamp(b + step, a + 2, n - 1), false);
  };
  return (
    <div ref={ref} className="ov-brush" onPointerDown={down} onPointerMove={move} onPointerUp={up} onKeyDown={key}>
      <svg width={w} height={H} viewBox={`0 0 ${w} ${H}`} aria-hidden="true"><path d={areaPath(series, x, y, H - 4)} className="ov-ch-area" /></svg>
      <div className="ov-brush__dim" style={{ insetInlineStart: 0, width: `${pc(a)}%` }} />
      <div className="ov-brush__dim" style={{ insetInlineEnd: 0, width: `${100 - pc(b)}%` }} />
      <div className="ov-brush__sel" data-drag="move" style={{ insetInlineStart: `${pc(a)}%`, width: `${pc(b) - pc(a)}%` }}>
        <button type="button" className="ov-brush__h ov-brush__h--a" data-drag="a" role="slider" aria-label={labelStart} aria-valuemin={0} aria-valuemax={n - 1} aria-valuenow={a} />
        <button type="button" className="ov-brush__h ov-brush__h--b" data-drag="b" role="slider" aria-label={labelEnd} aria-valuemin={0} aria-valuemax={n - 1} aria-valuenow={b} />
      </div>
    </div>
  );
}

/** Accessible table twin of any chart. */
export function DataTable({ cols, rows, caption }: { cols: string[]; rows: string[][]; caption: string }) {
  return (
    <div className="ov-dtable">
      <table className="ov-tbl ov-tbl--plain">
        <caption className="ov-vh">{caption}</caption>
        <thead><tr>{cols.map((k, i) => <th key={i} scope="col" className={i ? 'ov-t-num' : ''}>{k}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j} className={j ? 'ov-t-num ov-num' : ''}>{v}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

export function useUnmounted() { const r = useRef(false); useEffect(() => () => { r.current = true; }, []); return r; }
