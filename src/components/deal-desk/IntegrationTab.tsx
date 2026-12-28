import { Link } from 'react-router-dom';
import { ProgressBar, panelCls } from '@/components/acquisitions/acquisitionUi';
import { fetchWorkstreamKinds } from '@/lib/dealDeskApi';
import { Loadable, Panel, heroCls, useLoad, type TabProps } from './ui';

export function IntegrationTab({ ownerId, t }: TabProps) {
  const load = useLoad(() => fetchWorkstreamKinds(ownerId), ownerId);
  return (
    <Loadable load={load} t={t}>
      {(all) => {
        // Skipped work is neither pending nor delivered.
        const rows = all.filter((w) => w.status !== 'skipped');
        const done = rows.filter((w) => w.status === 'done').length;
        const kinds = [...new Set(rows.map((w) => w.kind))];
        return (
          <>
            <Panel title={t('integration')} sub={t('inSub')}>
              {rows.length ? (
                <>
                  <p className={heroCls}>{Math.round((100 * done) / rows.length)}%</p>
                  <p className="text-sm text-text-secondary">{t('tasks', { done, total: rows.length })}</p>
                </>
              ) : <p className="text-sm text-text-secondary">{t('noPlans')}</p>}
              <Link to="/dashboard/acquisitions" className="focus-ring mt-2 inline-block rounded text-sm font-semibold text-accent">{t('managePlans')}</Link>
            </Panel>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {kinds.map((k) => {
                const list = rows.filter((w) => w.kind === k);
                const d = list.filter((w) => w.status === 'done').length;
                return (
                  <div key={k} className={panelCls}>
                    <h3 className="font-semibold text-text-primary">{t(`k_${k}`)}</h3>
                    <p className="mb-1 text-xs text-text-secondary">{t('tasks', { done: d, total: list.length })}</p>
                    <ProgressBar pct={(100 * d) / list.length} label={t(`k_${k}`)} />
                  </div>
                );
              })}
            </div>
          </>
        );
      }}
    </Loadable>
  );
}
