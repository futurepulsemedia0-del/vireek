import { useState } from 'react';
import { Link } from 'react-router-dom';
import { heatmap } from '@/lib/customerExperience';
import { ROOT_CAUSE_LABELS, computeRootCausePatterns, savePreventionWorkflow, type RootCauseCategory } from '@/lib/callbackRootCause';
import { Empty, type Cx } from './shared';

const STEPS = ['bg-tertiary', 'viz-seq-1', 'viz-seq-2', 'viz-seq-3', 'viz-seq-4'];

export function RootView({ cx, notify }: { cx: Cx; notify: (ok: boolean) => void }) {
  const { t, data, num } = cx;
  const [cell, setCell] = useState<{ tech: string; cat: RootCauseCategory } | null>(null);
  const [done, setDone] = useState<Set<string>>(new Set());
  const map = heatmap(data.callbacks);
  const link = <Link className="cx-btn" to="/dashboard/callback-root-cause">{t('openRoot')}</Link>;
  if (!map.techs.length) return <Empty title={t('e.root')} body={t('e.rootB')} action={link} />;

  const list = cell ? map.at(cell.tech, cell.cat) : [];
  const fix = async (key: string) => {
    const pattern = computeRootCausePatterns(data.callbacks).find((p) => p.patternKey === key);
    if (!pattern) return;
    try {
      await savePreventionWorkflow(pattern, cx.ownerId);
      setDone((s) => new Set(s).add(key));
      notify(true);
    } catch {
      notify(false);
    }
  };

  return (
    <div className="cx-grid cx-split">
      <section className="cx-card cx-scroll">
        <table>
          <thead><tr><th>{t('tech')}</th>{map.categories.map((c) => <th key={c}>{ROOT_CAUSE_LABELS[c]}</th>)}</tr></thead>
          <tbody>
            {map.techs.map(([id, name]) => (
              <tr key={id}>
                <th scope="row">{name}</th>
                {map.categories.map((cat) => {
                  const n = map.at(id, cat).length;
                  const step = n ? Math.ceil((n / map.max) * 4) : 0;
                  return (
                    <td key={cat}>
                      {/* The count sits on its own surface so it stays readable on every step in both themes. */}
                      <button type="button" className="cx-cell" aria-label={`${name}, ${ROOT_CAUSE_LABELS[cat]}: ${n}`} aria-pressed={cell?.tech === id && cell.cat === cat}
                        onClick={() => setCell({ tech: id, cat })} style={{ background: `rgb(var(--${STEPS[step]}))`, padding: 6 }}>
                        <span style={{ background: 'rgb(var(--bg-secondary))', color: 'rgb(var(--text-primary))', borderRadius: 4, padding: '2px 8px' }}>{num(n)}</span>
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section className="cx-card cx-stack">
        <h2>{t('cases')}</h2>
        {!cell && <p className="cx-note">{t('pick')}</p>}
        {list.map((c) => (
          <div key={c.callback_job_id} className="cx-box">
            <b>{c.customer_name}</b>
            <div className="cx-note">{c.service_type ?? '—'}</div>
            {c.analysis?.ai_summary && <p className="cx-note" dir="auto">{c.analysis.ai_summary}</p>}
          </div>
        ))}
        {computeRootCausePatterns(data.callbacks).slice(0, 4).map((p) => (
          <div key={p.patternKey} className="cx-box cx-stack">
            <b dir="auto">{p.title}</b>
            <p className="cx-note" dir="auto">{p.recommendedAction}</p>
            <div><button type="button" className="cx-btn" disabled={done.has(p.patternKey)} onClick={() => fix(p.patternKey)}>{t(done.has(p.patternKey) ? 'fixed' : 'fix')}</button></div>
          </div>
        ))}
        {map.repeatUnits.map(([unit, n]) => <p key={unit} className="cx-note">{t('repeat', { n: num(n) })}</p>)}
        <p className="cx-note">{t('excluded', { n: num(map.excluded) })}</p>
        <p className="cx-note">{t('unanalysed', { n: num(map.unanalysed) })}</p>
        <div>{link}</div>
      </section>
    </div>
  );
}
