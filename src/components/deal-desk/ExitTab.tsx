import { Link } from 'react-router-dom';
import { Pill } from '@/components/acquisitions/acquisitionUi';
import { buildActionPlan, evaluate, type ModelInput } from '@/lib/exitReadiness';
import { fetchAddBacks, fetchDataQualityScore, fetchMetrics, fetchSettings } from '@/lib/exitReadinessApi';
import { Loadable, Panel, heroCls, money, tdCls, thCls, useLoad, type TabProps } from './ui';

export function ExitTab({ ownerId, t, lang }: TabProps) {
  const load = useLoad(async (): Promise<ModelInput> => {
    const [metrics, settings, addBacks, dataQuality] = await Promise.all([fetchMetrics(), fetchSettings(ownerId), fetchAddBacks(ownerId), fetchDataQualityScore()]);
    return { metrics, settings, addBacks, dataQuality };
  }, ownerId);
  return (
    <Loadable load={load} t={t}>
      {(input) => {
        const { drivers, readiness } = evaluate(input);
        const actions = buildActionPlan(input).slice(0, 6);
        return (
          <>
            <Panel title={t('exit')} sub={t('exSub')}>
              <p className={heroCls}>{readiness.score === null ? '—' : Math.round(readiness.score).toLocaleString(lang)}<span className="text-sm text-text-secondary">/100</span></p>
              <p className="mb-3 text-xs text-text-secondary">{t('coverage', { pct: Math.round(readiness.coverage * 100) })}</p>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[28rem] border-collapse text-sm">
                  <thead><tr>{[t('factor'), t('weight'), t('score')].map((h) => <th key={h} scope="col" className={thCls}>{h}</th>)}</tr></thead>
                  <tbody>
                    {drivers.map((d) => (
                      <tr key={d.key}>
                        <td className={tdCls}><span dir="ltr">{d.label}</span></td>
                        <td className={`${tdCls} tabular-nums`}>{d.weight}</td>
                        <td className={`${tdCls} tabular-nums`}>{d.score === null ? t('noData') : Math.round(d.score)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Link to="/dashboard/exit-readiness" className="focus-ring mt-3 inline-block rounded text-sm font-semibold text-accent">{t('exitFull')}</Link>
            </Panel>
            <Panel title={t('actions')}>
              {actions.length === 0 ? <p className="text-sm text-text-secondary">{t('noActions')}</p> : (
                <ol className="mt-2 list-inside list-decimal space-y-2 text-sm text-text-primary">
                  {actions.map((a) => <li key={a.key}><span dir="ltr">{a.title}</span> {a.impact && a.impact.pointCents > 0 && <Pill tone="good">+{money(a.impact.pointCents, lang)}</Pill>}</li>)}
                </ol>
              )}
            </Panel>
          </>
        );
      }}
    </Loadable>
  );
}
