import { useCallback, useEffect, useState } from 'react';
import { History, Loader2, RotateCcw } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { useToast } from '@/contexts/ToastContext';
import { useFeatureFlags } from '@/hooks/useFeatureFlag';
import { useCallRoutingRuntimeT } from '@/i18n/callRoutingRuntimeNamespace';
import { fetchRoutingRecord, type RoutingRecord } from '@/lib/callRouting';
import {
  RoutingRollbackError,
  deriveRuntimeMode,
  fetchDecisionStats,
  fetchVersions,
  rollbackRouting,
  type DecisionStats,
  type VersionRow,
} from '@/lib/callRoutingRuntime';

interface Props {
  accountOwnerId: string | undefined;
  publishedVersion: number;
  /** Called with the freshly loaded record after a successful restore. */
  onRolledBack: (record: RoutingRecord) => void;
}

/** What the published flow actually does to live calls (off / shadow / live), its decision statistics and the version history with restore. */
export function RoutingRuntimeStatus({ accountOwnerId, publishedVersion, onRolledBack }: Props) {
  const { t, language } = useCallRoutingRuntimeT();
  const { toast } = useToast();
  const { ready, isEnabled } = useFeatureFlags();
  const mode = deriveRuntimeMode(isEnabled('call_routing_runtime'), isEnabled('call_routing_live'));
  const statusKey = mode === 'live' && isEnabled('call_routing_preai') ? 'livePreai' : mode;

  const [versions, setVersions] = useState<VersionRow[] | null>(null);
  const [versionsError, setVersionsError] = useState(false);
  const [stats, setStats] = useState<DecisionStats | null>(null);
  const [statsError, setStatsError] = useState(false);
  const [target, setTarget] = useState<number | null>(null);
  const [restoring, setRestoring] = useState(false);

  const loadVersions = useCallback(async () => {
    if (!accountOwnerId) return;
    setVersionsError(false);
    try {
      setVersions(await fetchVersions(accountOwnerId));
    } catch {
      setVersionsError(true);
    }
  }, [accountOwnerId]);

  // Reload history whenever the published version changes (publish or restore).
  useEffect(() => {
    void loadVersions();
  }, [loadVersions, publishedVersion]);

  useEffect(() => {
    if (!accountOwnerId || !ready || mode === 'off') {
      setStats(null);
      setStatsError(false);
      return;
    }
    let cancelled = false;
    setStatsError(false);
    fetchDecisionStats(accountOwnerId)
      .then((s) => { if (!cancelled) setStats(s); })
      .catch(() => { if (!cancelled) setStatsError(true); });
    return () => { cancelled = true; };
  }, [accountOwnerId, ready, mode]);

  if (!accountOwnerId) return null;

  const formatDate = (iso: string) => {
    try {
      return new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso));
    } catch {
      return iso;
    }
  };

  const restore = async () => {
    if (target === null) return;
    setRestoring(true);
    try {
      await rollbackRouting(target, publishedVersion);
      const record = await fetchRoutingRecord(accountOwnerId);
      if (record) onRolledBack(record);
      toast(t('rollback.done', { version: target }), 'success');
    } catch (err) {
      const kind = err instanceof RoutingRollbackError ? err.kind : 'unknown';
      toast(t(kind === 'conflict' ? 'rollback.conflict' : kind === 'invalid' ? 'rollback.invalid' : kind === 'forbidden' ? 'rollback.forbidden' : 'rollback.failed'), 'error');
      if (kind === 'conflict') void loadVersions();
    } finally {
      setRestoring(false);
      setTarget(null);
    }
  };

  return (
    <Card className="mb-4 p-4 hover:translate-y-0">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-bg-tertiary text-text-secondary">
          <History size={16} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold text-text-primary">{t('status.title')}</h2>
          <p className="mt-1 text-xs leading-relaxed text-text-secondary" aria-live="polite">
            {ready ? t(`status.${statusKey}`) : t('status.loading')}
          </p>
          {ready && mode !== 'off' && (
            <p className="mt-1 text-xs text-text-secondary" aria-live="polite">
              {statsError
                ? t('status.statsError')
                : stats === null
                  ? t('status.loading')
                  : stats.total === 0
                    ? t('status.statsEmpty')
                    : (
                      <>
                        {stats.agreePercent !== null && t('status.stats', { total: stats.total, percent: stats.agreePercent })}
                        {stats.errors > 0 && <span className="ms-1">{t('status.statsErrors', { count: stats.errors })}</span>}
                      </>
                    )}
            </p>
          )}
        </div>
      </div>

      <div className="mt-4 border-t border-border pt-3">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-text-secondary">{t('history.title')}</h3>
        {versionsError ? (
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-danger" role="alert">
            {t('history.error')}
            <Button type="button" variant="ghost" size="sm" onClick={() => void loadVersions()}>{t('history.retry')}</Button>
          </div>
        ) : versions === null ? (
          <p className="mt-2 flex items-center gap-2 text-xs text-text-secondary"><Loader2 size={12} className="animate-spin" aria-hidden="true" />{t('status.loading')}</p>
        ) : versions.length === 0 ? (
          <p className="mt-2 text-xs text-text-secondary">{t('history.empty')}</p>
        ) : (
          <ul className="mt-2 max-h-56 space-y-1 overflow-y-auto">
            {versions.map((v) => {
              const current = v.version === publishedVersion;
              return (
                <li key={v.version} className="flex flex-wrap items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-xs hover:bg-bg-tertiary/60">
                  <span className="min-w-0 text-text-primary">
                    <span className="font-semibold">{t('history.version', { version: v.version })}</span>
                    {current && <span className="ms-2 rounded-full bg-success-subtle px-2 py-0.5 text-[10px] font-semibold text-success">{t('history.current')}</span>}
                    <span className="ms-2 text-text-secondary">
                      {v.action === 'rollback' && v.rolledBackFrom !== null ? t('history.restoredFrom', { from: v.rolledBackFrom }) : t('history.published')} · {formatDate(v.createdAt)}
                    </span>
                  </span>
                  {!current && (
                    <Button type="button" variant="ghost" size="sm" onClick={() => setTarget(v.version)} disabled={restoring}>
                      <RotateCcw size={12} aria-hidden="true" /> {t('history.restore')}
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <ConfirmDialog
        open={target !== null}
        title={t('rollback.title', { version: target ?? 0 })}
        description={t('rollback.description', { version: target ?? 0 })}
        confirmLabel={restoring ? t('rollback.working') : t('rollback.confirm')}
        onConfirm={restore}
        onCancel={() => setTarget(null)}
      />
    </Card>
  );
}
