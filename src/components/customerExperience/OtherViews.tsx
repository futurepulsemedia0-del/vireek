import { useState } from 'react';
import { Link } from 'react-router-dom';
import { MIN_SAMPLE, monthlyPulse, techStats, visibleRange } from '@/lib/customerExperience';
import { INVITATION_FETCH_LIMIT } from '@/lib/surveysApi';
import { renderMergeTags, type SurveyTemplate, type SurveyTemplateInput, type SurveyType } from '@/lib/surveys';
import { Chip, Empty, TypePicker, type Cx } from './shared';

export function WarrantyView({ cx }: { cx: Cx }) {
  const { t, data, money, num } = cx;
  const [state, setState] = useState('all');
  const link = <Link className="cx-btn" to="/dashboard/warranty-claims">{t('openWarranty')}</Link>;
  if (!data.claims.length) return <Empty title={t('e.warranty')} action={link} />;
  const states = [...new Set(data.claims.map((c) => c.status))];
  const rows = data.claims.filter((c) => state === 'all' || c.status === state);
  const sum = (k: 'part_cost_cents' | 'estimated_recovery_cents') => rows.reduce((a, c) => a + (c[k] ?? 0), 0);
  return (
    <div className="cx-stack">
      <div className="cx-grid cx-kpis">
        <div className="cx-card"><div className="cx-cap">{t('cost')}</div><div className="cx-hero">{money(sum('part_cost_cents'))}</div></div>
        <div className="cx-card"><div className="cx-cap">{t('recovery')}</div><div className="cx-hero">{money(sum('estimated_recovery_cents'))}</div></div>
      </div>
      <div className="cx-hz" role="group">
        {['all', ...states].map((s) => (
          <button key={s} type="button" className="cx-btn" aria-pressed={state === s} onClick={() => setState(s)}>
            {s === 'all' ? t('f.all') : t(`ws.${s}`)} {num(s === 'all' ? data.claims.length : data.claims.filter((c) => c.status === s).length)}
          </button>
        ))}
      </div>
      <div className="cx-card cx-scroll">
        <table>
          <thead><tr><th>{t('cust')}</th><th>{t('part')}</th><th>{t('state')}</th><th>{t('cost')}</th></tr></thead>
          <tbody>
            {rows.map((c) => (
              <tr key={c.id}>
                <td>{c.customer_name}</td><td dir="auto">{c.part_description ?? '—'}</td>
                <td><Chip kind={c.status === 'denied' ? 'danger' : c.status === 'approved' || c.status === 'credit_received' ? 'ok' : 'info'}>{t(`ws.${c.status}`)}</Chip></td>
                <td>{c.part_cost_cents == null ? '—' : money(c.part_cost_cents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div>{link}</div>
    </div>
  );
}

export function SurveyView({ cx, onEdit, onPatch }: {
  cx: Cx; onEdit: (tpl: SurveyTemplate | null) => void;
  onPatch: (tpl: SurveyTemplate, patch: Partial<SurveyTemplateInput>) => void;
}) {
  const { t, data, num } = cx;
  const [id, setId] = useState<string | null>(null);
  const tpl = data.templates.find((x) => x.id === id) ?? data.templates[0];
  const create = <button type="button" className="cx-btn cx-primary" onClick={() => onEdit(null)}>{t('new')}</button>;
  if (!tpl) return <Empty title={t('e.survey')} action={create} />;
  const scores = tpl.survey_type === 'nps' ? Array.from({ length: 11 }, (_, i) => i) : [1, 2, 3, 4, 5];
  const commit = (key: 'send_delay_minutes' | 'cooldown_days', value: number, max: number) => {
    if (Number.isFinite(value) && value >= 0 && value <= max && value !== tpl[key]) onPatch(tpl, { [key]: Math.round(value) });
  };
  return (
    <div className="cx-grid cx-split">
      <section className="cx-card cx-stack">
        <span className="cx-cap">{t('preview')}</span>
        <div className="cx-phone cx-stack">
          <b dir="auto">{tpl.question}</b>
          <div className="cx-scale" aria-hidden="true">{scores.map((s) => <span key={s}>{num(s)}</span>)}</div>
          {tpl.follow_up_question && <span dir="auto">{tpl.follow_up_question}</span>}
        </div>
        <p className="cx-note" dir="auto">{renderMergeTags(tpl.sms_body, { customer_first_name: '…', business_name: '…', link: '…' })}</p>
      </section>
      <section className="cx-card cx-stack">
        <div className="cx-hz">
          <select value={tpl.id} onChange={(e) => setId(e.target.value)} aria-label={t('tab.survey')}>
            {data.templates.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
          <button type="button" className="cx-btn" onClick={() => onEdit(tpl)}>{t('edit')}</button>
          {create}
        </div>
        {/* Keys remount the inputs so they follow the saved value. */}
        <label className="cx-stack" style={{ gap: 4 }}><span className="cx-cap">{t('delay')}</span>
          <input key={`${tpl.id}-d-${tpl.send_delay_minutes}`} type="number" min={0} max={168} step={0.5} defaultValue={tpl.send_delay_minutes / 60} onBlur={(e) => commit('send_delay_minutes', Number(e.target.value) * 60, 10080)} />
        </label>
        <label className="cx-stack" style={{ gap: 4 }}><span className="cx-cap">{t('cooldown')}</span>
          <input key={`${tpl.id}-c-${tpl.cooldown_days}`} type="number" min={0} max={365} defaultValue={tpl.cooldown_days} onBlur={(e) => commit('cooldown_days', Number(e.target.value), 365)} />
        </label>
        <label className="cx-hz"><input type="checkbox" checked={tpl.auto_send} onChange={(e) => onPatch(tpl, { auto_send: e.target.checked })} /> {t('auto')}</label>
        <p className="cx-note">{t('optout')}</p>
        <div><Link className="cx-btn" to="/dashboard/surveys">{t('openSurveys')}</Link></div>
      </section>
    </div>
  );
}

export function PulseView({ cx }: { cx: Cx }) {
  const { t, data, num, date } = cx;
  const [type, setType] = useState<SurveyType>('nps');
  const [pick, setPick] = useState(5);
  const [table, setTable] = useState(false);
  const points = monthlyPulse(data.invitations, data.cases, type, new Date(cx.now));
  const min = type === 'nps' ? 0 : 1;
  const max = type === 'nps' ? 10 : 5;
  const x = (i: number) => 50 + i * 108;
  const y = (v: number) => 190 - ((v - min) / (max - min)) * 160;
  const month = (d: Date) => date(d, { month: 'short', timeZone: 'UTC' });
  const sel = points[pick];
  const has = points.some((p) => p.n);
  return (
    <section className="cx-card cx-stack">
      <h2>{t('tab.pulse')}</h2>
      <TypePicker cx={cx} value={type} onChange={setType} />
      {!has ? <p className="cx-note">{t('e.pulse')}</p> : (
        <>
          <p className="cx-note">{t('avg')}</p>
          <svg viewBox="0 0 640 230" width="100%" style={{ direction: 'ltr', maxWidth: 640 }} role="group" aria-label={t('tab.pulse')}>
            {[min, (min + max) / 2, max].map((v) => (
              <g key={v}><line x1={40} x2={620} y1={y(v)} y2={y(v)} stroke="rgb(var(--border-default))" /><text x={28} y={y(v) + 4} textAnchor="end" fontSize={12} fill="rgb(var(--text-muted))">{num(v)}</text></g>
            ))}
            {points.map((p, i) => {
              const prev = points[i - 1];
              return (
                <g key={p.key}>
                  {p.mean !== null && prev?.mean != null && <line x1={x(i - 1)} y1={y(prev.mean)} x2={x(i)} y2={y(p.mean)} stroke="rgb(var(--cta-fill))" strokeWidth={2} />}
                  <text x={x(i)} y={218} textAnchor="middle" fontSize={12} fill="rgb(var(--text-muted))">{month(p.date)}</text>
                  {p.mean !== null && (
                    <circle cx={x(i)} cy={y(p.mean)} r={pick === i ? 8 : 6} fill="rgb(var(--cta-fill))" tabIndex={0} role="button" style={{ cursor: 'pointer' }}
                      aria-label={`${month(p.date)} ${num(p.mean, 1)}`} onClick={() => setPick(i)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setPick(i); } }} />
                  )}
                </g>
              );
            })}
          </svg>
          {sel.mean !== null && <p style={{ margin: 0 }} aria-live="polite"><b>{month(sel.date)}</b> · {t('avgOf', { v: num(sel.mean, 1), n: num(sel.n) })}{sel.topCause && ` · ${t('top', { c: t(`cause.${sel.topCause}`), n: num(sel.causeCount) })}`}</p>}
          <div><button type="button" className="cx-btn" aria-expanded={table} onClick={() => setTable((v) => !v)}>{t(table ? 'hide' : 'table')}</button></div>
          {table && (
            <table><thead><tr><th>{t('month')}</th><th>{t('avg')}</th><th>{t('answers')}</th></tr></thead>
              <tbody>{points.map((p) => <tr key={p.key}><td>{month(p.date)}</td><td>{p.mean === null ? '—' : num(p.mean, 1)}</td><td>{num(p.n)}</td></tr>)}</tbody></table>
          )}
          {data.invitations.length >= INVITATION_FETCH_LIMIT && <p className="cx-note">{t('capped')}</p>}
        </>
      )}
    </section>
  );
}

export function TechsView({ cx }: { cx: Cx }) {
  const { t, data, num } = cx;
  const [type, setType] = useState<SurveyType>('nps');
  const stats = techStats(data.invitations, type);
  const scale = type === 'nps' ? 10 : 5;
  return (
    <div className="cx-stack">
      <TypePicker cx={cx} value={type} onChange={setType} />
      {!stats.length && <Empty title={t('e.techs')} />}
      {stats.map((s) => (
        <section key={s.id} className="cx-card cx-stack">
          <div className="cx-hz"><h2 style={{ margin: 0 }}>{data.techNames[s.id] ?? '—'}</h2><span className="cx-note">{t('answers')}: {num(s.n)}</span></div>
          {s.n >= MIN_SAMPLE && s.ci !== null ? (
            <>
              <div className="cx-hz"><span className="cx-hero">{num(s.mean, 1)}</span><span className="cx-note">{t('range')}: {num(Math.max(0, s.mean - s.ci), 1)} – {num(Math.min(scale, s.mean + s.ci), 1)}</span></div>
              <div className="cx-bar" aria-hidden="true"><span style={{ width: `${(s.mean / scale) * 100}%` }} /></div>
            </>
          ) : <div><Chip kind="info">{t('few')}</Chip></div>}
        </section>
      ))}
    </div>
  );
}

export function ResponsesView({ cx }: { cx: Cx }) {
  const { t, data, num, date } = cx;
  const [top, setTop] = useState(0);
  const rows = data.invitations.filter((r) => r.status === 'responded');
  if (!rows.length) return <Empty title={t('e.data')} />;
  const [a, b] = visibleRange(top, 440, 44, rows.length);
  return (
    <div className="cx-stack">
      <p className="cx-note">{t('rows', { a: num(b - a), b: num(rows.length) })}</p>
      <div className="cx-vr" style={{ position: 'static' }}>
        <span className="cx-cap">{t('date')}</span><span className="cx-cap">{t('cust')}</span><span className="cx-cap">{t('score')}</span><span className="cx-cap">{t('tech')}</span><span className="cx-cap">{t('service')}</span>
      </div>
      <div className="cx-vl" onScroll={(e) => setTop(e.currentTarget.scrollTop)} tabIndex={0} role="region" aria-label={t('tab.data')}>
        <div style={{ position: 'relative', height: rows.length * 44 }}>
          {rows.slice(a, b).map((r, i) => (
            <div key={r.id} className="cx-vr" style={{ top: (a + i) * 44 }}>
              <span>{r.responded_at ? date(r.responded_at) : '—'}</span><span>{r.customer_name}</span><span>{num(r.score ?? 0)}</span>
              <span>{(r.technician_id && data.techNames[r.technician_id]) || '—'}</span><span>{r.service_type ?? '—'}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
