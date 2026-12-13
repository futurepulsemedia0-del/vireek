import { useCallback, useEffect, useRef, useState } from 'react';
import { PhoneForwarded } from 'lucide-react';
import { useWarmTransferT } from '@/i18n/warmTransferNamespace';
import { fetchWarmTransferAttempts, WARM_TRANSFER_STATUS_COLORS, type WarmTransferAttempt } from '@/lib/warmTransferLog';

/**
 * Read-only log of recent call transfers to staff (table `warm_transfer_attempts`, scoped to the account by RLS).
 * Only the last four digits of the destination number are ever stored or shown.
 */
export function WarmTransferLog() {
  const { t, language } = useWarmTransferT();
  const [rows, setRows] = useState<WarmTransferAttempt[] | null>(null);
  const [failed, setFailed] = useState(false);
  const alive = useRef(true);

  const load = useCallback(async () => {
    setFailed(false);
    setRows(null);
    try {
      const data = await fetchWarmTransferAttempts();
      if (alive.current) setRows(data);
    } catch {
      if (alive.current) setFailed(true);
    }
  }, []);

  useEffect(() => {
    alive.current = true;
    void load();
    return () => { alive.current = false; };
  }, [load]);

  const label = (group: string, key: string) => t(`log.${group}.${key}`, { defaultValue: key });

  return (
    <section aria-labelledby="warm-transfer-log-title" className="mb-6 rounded-surface border border-border bg-bg-secondary p-4">
      <div className="flex items-center gap-2">
        <PhoneForwarded size={15} className="shrink-0 text-accent" aria-hidden="true" />
        <h2 id="warm-transfer-log-title" className="text-sm font-semibold text-text-primary">{t('log.title')}</h2>
      </div>
      <p className="mb-3 mt-1 text-xs text-text-secondary">{t('log.subtitle')}</p>

      {rows === null && !failed && <p role="status" className="text-sm text-text-secondary">{t('log.loading')}</p>}

      {failed && (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-text-secondary">
          <span>{t('log.error')}</span>
          <button type="button" onClick={() => void load()} className="focus-ring rounded-control border border-border px-3 py-1 text-xs font-medium text-text-primary">
            {t('log.retry')}
          </button>
        </div>
      )}

      {rows !== null && rows.length === 0 && <p className="text-sm text-text-secondary">{t('log.empty')}</p>}

      {rows !== null && rows.length > 0 && (
        <ul className="space-y-2">
          {rows.map((r) => (
            <li key={r.id} className="rounded-inset border border-border bg-bg-primary px-3 py-2 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-text-primary">{new Date(r.created_at).toLocaleString(language)}</span>
                <span className="flex flex-wrap items-center gap-2">
                  {r.shadow && (
                    <span title={t('log.shadowHint')} className="rounded-full bg-bg-tertiary px-2 py-0.5 text-xs font-medium text-text-secondary">
                      {t('log.shadowBadge')}
                    </span>
                  )}
                  <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${WARM_TRANSFER_STATUS_COLORS[r.status] ?? 'bg-bg-tertiary text-text-secondary'}`}>
                    {label('status', r.status)}
                  </span>
                </span>
              </div>
              <p className="mt-1 text-xs text-text-secondary">
                {label('source', r.source)} · {label('mode', r.transfer_mode)} · {label('initiatedBy', r.initiated_by)}
                {r.destination_last4 && (
                  <> · <bdi>{t('log.number', { last4: r.destination_last4 })}</bdi></>
                )}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
