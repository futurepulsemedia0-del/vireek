import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowDown, ArrowUp, ArrowUpDown, Check, ChevronDown, ChevronUp, Columns3, Copy, Eye, Filter, Flag, MoreHorizontal, Phone } from 'lucide-react';
import { useToast } from '@/contexts/ToastContext';
import { parseTranscript } from '@/lib/callDetail';
import { EXTRA_OUTCOMES, OUT_COLOR, QUICK_FILTERS, filterAndSort, needsFollow, nextSorts, type CallRow, type Outcome, type SortKey, type SortSpec } from '@/lib/overview/model';
import { Drawer, Menu, type MenuItem } from './overlays';
import { Chip, I, Mark, type MarkKind, Spinner } from './ui';
import { callName, exactTime, outLabel, relTime, type Ctx } from './types';

type ColKey = 'topic' | 'dur' | 'value';
const SORT_LABEL: Record<SortKey, string> = { time: 'c_time', caller: 'c_caller', outcome: 'c_outcome', dur: 'c_dur', value: 'c_value' };
const QUICK_LABEL: Record<string, string> = { 'f:follow': 'f_followup', 'o:booked': 'f_booked', 'o:emergency': 'f_emerg', 'f:after': 'f_after' };
const LS = { get(k: string) { try { return localStorage.getItem('vireek.overview.' + k); } catch { return null; } }, set(k: string, v: string) { try { localStorage.setItem('vireek.overview.' + k, v); } catch { /* storage blocked */ } } };

export const outChip = (c: Ctx, o: Outcome) => <Chip><i className="ov-chip__sw" style={{ ['--c' as string]: `var(--${OUT_COLOR[o]})` } as React.CSSProperties} />{outLabel(c, o)}</Chip>;
export function statusMark(c: Ctx, r: CallRow) {
  const k: MarkKind = r.outcome === 'emergency' ? 'emergency' : needsFollow(r) ? 'warning' : r.outcome === 'booked' ? 'ok' : 'neutral';
  return <Mark k={k} label={r.outcome === 'emergency' ? outLabel(c, 'emergency') : needsFollow(r) ? c.t('needsFollow') : outLabel(c, r.outcome)} />;
}

export function Transcript({ c, r, assistant }: { c: Ctx; r: CallRow; assistant: string }) {
  const turns = useMemo(() => parseTranscript(r.transcript, r.durSec || null, r.name), [r]);
  if (!turns.length) return <p className="ov-note">{r.summary || c.t('noTranscript')}</p>;
  return <>{turns.map((x) => <div className="ov-tline" key={x.index}><b>{x.role === 'agent' ? assistant : x.role === 'caller' ? c.t('caller') : x.speaker}</b><span>{x.text}</span></div>)}</>;
}

export function callBack(c: Ctx, r: CallRow, toast: (m: string, t?: 'info') => void) {
  const name = callName(c, r);
  if (r.phone) { toast(`${c.t('callBack')}: ${name} · ${r.phone}`, 'info'); window.location.href = `tel:${r.phone}`; } else toast(`${c.t('callBack')}: ${name}`, 'info');
}

export interface RecentProps {
  c: Ctx; rows: CallRow[]; assistant: string; newestId: string | null;
  filters: Set<string>; setFilters: (f: Set<string>) => void;
  onReview: (ids: string[], on: boolean) => Promise<boolean>; onSpam: (id: string, prev: CallRow['status']) => Promise<boolean>; onRevert: (id: string, status: CallRow['status']) => Promise<boolean>;
  limit: number; setLimit: (n: number) => void;
}

