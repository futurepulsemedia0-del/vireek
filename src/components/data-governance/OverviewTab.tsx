import { useCallback, type ReactNode } from 'react';
import { GOVERNABLE_DATASETS, fetchDeletionRequests, fetchDrHealthSummary, fetchRetentionPolicies } from '@/lib/dataGovernance';
import { URGENT_DAYS, countRecords, daysUntil, isEnforced, isOpenRequest, toDraft } from '@/lib/dataGovernanceHub';
import { TRASH_RETENTION_DAYS, fetchTrashCounts } from '@/lib/trash';
import { fetchRegions, fetchResidency } from '@/lib/trustPack/api';
import { formatDateTime, formatNumber } from '@/lib/format';
import { useDataGovernanceT } from '@/i18n/dataGovernanceNamespace';
import { Btn, Card, Chip, Loadable, Table, useLoad } from './ui';

function Kpi({ label, value, note }: { label: string; value: string; note: ReactNode }) {
  return (
    <Card>
      <p className="text-xs font-medium text-text-secondary">{label}</p>
      <p className="my-1 font-display text-4xl tabular-nums text-text-primary">{value}</p>
      <div className="text-xs text-text-secondary">{note}</div>
    </Card>
  );
}

export function OverviewTab({ ownerId, onReview }: { ownerId: string; onReview: () => void }) {
  const t = useDataGovernanceT();
  const load = useCallback(async () => {
    const [trash, policies, requests, health, residency, regions, counts] = await Promise.all([
      fetchTrashCounts(),
      fetchRetentionPolicies(),
      fetchDeletionRequests(),
      fetchDrHealthSummary(),
      fetchResidency(ownerId),
      fetchRegions(),
      Promise.all(GOVERNABLE_DATASETS.map((d) => countRecords(d.id, ownerId).catch(() => null))),
    ]);
    return { trash, policies, requests, health, residency, regions, counts };
  }, [ownerId]);
  const state = useLoad(load);

  return (
    <Loadable state={state}>
      {({ trash, policies, requests, health, residency, regions, counts }) => {
        const byId = new Map(policies.map((p) => [p.dataset, p]));
        const enforced = GOVERNABLE_DATASETS.filter((d) => isEnforced(toDraft(byId.get(d.id)))).length;
        const open = requests.filter(isOpenRequest);
        const urgent = open.filter((r) => r.status === 'grace_period' && daysUntil(r.scheduled_for) <= URGENT_DAYS).length;
        const region = regions.find((r) => r.code === residency?.region);
        const runs = [
          { label: t('overview.backup'), run: health.lastBackup },
          { label: t('overview.drill'), run: health.lastDrill },
        ];
        return (
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <Kpi label={t('overview.trash')} value={formatNumber(Object.values(trash).reduce((a, b) => a + b, 0))} note={t('overview.trashNote', { n: TRASH_RETENTION_DAYS })} />
              <Kpi label={t('overview.retention')} value={`${formatNumber(enforced)}/${formatNumber(GOVERNABLE_DATASETS.length)}`} note={t('overview.retentionNote')} />
              <Kpi label={t('overview.requests')} value={formatNumber(open.length)} note={urgent ? <Chip tone="warn">{t('overview.urgent', { n: urgent })}</Chip> : t('overview.none')} />
              <Kpi label={t('overview.region')} value={region?.code.toUpperCase() ?? '—'} note={region?.label ?? t('overview.noRegion')} />
            </div>
            <Card title={t('overview.what')} action={<Btn variant="primary" onClick={onReview}>{t('overview.review')}</Btn>}>
              <Table caption={t('overview.what')} head={[t('common.dataset'), t('common.keepFor'), t('common.records'), t('common.status')]}>
                {GOVERNABLE_DATASETS.map((d, i) => {
                  const draft = toDraft(byId.get(d.id));
                  const count = counts[i];
                  return (
                    <tr key={d.id}>
                      <td>{t(`datasets.${d.id}`)}</td>
                      <td>{draft.days ? t('common.days', { n: draft.days }) : t('common.indefinite')}</td>
                      <td className="tabular-nums">{count === null ? '—' : formatNumber(count)}</td>
                      <td>
                        {draft.hold ? <Chip tone="warn">{t('common.hold')}</Chip> : <Chip tone={isEnforced(draft) ? 'ok' : 'neutral'}>{t(isEnforced(draft) ? 'common.auto' : 'common.manual')}</Chip>}
                      </td>
                    </tr>
                  );
                })}
              </Table>
            </Card>
            <div className="grid gap-4 sm:grid-cols-2">
              {runs.map(({ label, run }) => (
                <Card key={label} title={label}>
                  {run ? (
                    <p className="flex flex-wrap items-center gap-2 text-sm text-text-secondary">
                      <Chip tone={run.status === 'failed' ? 'danger' : run.status === 'running' ? 'neutral' : 'ok'}>{t(`run.${run.status}`)}</Chip>
                      {formatDateTime(run.started_at)}
                      {'rto_seconds' in run && run.rto_seconds != null && <span>· {t('overview.rto', { n: Math.round(run.rto_seconds) })}</span>}
                    </p>
                  ) : (
                    <p className="text-sm text-text-secondary">{t('overview.never')}</p>
                  )}
                </Card>
              ))}
            </div>
          </div>
        );
      }}
    </Loadable>
  );
}
