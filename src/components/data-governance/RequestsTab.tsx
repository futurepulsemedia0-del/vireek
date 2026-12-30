import { useState } from 'react';
import { GOVERNABLE_DATASETS, cancelDeletionRequest, createDeletionRequest, fetchDeletionRequests, type DeletionRequest } from '@/lib/dataGovernance';
import { URGENT_DAYS, daysUntil, sortRequests } from '@/lib/dataGovernanceHub';
import { formatDate } from '@/lib/format';
import { useToast } from '@/contexts/ToastContext';
import { useDataGovernanceT } from '@/i18n/dataGovernanceNamespace';
import { Card, Chip, ConfirmBtn, Loadable, Table, inputClass, useLoad } from './ui';

export function RequestsTab({ ownerId }: { ownerId: string }) {
  const t = useDataGovernanceT();
  const { toast } = useToast();
  const state = useLoad(fetchDeletionRequests);
  const [scope, setScope] = useState<string>(GOVERNABLE_DATASETS[0].id);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
    } catch {
      toast(t('requests.failed'), 'error');
    } finally {
      setBusy(false);
      void state.reload();
    }
  };

  const create = () =>
    run(async () => {
      const full = scope === 'full_account';
      const req = await createDeletionRequest({ userId: ownerId, requestType: full ? 'full_account' : 'dataset', targetDataset: full ? undefined : scope, reason: reason.trim() || undefined });
      const blocked = req.status === 'blocked_legal_hold';
      toast(t(blocked ? 'requests.blocked' : 'requests.created'), blocked ? 'error' : 'success');
      setReason('');
    });

  const cancel = (id: string) =>
    run(async () => {
      await cancelDeletionRequest(id);
      toast(t('requests.cancelled'), 'success');
    });

  const scopeLabel = (r: DeletionRequest) => {
    if (r.request_type === 'full_account') return t('requests.account');
    if (r.request_type === 'customer_record') return t('requests.customer');
    return t(`datasets.${r.target_dataset}`, { defaultValue: r.target_dataset ?? '—' });
  };

  return (
    <div className="space-y-4">
      <Card>
        <p className="mb-3 text-sm text-text-secondary">{t('requests.intro')}</p>
        <div className="grid gap-2 sm:grid-cols-4">
          <select aria-label={t('requests.scope')} value={scope} onChange={(e) => setScope(e.target.value)} className={inputClass}>
            {GOVERNABLE_DATASETS.map((d) => <option key={d.id} value={d.id}>{t(`datasets.${d.id}`)}</option>)}
            <option value="full_account">{t('requests.account')}</option>
          </select>
          <input aria-label={t('requests.reason')} placeholder={t('requests.reason')} value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} className={`${inputClass} sm:col-span-2`} />
          <ConfirmBtn key={scope} disabled={busy} label={t('requests.create')} confirmLabel={t('requests.createConfirm')} onConfirm={() => void create()} />
        </div>
      </Card>
      <Loadable state={state}>
        {(list) =>
          list.length === 0 ? (
            <Card><p className="text-sm text-text-secondary">{t('requests.empty')}</p></Card>
          ) : (
            <Card>
              <Table caption={t('tabs.requests')} head={[t('requests.scope'), t('requests.due'), t('common.status'), ' ']}>
                {sortRequests(list).map((r) => (
                  <tr key={r.id}>
                    <td>{scopeLabel(r)}{r.reason && <p className="text-xs text-text-secondary"><bdi>{r.reason}</bdi></p>}</td>
                    <td>
                      {formatDate(r.scheduled_for)}{' '}
                      {r.status === 'grace_period' && daysUntil(r.scheduled_for) <= URGENT_DAYS && <Chip tone="warn">{t('requests.soon')}</Chip>}
                    </td>
                    <td>
                      <Chip tone={r.status === 'completed' ? 'ok' : r.status === 'blocked_legal_hold' ? 'danger' : r.status === 'cancelled' ? 'neutral' : 'warn'}>{t(`status.${r.status}`)}</Chip>
                    </td>
                    <td>{r.status === 'grace_period' && <ConfirmBtn disabled={busy} variant="secondary" label={t('requests.cancel')} confirmLabel={t('requests.cancelConfirm')} onConfirm={() => void cancel(r.id)} />}</td>
                  </tr>
                ))}
              </Table>
            </Card>
          )
        }
      </Loadable>
    </div>
  );
}
