import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CircleCheck, CirclePause, TriangleAlert } from 'lucide-react';
import type { Workflow } from '../types';
import { btn, card, Tag, useFormat } from '../ui';

interface Props {
  items: Workflow[]; canEdit: boolean;
  onSimulate: (id: string) => Promise<{ runsYesterday: number }>;
}
const ICON = { healthy: CircleCheck, broken: TriangleAlert, paused: CirclePause } as const;
export function WorkflowHealth({ items, canEdit, onSimulate }: Props) {
  const { t } = useTranslation('aigov'); const f = useFormat();
  const [sim, setSim] = useState<Record<string, number | 'busy' | 'error'>>({});
  const simulate = async (id: string) => {
    setSim((s) => ({ ...s, [id]: 'busy' }));
    try { const r = await onSimulate(id); setSim((s) => ({ ...s, [id]: r.runsYesterday })); }
    catch { setSim((s) => ({ ...s, [id]: 'error' })); }
  };
  if (items.length === 0) return <div className={card}>{t('workflows.empty')}</div>;
  return (
    <section aria-labelledby="wf-h" className="space-y-3">
      <h2 id="wf-h" className="text-base font-semibold">{t('workflows.title')}</h2>
      <ul className="space-y-2">
        {items.map((w) => {
          const Icon = ICON[w.status]; const r = sim[w.id];
          return (
            <li key={w.id} className={card}>
              <div className="flex flex-wrap items-center gap-2">
                <Icon size={16} strokeWidth={1.5} aria-hidden="true" />
                <strong className="flex-1">{w.name}</strong>
                <Tag tone={w.status === 'healthy' ? 'ok' : w.status === 'broken' ? 'no' : 'neutral'}>{t(`workflows.${w.status}`)}</Tag>
              </div>
              <p className="mt-1 text-sm text-[rgb(var(--text-secondary))]">
                {t('workflows.runs', { count: w.runs24h })} · {w.successPct === null ? t('workflows.noRuns') : t('workflows.success', { pct: f.num(w.successPct) })} · {t('workflows.trigger', { name: w.trigger })}
              </p>
              {w.lastError && <p className="mt-1 text-sm text-[rgb(var(--danger-text))]">{t('workflows.lastError')}: {w.lastError}</p>}
              {canEdit && (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <button type="button" className={btn} disabled={r === 'busy'} onClick={() => simulate(w.id)}>{t('workflows.simulate')}</button>
                  <span role="status" className="text-sm text-[rgb(var(--text-secondary))]">
                    {typeof r === 'number' ? t('workflows.simResult', { count: r }) : r === 'error' ? t('workflows.simError') : ''}
                  </span>
                </div>)}
            </li>);
        })}
      </ul>
    </section>
  );
}
