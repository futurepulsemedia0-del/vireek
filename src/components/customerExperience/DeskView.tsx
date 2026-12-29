import { useEffect, useState } from 'react';
import { CAUSES, REMEDY_CAP_CENTS, REMEDY_OPTIONS_CENTS, deskRows, isActive, matchesFilter, minutesLeft, type CaseFilter, type CaseSort, type Cause, type CxCase } from '@/lib/customerExperience';
import type { CasePatch } from '@/lib/customerExperienceApi';
import { Chip, Empty, type Cx } from './shared';

const FILTERS: CaseFilter[] = ['all', 'overdue', 'threat', 'critical', 'price'];

export function DeskView({ cx, selectedId, onSelect, save }: {
  cx: Cx; selectedId: string | null; onSelect: (id: string) => void;
  save: (c: CxCase, patch: CasePatch) => Promise<boolean>;
}) {
  const { t, data, now, money, num } = cx;
  const [filter, setFilter] = useState<CaseFilter>('all');
  const [sort, setSort] = useState<CaseSort>('sla');
  const [query, setQuery] = useState('');
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [undo, setUndo] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [remedy, setRemedy] = useState(0);
  const [busy, setBusy] = useState(false);

  const rows = deskRows(data.cases, filter, query, sort, now);
  const current = rows.find((c) => c.id === selectedId) ?? rows[0];
  const selected = rows.filter((c) => checked.has(c.id) && !c.assigned_to);
  const active = data.cases.filter(isActive);

  useEffect(() => { setNote(''); setRemedy(current?.remedy_requested_cents ?? current?.remedy_cents ?? 0); }, [current?.id, current?.remedy_cents, current?.remedy_requested_cents]);

  const duration = (m: number) => `${num(Math.floor(Math.abs(m) / 60))}${t('h')} ${num(Math.abs(m) % 60)}${t('m')}`;
  const sla = (c: CxCase) => {
    const left = minutesLeft(c, now);
    if (left === null) return <Chip kind="ok">{t('done')}</Chip>;
    if (left < 0) return <Chip kind="danger">{t('late', { t: duration(left) })}</Chip>;
    return <Chip kind={left < 60 ? 'warn' : 'info'}>{t('left', { t: duration(left) })}</Chip>;
  };
  const scoreText = (c: CxCase) => `${num(c.score)} / ${num(c.survey_type === 'nps' ? 10 : 5)}`;
  const run = async (fn: () => Promise<unknown>) => { setBusy(true); try { await fn(); } finally { setBusy(false); } };

  const assign = () => run(async () => {
    const done: string[] = [];
    for (const c of selected) if (await save(c, { assigned_to: cx.userId })) done.push(c.id);
    setUndo(done);
    setChecked(new Set());
  });
  const undoAssign = () => run(async () => {
    for (const c of data.cases.filter((x) => undo.includes(x.id))) await save(c, { assigned_to: null });
    setUndo([]);
  });

  const overCap = remedy > REMEDY_CAP_CENTS && !cx.isOwner;
  const tech = current ? cx.invitationById.get(current.invitation_id)?.technician_id : null;

  return (
    <div className="cx-stack">
      <div className="cx-hz">
        <input id="cx-search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('search')} aria-label={t('search')} style={{ flex: 1, minWidth: 140 }} />
        <span className="cx-note" aria-live="polite">{t('results', { n: num(rows.length) })}</span>
      </div>
      <div className="cx-hz" role="group">
        {FILTERS.map((f) => (
          <button key={f} type="button" className="cx-btn" aria-pressed={filter === f} onClick={() => setFilter(f)}>
            {t(`f.${f}`)} {num(active.filter((c) => matchesFilter(c, f, now)).length)}
          </button>
        ))}
      </div>
      {!rows.length ? (
        <Empty title={t(query ? 'e.nores' : filter !== 'all' ? 'e.filtered' : 'e.desk')} body={!query && filter === 'all' ? t('e.deskB') : undefined} />
      ) : (
        <>
          {selected.length > 0 && (
            <div className="cx-bulk">
              <b>{t('selected', { n: num(selected.length) })}</b>
              <button type="button" className="cx-btn" disabled={busy} onClick={assign}>{t('assign')}</button>
              <button type="button" className="cx-btn" onClick={() => setChecked(new Set())}>{t('clear')}</button>
            </div>
          )}
          <div className="cx-grid cx-split">
            <div className="cx-scroll">
              <table className="cx-rt">
                <thead><tr>
                  <th><span className="sr-only">{t('assign')}</span></th><th>{t('cust')}</th>
                  <th aria-sort={sort === 'score' ? 'ascending' : 'none'}><button type="button" className="cx-lnk" onClick={() => setSort('score')}>{t('score')}</button></th>
                  <th>{t('why')}</th>
                  <th aria-sort={sort === 'sla' ? 'ascending' : 'none'}><button type="button" className="cx-lnk" onClick={() => setSort('sla')}>{t('sla')}</button></th>
                  <th>{t('stt')}</th>
                </tr></thead>
                <tbody>
                  {rows.map((c) => (
                    <tr key={c.id} data-current={c.id === current.id || undefined}>
                      <td><input type="checkbox" aria-label={c.customer_name} disabled={!!c.assigned_to} checked={checked.has(c.id)}
                        onChange={() => setChecked((s) => { const n = new Set(s); if (!n.delete(c.id)) n.add(c.id); return n; })} /></td>
                      <td data-l={t('cust')}><button type="button" className="cx-lnk" onClick={() => onSelect(c.id)}><b>{c.customer_name}</b></button></td>
                      <td data-l={t('score')}>{scoreText(c)}</td>
                      <td data-l={t('why')}>{t(`cause.${c.cause ?? 'none'}`)}</td>
                      <td data-l={t('sla')}>{sla(c)}</td>
                      <td data-l={t('stt')}>{c.assigned_to ? <Chip kind="ok">{t(c.assigned_to === cx.userId ? 'yours' : 'taken')}</Chip> : <Chip kind="info">{t(`status.${c.status}`)}</Chip>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <section className="cx-card cx-stack" aria-label={current.customer_name}>
              <div className="cx-hz">
                <h2 style={{ margin: 0 }}>{current.customer_name}</h2>
                <Chip kind={current.severity === 'critical' ? 'danger' : 'warn'}>{scoreText(current)}</Chip>
                {current.review_threat && <Chip kind="danger">{t('f.threat')}</Chip>}
              </div>
              <div className="cx-note">{t('comment')} · {t('tech')}: {(tech && data.techNames[tech]) || '—'}</div>
              <blockquote className="cx-q" dir="auto">{current.comment || t('noComment')}</blockquote>
              <label className="cx-stack" style={{ gap: 4 }}><span className="cx-cap">{t('recordCause')}</span>
                <select value={current.cause ?? ''} disabled={busy} onChange={(e) => run(() => save(current, { cause: (e.target.value || null) as Cause | null }))}>
                  <option value="">{t('cause.none')}</option>
                  {CAUSES.map((c) => <option key={c} value={c}>{t(`cause.${c}`)}</option>)}
                </select>
              </label>
              <label className="cx-hz"><input type="checkbox" checked={current.review_threat} disabled={busy} onChange={(e) => run(() => save(current, { review_threat: e.target.checked }))} /> {t('threat')}</label>
              {current.cause === 'price' && <p className="cx-note">{t('priceTip')}</p>}
              {current.review_threat && <p className="cx-note">{t('threatTip')}</p>}
              <div className="cx-box cx-stack">
                <label className="cx-stack" style={{ gap: 4 }}><span className="cx-cap">{t('remedy')}</span>
                  <select value={remedy} onChange={(e) => setRemedy(Number(e.target.value))}>
                    {REMEDY_OPTIONS_CENTS.map((v) => <option key={v} value={v}>{v ? money(v) : t('none')}</option>)}
                  </select>
                </label>
                <p className="cx-note">{t('cap')}</p>
                {current.remedy_requested_cents != null && (
                  <div className="cx-hz"><Chip kind="warn">{t('requested', { v: money(current.remedy_requested_cents) })}</Chip>
                    {cx.isOwner && <button type="button" className="cx-btn" disabled={busy} onClick={() => run(() => save(current, { remedy_cents: current.remedy_requested_cents, remedy_requested_cents: null }))}>{t('approve')}</button>}
                  </div>
                )}
                <div><button type="button" className="cx-btn" disabled={busy} onClick={() => run(() => save(current, overCap ? { remedy_requested_cents: remedy } : { remedy_cents: remedy, remedy_requested_cents: null }))}>{t(overCap ? 'request' : 'save')}</button></div>
              </div>
              <div className="cx-hz">
                {current.customer_phone ? <a className="cx-btn cx-primary" href={`tel:${current.customer_phone}`}>{t('call')}</a>
                  : current.customer_email ? <a className="cx-btn cx-primary" href={`mailto:${current.customer_email}`}>{t('email')}</a> : null}
                {current.status === 'open' && <button type="button" className="cx-btn" disabled={busy} onClick={() => run(() => save(current, { status: 'contacted' }))}>{t('markContacted')}</button>}
              </div>
              <textarea rows={2} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('note')} aria-label={t('note')} />
              <div className="cx-hz">
                <button type="button" className="cx-btn" disabled={busy || !note.trim()} onClick={() => run(() => save(current, { status: 'resolved', resolution_note: note.trim() }))}>{t('resolve')}</button>
                <button type="button" className="cx-btn" disabled={busy || !note.trim()} onClick={() => run(() => save(current, { status: 'dismissed', resolution_note: note.trim() }))}>{t('dismiss')}</button>
              </div>
            </section>
          </div>
        </>
      )}
      {undo.length > 0 && (
        <div className="cx-toast" role="status">
          <span>{t('assigned', { n: num(undo.length) })}</span>
          <button type="button" className="cx-btn" disabled={busy} onClick={undoAssign}>{t('undo')}</button>
          <button type="button" className="cx-btn" onClick={() => setUndo([])}>{t('close')}</button>
        </div>
      )}
    </div>
  );
}
