/** Data room, integration and exit readiness read the SAME records as their full pages — nothing is duplicated. */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Pill, ProgressBar, panelCls } from '@/components/acquisitions/acquisitionUi';
import { useToast } from '@/contexts/ToastContext';
import { useMaT } from '@/i18n/maWorkspaceNamespace';
import { captureError } from '@/lib/sentry';
import { evaluate, buildActionPlan, linkState, type ModelInput } from '@/lib/exitReadiness';
import { fetchAccessLogs, fetchAddBacks, fetchDataQualityScore, fetchLinks, fetchMetrics, fetchSettings, revokeLink } from '@/lib/exitReadinessApi';
import { fetchMultipleRows } from '@/lib/exitReadyApi';
import { annualRevenueCents, resolveEffectiveMultiples } from '@/lib/exitLineage';
import { fetchWorkstreamTotals } from '@/lib/maWorkspaceApi';
import { Pending, date, heroCls, money, useLoad } from './shared';

const linkCls = 'focus-ring inline-flex min-h-11 items-center rounded-control text-sm font-semibold text-accent';

export function DataRoomTab({ ownerId }: { ownerId: string }) {
  const { t, language } = useMaT();
  const { toast } = useToast();
  const [revoking, setRevoking] = useState<string | null>(null);
  const { data, failed, reload } = useLoad(async () => {
    const [links, logs] = await Promise.all([fetchLinks(ownerId), fetchAccessLogs(ownerId)]);
    return { links, logs };
  }, ownerId);
  if (!data || failed) return <Pending failed={failed} onRetry={() => void reload()} />;

  const onRevoke = async () => {
    const id = revoking;
    setRevoking(null);
    if (!id) return;
    try {
      await revokeLink(id);
      await reload();
      toast(t('saved'), 'success');
    } catch (e) {
      captureError(e, { page: 'ma-workspace' });
      toast(t('saveError'), 'error');
    }
  };
  const label = (id: string | null) => data.links.find((l) => l.id === id)?.recipientLabel ?? data.links.find((l) => l.id === id)?.label ?? '—';

  return (
    <div className="space-y-4">
      <section className={panelCls}>
        <h2 className="font-semibold text-text-primary">{t('drTitle')}</h2>
        <p className="text-sm text-text-secondary">{t('drSub')}</p>
        <Link to="/dashboard/exit-readiness" className={linkCls}>{t('manage')}</Link>
        {data.links.length === 0 ? <p className="text-sm text-text-secondary">{t('noLinks')}</p> : (
          <div className="overflow-x-auto">
            <table className="w-full whitespace-nowrap text-sm">
              <thead><tr className="border-b border-border text-xs text-text-secondary">
                {['who', 'views', 'expires', 'state', 'revoke'].map((k) => <th key={k} scope="col" className="px-3 py-2 text-start font-medium">{t(k)}</th>)}
              </tr></thead>
              <tbody>
                {data.links.map((l) => {
                  const state = linkState(l);
                  return (
                    <tr key={l.id} className="border-b border-border text-text-primary">
                      <td className="px-3 py-2.5">{l.recipientLabel ?? l.label}</td>
                      <td className="px-3 py-2.5 tabular-nums">{l.viewCount}/{l.maxViews}</td>
                      <td className="px-3 py-2.5">{date(l.expiresAt, language)}</td>
                      <td className="px-3 py-2.5"><Pill tone={state === 'active' ? 'good' : 'neutral'}>{t(`linkState.${state}`)}</Pill></td>
                      <td className="px-3 py-2.5">{state === 'active' && <button type="button" className="focus-ring min-h-11 rounded-control px-2 text-xs font-medium text-danger" onClick={() => setRevoking(l.id)}>{t('revoke')}</button>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <section className={panelCls}>
        <h2 className="font-semibold text-text-primary">{t('log')}</h2>
        <ul className="mt-2 space-y-1 text-sm text-text-secondary">
          {data.logs.slice(0, 20).map((l) => <li key={l.id}>{label(l.linkId)} · {t(`outcome.${l.outcome}`)} · {date(l.accessedAt, language)}</li>)}
          {data.logs.length === 0 && <li>{t('noLog')}</li>}
        </ul>
      </section>
      <ConfirmDialog open={revoking !== null} title={t('revokeTitle')} description={t('revokeBody')} confirmLabel={t('revoke')} onConfirm={() => void onRevoke()} onCancel={() => setRevoking(null)} />
    </div>
  );
}

export function IntegrationTab({ ownerId }: { ownerId: string }) {
  const { t } = useMaT();
  const { data, failed, reload } = useLoad(() => fetchWorkstreamTotals(ownerId), ownerId);
  if (!data || failed) return <Pending failed={failed} onRetry={() => void reload()} />;
  const done = data.reduce((n, w) => n + w.done, 0);
  const total = data.reduce((n, w) => n + w.total, 0);
  return (
    <div className="space-y-4">
      <section className={panelCls}>
        <h2 className="font-semibold text-text-primary">{t('inTitle')}</h2>
        <p className="text-sm text-text-secondary">{t(total ? 'inSub' : 'noPlan')}</p>
        {total > 0 && <><p className={heroCls}>{Math.round((100 * done) / total)}%</p><p className="text-sm tabular-nums text-text-secondary">{t('tasks', { done, total })}</p></>}
        <Link to="/dashboard/acquisitions" className={linkCls}>{t('openPlans')}</Link>
      </section>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {data.map((w) => (
          <section key={w.kind} className={panelCls}>
            <h3 className="font-semibold text-text-primary">{t(`ws.${w.kind}`)}</h3>
            <p className="my-1 text-xs tabular-nums text-text-secondary">{t('tasks', { done: w.done, total: w.total })}</p>
            <ProgressBar pct={(w.done / w.total) * 100} label={t(`ws.${w.kind}`)} />
          </section>
        ))}
      </div>
    </div>
  );
}

export function ExitTab({ ownerId }: { ownerId: string }) {
  const { t, language } = useMaT();
  const { data, failed, reload } = useLoad(async () => {
    const [metrics, settings, addBacks, dataQuality, rows] = await Promise.all([
      fetchMetrics(), fetchSettings(ownerId), fetchAddBacks(ownerId), fetchDataQualityScore(),
      fetchMultipleRows(ownerId).catch(() => []),
    ]);
    const effective = resolveEffectiveMultiples(settings, rows, annualRevenueCents(metrics));
    const model: ModelInput = { metrics, settings: effective.settings, addBacks, dataQuality };
    return { result: evaluate(model), plan: buildActionPlan(model).slice(0, 6) };
  }, ownerId);
  if (!data || failed) return <Pending failed={failed} onRetry={() => void reload()} />;
  const { readiness, drivers } = data.result;
  return (
    <div className="space-y-4">
      <section className={panelCls}>
        <h2 className="flex items-center gap-2 font-semibold text-text-primary">{t('exTitle')} <Pill>{t('est')}</Pill></h2>
        <p className="text-sm text-text-secondary">{t('exSub')}</p>
        <p className={heroCls}>{readiness.score === null ? t('noData') : Math.round(readiness.score)}{readiness.score !== null && <span className="text-base text-text-secondary">/100</span>}</p>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="border-b border-border text-xs text-text-secondary">
              <th scope="col" className="px-3 py-2 text-start font-medium">{t('factor')}</th>
              <th scope="col" className="px-3 py-2 text-end font-medium">{t('weight')}</th>
              <th scope="col" className="px-3 py-2 text-end font-medium">{t('score')}</th>
            </tr></thead>
            <tbody>
              {drivers.map((d) => (
                <tr key={d.key} className="border-b border-border text-text-primary">
                  <td className="px-3 py-2" dir="auto">{d.label}</td>
                  <td className="px-3 py-2 text-end tabular-nums">{d.weight}</td>
                  <td className="px-3 py-2 text-end tabular-nums">{d.score === null ? t('noData') : Math.round(d.score)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-text-secondary">{t('formulaExit')}</p>
      </section>
      <section className={panelCls}>
        <h2 className="font-semibold text-text-primary">{t('actions')}</h2>
        <ol className="mt-2 list-decimal space-y-2 ps-5 text-sm text-text-primary">
          {data.plan.map((a) => (
            <li key={a.key}><span dir="auto">{a.title}</span> {a.impact && a.impact.pointCents > 0 && <Pill tone="good">{t('gain', { amount: money(a.impact.pointCents, language) })}</Pill>}</li>
          ))}
        </ol>
        {data.plan.length === 0 && <p className="text-sm text-text-secondary">{t('noActions')}</p>}
        <Link to="/dashboard/exit-readiness" className={linkCls}>{t('openExit')}</Link>
      </section>
    </div>
  );
}