export function RecentCalls(p: RecentProps) {
  const { c, rows, filters, setFilters, limit, setLimit } = p, { t, fmt } = c;
  const nav = useNavigate();
  const { toast } = useToast();
  const [sorts, setSorts] = useState<SortSpec[]>([{ k: 'time', dir: 'desc' }]);
  const [cols, setCols] = useState<Record<ColKey, boolean>>({ topic: true, dur: true, value: c.canMoney });
  const [dens, setDens] = useState<'comfy' | 'compact'>(() => (LS.get('dens') === 'compact' ? 'compact' : 'comfy'));
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [live, setLive] = useState('');
  const lastSel = useRef<string | null>(null);
  const [menu, setMenu] = useState<null | { row: CallRow; anchor: HTMLElement | null; point?: { x: number; y: number } | null; restore: HTMLElement | null }>(null);
  const [popMenu, setPopMenu] = useState<null | { kind: 'cols' | 'more'; anchor: HTMLElement }>(null);
  const [drawer, setDrawer] = useState<null | { id: string; opener: HTMLElement | null }>(null);
  const tbody = useRef<HTMLTableSectionElement>(null);
  const [focusId, setFocusId] = useState<string | null>(null);

  const spam = useMemo(() => new Set<string>(), []);
  const all = useMemo(() => filterAndSort(rows, filters, sorts, { spam, name: (r) => callName(c, r), outcomeLabel: (o) => outLabel(c, o), locale: c.locale }), [rows, filters, sorts, spam, c]);
  const shown = all.slice(0, limit), ids = shown.map((r) => r.id);
  useEffect(() => { setSel((s) => { const keep = new Set([...s].filter((id) => rows.some((r) => r.id === id))); return keep.size === s.size ? s : keep; }); }, [rows]);
  useEffect(() => { if (focusId) { tbody.current?.querySelector<HTMLElement>(`tr[data-id="${focusId}"]`)?.focus(); setFocusId(null); } }, [focusId, expanded, sel]);

  const toggleSel = (id: string, shift: boolean) => setSel((s) => {
    const n = new Set(s);
    if (shift && lastSel.current) { const a = ids.indexOf(lastSel.current), b = ids.indexOf(id); if (a >= 0) ids.slice(Math.min(a, b), Math.max(a, b) + 1).forEach((x) => n.add(x)); else n.add(id); }
    else if (n.has(id)) n.delete(id); else n.add(id);
    lastSel.current = id; return n;
  });
  const toggleFilter = (f: string) => { const n = new Set(filters); if (n.has(f)) n.delete(f); else n.add(f); setFilters(n); setLimit(12); };
  const toggleExpand = (id: string) => setExpanded((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const review = async (idList: string[]) => {
    const targets = idList.filter((id) => rows.find((r) => r.id === id && !r.reviewed));
    if (!targets.length) return;
    const ok = await p.onReview(targets, true);
    if (!ok) { toast(t('toastReviewFail'), 'error'); return; }
    toast(t('reviewed', { n: fmt.nf(targets.length) }), 'success', { action: { label: t('undo'), onClick: () => { void p.onReview(targets, false); } } });
  };
  const spamIt = async (r: CallRow) => {
    const prev = r.status;
    if (!(await p.onSpam(r.id, prev))) { toast(t('toastSpamFail'), 'error'); return; }
    toast(`${t('m_spam')}: ${callName(c, r)}`, 'success', { action: { label: t('undo'), onClick: () => { void p.onRevert(r.id, prev); } } });
  };
  const copy = async (s: string) => { try { await navigator.clipboard.writeText(s); return true; } catch { return false; } };
  const rowItems = (r: CallRow): MenuItem[] => [
    { label: t('m_open'), icon: <I as={Eye} sm />, shortcut: '↵', onSelect: () => setDrawer({ id: r.id, opener: menu?.restore ?? null }) },
    { label: t('m_callback'), icon: <I as={Phone} sm />, onSelect: () => callBack(c, r, toast) },
    { label: t('m_copyNum'), icon: <I as={Copy} sm />, disabled: !r.phone, onSelect: () => { void copy(r.phone ?? '').then((ok) => toast(ok ? t('m_copied') : t('toastReviewFail'), ok ? 'success' : 'error')); } },
    { sep: true },
    { label: t('m_reviewed'), icon: <I as={Check} sm />, disabled: !needsFollow(r), onSelect: () => { void review([r.id]); } },
    { label: t('m_spam'), icon: <I as={Flag} sm />, disabled: r.outcome === 'spam', onSelect: () => { void spamIt(r); } },
  ];

  const onSort = (k: SortKey, shift: boolean) => {
    const n = nextSorts(sorts, k, shift); setSorts(n);
    setLive(t('sortedBy', { c: n.map((s) => t(SORT_LABEL[s.k])).join(' › '), d: t(n[0].dir) }));
  };
  const rowKey = (e: React.KeyboardEvent<HTMLTableRowElement>, r: CallRow) => {
    if (e.target !== e.currentTarget) return;
    const trs = Array.from(tbody.current?.querySelectorAll<HTMLTableRowElement>('tr.ov-data-row') ?? []), i = trs.indexOf(e.currentTarget);
    const go = (j: number) => { const x = trs[Math.max(0, Math.min(trs.length - 1, j))]; if (x) { trs.forEach((y) => { y.tabIndex = -1; }); x.tabIndex = 0; x.focus(); } };
    const k = e.key, openK = c.rtl ? 'ArrowLeft' : 'ArrowRight', closeK = c.rtl ? 'ArrowRight' : 'ArrowLeft';
    if (k === 'ArrowDown') { e.preventDefault(); go(i + 1); } else if (k === 'ArrowUp') { e.preventDefault(); go(i - 1); }
    else if (k === 'Home') { e.preventDefault(); go(0); } else if (k === 'End') { e.preventDefault(); go(trs.length - 1); }
    else if (k === openK) { e.preventDefault(); if (!expanded.has(r.id)) { toggleExpand(r.id); setFocusId(r.id); } }
    else if (k === closeK) { e.preventDefault(); if (expanded.has(r.id)) { toggleExpand(r.id); setFocusId(r.id); } }
    else if (k === 'Enter') { e.preventDefault(); setDrawer({ id: r.id, opener: e.currentTarget }); }
    else if (k === ' ') { e.preventDefault(); toggleSel(r.id, e.shiftKey); setFocusId(r.id); }
    else if (k === 'ContextMenu' || (k === 'F10' && e.shiftKey)) { e.preventDefault(); setMenu({ row: r, anchor: e.currentTarget.querySelector<HTMLElement>('[data-menu]'), restore: e.currentTarget }); }
  };

  const colCount = 6 + Object.values(cols).filter(Boolean).length - (c.canMoney ? 0 : 0);
  const allSel = shown.length > 0 && shown.every((r) => sel.has(r.id)), someSel = shown.some((r) => sel.has(r.id));
  const th = (k: SortKey, label: string, num?: boolean) => {
    const i = sorts.findIndex((s) => s.k === k), cur = sorts[i], asc = cur?.dir === 'asc';
    return (
      <th scope="col" className={num ? 'ov-t-num' : ''} aria-sort={cur ? (asc ? 'ascending' : 'descending') : undefined}>
        <button className="ov-th-btn" type="button" style={num ? { flexDirection: 'row-reverse' } : undefined} onClick={(e) => onSort(k, e.shiftKey)}>
          {label}
          {cur ? <span className="ov-sort-live"><I as={asc ? ArrowUp : ArrowDown} sm />{sorts.length > 1 ? <span className="ov-num" style={{ fontSize: 12 }}>{fmt.nf(i + 1)}</span> : null}</span> : <span style={{ opacity: 0.45 }}><I as={ArrowUpDown} sm /></span>}
        </button>
      </th>
    );
  };
  const check = (checked: boolean, label: string, onChange: (e: React.ChangeEvent<HTMLInputElement>) => void, indet?: boolean, extra?: object) => (
    <label className="ov-check"><input type="checkbox" checked={checked} aria-label={label} ref={(el) => { if (el) el.indeterminate = !!indet; }} onChange={onChange} {...extra} /><span className="ov-check__box"><I as={Check} /></span></label>
  );
  const valueOn = c.canMoney && cols.value;

  return (
    <section className="ov-card ov-tbl-card" id="ov-sec-recent" aria-labelledby="ov-h-recent" style={{ ['--row-h' as string]: dens === 'compact' ? '44px' : '56px' } as React.CSSProperties}>
      <div className="ov-card__head">
        <div><h2 className="ov-card__title" id="ov-h-recent">{t('recent')}</h2><p className="ov-note ov-card__sub">{t('recent_sub', { n: fmt.nf(shown.length) })}</p></div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className="ov-btn ov-btn--secondary ov-btn--sm" type="button" aria-haspopup="menu" aria-expanded={popMenu?.kind === 'cols'} onClick={(e) => setPopMenu({ kind: 'cols', anchor: e.currentTarget })}><I as={Columns3} sm />{t('cols')}</button>
          <div className="ov-seg" role="group" aria-label={t('dens')}>
            {(['comfy', 'compact'] as const).map((d) => <button key={d} type="button" aria-pressed={dens === d} onClick={() => { setDens(d); LS.set('dens', d); }}>{t(d)}</button>)}
          </div>
        </div>
      </div>
      <div className="ov-tools" role="group" aria-label={t('filterOutcome')}>
        {QUICK_FILTERS.map((f) => <button key={f} className="ov-chip ov-chip--filter" type="button" aria-pressed={filters.has(f)} onClick={() => toggleFilter(f)}>{t(QUICK_LABEL[f])}</button>)}
        {EXTRA_OUTCOMES.filter((o) => filters.has('o:' + o)).map((o) => (
          <span key={o} className="ov-chip ov-chip--filter ov-is-selected" aria-label={`${t('filterOutcome')}: ${outLabel(c, o)}`}>{outLabel(c, o)}
            <button className="ov-chip__x" type="button" aria-label={`${t('clearFilters')}: ${outLabel(c, o)}`} onClick={() => toggleFilter('o:' + o)}><I as={Check} sm className="ov-x" /></button></span>
        ))}
        <button className="ov-btn ov-btn--ghost ov-btn--sm" type="button" aria-haspopup="menu" aria-expanded={popMenu?.kind === 'more'} onClick={(e) => setPopMenu({ kind: 'more', anchor: e.currentTarget })}><I as={Filter} sm />{t('moreFilters')}</button>
        {filters.size ? <button className="ov-btn ov-btn--ghost ov-btn--sm" type="button" onClick={() => setFilters(new Set())}>{t('clearFilters')}</button> : null}
      </div>
      <div className="ov-vh" role="status" aria-live="polite">{live}</div>

      {!all.length ? (
        <div className="ov-empty" style={{ paddingBlock: 24 }}><p className="ov-secondary">{rows.length ? t('noMatch') : t('e_table')}</p>{filters.size ? <button className="ov-btn ov-btn--secondary" type="button" onClick={() => setFilters(new Set())}>{t('clearFilters')}</button> : null}</div>
      ) : (
        <>
          <div className="ov-tbl-wrap">
            <table className="ov-tbl" role="grid" aria-multiselectable="true" aria-rowcount={all.length}>
              <caption className="ov-vh">{t('recent')}</caption>
              <thead><tr role="row">
                <th scope="col" className="ov-c-sel">{check(allSel, t('selectAll'), () => setSel((s) => { const n = new Set(s); ids.forEach((id) => (allSel ? n.delete(id) : n.add(id))); return n; }), someSel && !allSel)}</th>
                <th scope="col">{t('c_status')}</th>{th('time', t('c_time'))}{th('caller', t('c_caller'))}
                {cols.topic ? <th scope="col">{t('c_topic')}</th> : null}{th('outcome', t('c_outcome'))}{cols.dur ? th('dur', t('c_dur'), true) : null}{valueOn ? th('value', t('c_value'), true) : null}
                <th scope="col" className="ov-c-act"><span className="ov-vh">{t('rowMenu', { n: '' })}</span></th>
              </tr></thead>
              <tbody ref={tbody}>
                {shown.map((r, i) => {
                  const nm = callName(c, r), open = expanded.has(r.id), on = sel.has(r.id);
                  return [
                    <tr key={r.id} role="row" className={`ov-data-row${on ? ' ov-is-selected' : ''}${p.newestId === r.id ? ' ov-is-hot' : ''}`} data-id={r.id} tabIndex={i === 0 ? 0 : -1} aria-selected={on} aria-expanded={open}
                      onKeyDown={(e) => rowKey(e, r)}
                      onClick={(e) => { if (!(e.target as HTMLElement).closest('button,a,label,input,[data-tip]') && (e.metaKey || e.ctrlKey || e.shiftKey)) toggleSel(r.id, e.shiftKey); }}
                      onContextMenu={(e) => { e.preventDefault(); setMenu({ row: r, anchor: null, point: { x: e.clientX, y: e.clientY }, restore: e.currentTarget }); }}>
                      <td className="ov-c-sel">{check(on, t('selectRow', { n: nm }), (e) => toggleSel(r.id, (e.nativeEvent as MouseEvent).shiftKey === true))}</td>
                      <td>{statusMark(c, r)}</td>
                      <td><span title={exactTime(c, r)} tabIndex={0}>{relTime(c, r)}</span></td>
                      <td className="ov-c-caller"><button className="ov-th-btn" type="button" style={{ fontWeight: 600, minHeight: 44 }} onClick={(e) => setDrawer({ id: r.id, opener: e.currentTarget })}><bdi>{nm}</bdi></button>{r.name && r.phone ? <span className="ov-muted ov-note"><bdi dir="ltr">{r.phone}</bdi></span> : null}</td>
                      {cols.topic ? <td className="ov-c-topic"><span>{r.topic}</span></td> : null}
                      <td>{outChip(c, r.outcome)}</td>
                      {cols.dur ? <td className="ov-t-num ov-num">{fmt.dur(r.durSec)}</td> : null}
                      {valueOn ? <td className="ov-t-num ov-num">{r.value ? fmt.money(r.value) : <span className="ov-muted">—</span>}</td> : null}
                      <td className="ov-c-act"><div className="ov-cell-actions">
                        <button className="ov-btn ov-btn--ghost ov-btn--icon ov-btn--sm" type="button" aria-expanded={open} aria-label={t(open ? 'collapse' : 'expand')} onClick={() => toggleExpand(r.id)}><I as={open ? ChevronUp : ChevronDown} sm /></button>
                        <button className="ov-btn ov-btn--ghost ov-btn--icon ov-btn--sm" type="button" data-menu aria-haspopup="menu" aria-label={t('rowMenu', { n: nm })} onClick={(e) => setMenu({ row: r, anchor: e.currentTarget, restore: e.currentTarget })}><I as={MoreHorizontal} sm /></button>
                      </div></td>
                    </tr>,
                    open ? (
                      <tr key={r.id + ':d'} className="ov-row-detail" role="row"><td colSpan={colCount}><div className="ov-detail"><div><Transcript c={c} r={r} assistant={p.assistant} /></div>
                        <div className="ov-detail__act"><button className="ov-btn ov-btn--secondary ov-btn--sm" type="button" onClick={() => callBack(c, r, toast)}><I as={Phone} sm />{t('callBack')}</button><button className="ov-btn ov-btn--ghost ov-btn--sm" type="button" onClick={(e) => setDrawer({ id: r.id, opener: e.currentTarget })}>{t('m_open')}</button></div></div></td></tr>
                    ) : null,
                  ];
                })}
              </tbody>
            </table>
          </div>
          <div className="ov-ccards">
            {shown.map((r) => {
              const nm = callName(c, r), on = sel.has(r.id);
              return (
                <div key={r.id} className={`ov-ccard${on ? ' ov-is-selected' : ''}`}>
                  {check(on, t('selectRow', { n: nm }), (e) => toggleSel(r.id, (e.nativeEvent as MouseEvent).shiftKey === true))}
                  <div className="ov-ccard__main" role="button" tabIndex={0} onClick={(e) => setDrawer({ id: r.id, opener: e.currentTarget })} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setDrawer({ id: r.id, opener: e.currentTarget }); } }}>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>{statusMark(c, r)}<strong><bdi>{nm}</bdi></strong><span className="ov-muted ov-note">{relTime(c, r)}</span></div>
                    <div className="ov-note">{r.topic}</div>
                    <div className="ov-ccard__meta">{outChip(c, r.outcome)}<span className="ov-num ov-note">{fmt.dur(r.durSec)}</span>{c.canMoney && r.value ? <span className="ov-num ov-note">{fmt.money(r.value)}</span> : null}</div>
                  </div>
                  <button className="ov-btn ov-btn--ghost ov-btn--icon" type="button" aria-haspopup="menu" aria-label={t('rowMenu', { n: nm })} onClick={(e) => setMenu({ row: r, anchor: e.currentTarget, restore: e.currentTarget })}><I as={MoreHorizontal} /></button>
                </div>
              );
            })}
          </div>
          {all.length > shown.length ? <div className="ov-pager"><button className="ov-btn ov-btn--secondary" type="button" onClick={() => setLimit(limit + 12)}>{t('loadMore')}</button></div> : null}
        </>
      )}

      {menu ? <Menu anchor={menu.anchor} point={menu.point} items={rowItems(menu.row)} label={t('rowMenu', { n: callName(c, menu.row) })} rtl={c.rtl} lang={c.lang} restore={menu.restore} onClose={() => setMenu(null)} /> : null}
      {popMenu?.kind === 'cols' ? (
        <Menu anchor={popMenu.anchor} placement="bottom-end" label={t('cols')} rtl={c.rtl} lang={c.lang} onClose={() => setPopMenu(null)}
          items={[{ heading: t('cols') }, ...((['topic', 'dur', ...(c.canMoney ? ['value'] : [])] as ColKey[]).map((k): MenuItem => ({ label: t('c_' + k), check: cols[k], onSelect: () => setCols((s) => ({ ...s, [k]: !s[k] })) })))]} />
      ) : null}
      {popMenu?.kind === 'more' ? (
        <Menu anchor={popMenu.anchor} label={t('moreFilters')} rtl={c.rtl} lang={c.lang} onClose={() => setPopMenu(null)}
          items={[{ heading: t('filterOutcome') }, ...EXTRA_OUTCOMES.map((o): MenuItem => ({ label: outLabel(c, o), check: filters.has('o:' + o), onSelect: () => toggleFilter('o:' + o) }))]} />
      ) : null}
      {sel.size ? (
        <div className="ov-root ov-layers" dir={c.rtl ? 'rtl' : 'ltr'} lang={c.lang} style={{ pointerEvents: 'none' }}>
          <div className="ov-bulk" role="toolbar" aria-label={t('selected', { n: fmt.nf(sel.size) })}>
            <span className="ov-num" style={{ fontWeight: 600 }}>{t('selected', { n: fmt.nf(sel.size) })}</span>
            <button className="ov-btn ov-btn--secondary ov-btn--sm" type="button" onClick={() => { void review([...sel]); setSel(new Set()); }}><I as={Check} sm />{t('markReviewed')}</button>
            <button className="ov-btn ov-btn--secondary ov-btn--sm" type="button" onClick={async () => {
              const lines = [...sel].map((id) => rows.find((r) => r.id === id)).filter((r): r is CallRow => !!r).map((r) => [callName(c, r), r.phone ?? '', r.topic, outLabel(c, r.outcome), fmt.dur(r.durSec), c.canMoney ? r.value : ''].map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','));
              toast((await copy(lines.join('\n'))) ? t('copied', { n: fmt.nf(lines.length) }) : t('toastReviewFail'), 'success');
            }}><I as={Copy} sm />{t('copyCsv')}</button>
            <button className="ov-btn ov-btn--ghost ov-btn--sm" type="button" onClick={() => setSel(new Set())}>{t('clearSel')}</button>
          </div>
        </div>
      ) : null}
      {drawer ? (() => {
        const r = rows.find((x) => x.id === drawer.id); if (!r) return null;
        const nm = callName(c, r);
        return (
          <Drawer rtl={c.rtl} lang={c.lang} restore={drawer.opener} title={nm} closeLabel={t('close')} onClose={() => setDrawer(null)}
            head={<div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>{statusMark(c, r)}<div><div className="ov-card__title"><bdi>{nm}</bdi></div><div className="ov-note">{t('drawer_title')}</div></div></div>}
            foot={<><button className="ov-btn ov-btn--primary" type="button" onClick={() => callBack(c, r, toast)}><I as={Phone} sm />{t('callBack')}</button>
              {needsFollow(r) ? <button className="ov-btn ov-btn--secondary" type="button" onClick={() => { void review([r.id]); setDrawer(null); }}>{t('markReviewed')}</button> : null}
              <button className="ov-btn ov-btn--ghost" type="button" onClick={() => nav(`/dashboard/calls/${r.id}`)}>{t('m_openFull')}</button></>}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{outChip(c, r.outcome)}{needsFollow(r) ? <Chip kind="warning"><Mark k="warning" />{t('needsFollow')}</Chip> : null}{r.after ? <Chip>{t('f_after')}</Chip> : null}</div>
            {r.topic ? <p style={{ font: '500 var(--fs-copy)/1.4 var(--font-sans)' }}>{r.topic}</p> : null}
            <dl className="ov-kv">
              <dt>{t('c_time')}</dt><dd>{exactTime(c, r)}</dd><dt>{t('duration')}</dt><dd className="ov-num">{fmt.dur(r.durSec)}</dd>
              <dt>{t('phone')}</dt><dd className="ov-num" dir="ltr" style={{ textAlign: 'start' }}>{r.phone ?? '—'}</dd>
              {c.canMoney ? <><dt>{t('value')}</dt><dd className="ov-num">{r.value ? fmt.money(r.value) : '—'}</dd></> : null}
            </dl>
            {r.recordingUrl ? <audio controls preload="none" src={r.recordingUrl} style={{ width: '100%' }} aria-label={t('recording')} /> : null}
            <div><h3 className="ov-eyebrow" style={{ marginBottom: 8 }}>{t('transcript')}</h3><div style={{ display: 'grid', gap: 10 }}><Transcript c={c} r={r} assistant={p.assistant} /></div></div>
          </Drawer>
        );
      })() : null}
    </section>
  );
}
