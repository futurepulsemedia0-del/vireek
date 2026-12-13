import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, RefreshCw, TriangleAlert } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { useToast } from '@/contexts/ToastContext';
import { useCallRoutingLiveT } from '@/i18n/callRoutingLiveNamespace';
import { fetchLiveMode, fetchRecentDecisions, updateLiveMode } from '@/lib/callRoutingLive';
import { LIVE_MODES, summarizeDecisions, type DecisionRow, type LiveMode } from '@/lib/callRoutingLiveSummary';

interface LiveRoutingPanelProps {
  accountOwnerId: string;
  userId: string;
  hasPublished: boolean;
  canEdit: boolean;
}

export function LiveRoutingPanel({ accountOwnerId, userId, hasPublished, canEdit }: LiveRoutingPanelProps) {
  const { t, language } = useCallRoutingLiveT();
  const { toast } = useToast();
  const [mode, setMode] = useState<LiveMode>('off');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [pending, setPending] = useState<LiveMode | null>(null);
  const [rows, setRows] = useState<DecisionRow[]>([]);
  const [rowsError, setRowsError] = useState(false);
  const [rowsLoading, setRowsLoading] = useState(false);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);

  const loadRows = useCallback(async () => {
    setRowsLoading(true);
    setRowsError(false);
    try {
      const data = await fetchRecentDecisions(accountOwnerId);
      if (alive.current) setRows(data);
    } catch {
      if (alive.current) setRowsError(true);
    } finally {
      if (alive.current) setRowsLoading(false);
    }
  }, [accountOwnerId]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchLiveMode(accountOwnerId)
      .then((m) => { if (!cancelled) setMode(m); })
      .catch(() => { if (!cancelled) setMode('off'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    void loadRows();
    return () => { cancelled = true; };
  }, [accountOwnerId, loadRows]);

  const apply = async (next: LiveMode) => {
    setSaving(true);
    try {
      const saved = await updateLiveMode(accountOwnerId, userId, next);
      setMode(saved);
      toast(t('saved', { mode: t(`modeNames.${saved}`) }), 'success');
    } catch {
      toast(t('saveFailed'), 'error');
    } finally {
      setSaving(false);
      setPending(null);
    }
  };

  const choose = (next: LiveMode) => {
    if (next === mode || saving || !canEdit) return;
    if (next === 'enforce') setPending(next);
    else void apply(next);
  };

  const summary = useMemo(() => summarizeDecisions(rows), [rows]);
  const dateFmt = useMemo(() => new Intl.DateTimeFormat(language, { dateStyle: 'short', timeStyle: 'short' }), [language]);
  const modeDisabled = (m: LiveMode) => !canEdit || saving || (m !== 'off' && !hasPublished);

  return (
    <Card className="space-y-4 p-5 hover:translate-y-0">
      <div>
        <h2 className="text-base font-semibold text-text-primary">{t('panel.title')}</h2>
        <p className="mt-1 text-sm text-text-secondary">{t('panel.intro')}</p>
      </div>

      {!hasPublished && <p className="text-sm text-warning" role="status">{t('panel.noPublished')}</p>}
      {!canEdit && <p className="text-sm text-text-secondary">{t('panel.readOnly')}</p>}

      <div role="radiogroup" aria-label={t('mode.label')} className="grid gap-2 sm:grid-cols-3">
        {LIVE_MODES.map((m) => {
          const selected = mode === m;
          return (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={loading || modeDisabled(m)}
              onClick={() => choose(m)}
              className={`rounded-lg border p-3 text-start transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-60 ${selected ? 'border-accent bg-bg-tertiary ring-2 ring-accent/30' : 'border-border bg-bg-secondary hover:bg-bg-tertiary'}`}
            >
              <span className="block text-sm font-medium text-text-primary">{t(`modes.${m}.label`)}</span>
              <span className="mt-1 block text-xs text-text-secondary">{t(`modes.${m}.help`)}</span>
            </button>
          );
        })}
      </div>
      {(loading || saving) && <Loader2 className="h-4 w-4 animate-spin text-text-secondary" aria-hidden="true" />}

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-text-primary">{t('recent.title')}</h3>
          <Button type="button" variant="ghost" size="sm" onClick={() => void loadRows()} disabled={rowsLoading} aria-label={t('recent.refresh')}>
            <RefreshCw className={`h-4 w-4 ${rowsLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
          </Button>
        </div>

        {rowsError && <p className="text-sm text-danger" role="alert">{t('recent.loadFailed')}</p>}
        {!rowsError && rows.length === 0 && !rowsLoading && <p className="text-sm text-text-secondary">{t('recent.empty')}</p>}

        {rows.length > 0 && (
          <>
            <p className="text-sm text-text-secondary" aria-live="polite">{t('recent.summary', { total: summary.total, differs: summary.differs })}</p>
            {summary.humanRequestedWithoutDial > 0 && (
              <p className="flex items-start gap-2 text-sm text-warning" role="status">
                <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                {t('recent.warnHuman', { count: summary.humanRequestedWithoutDial })}
              </p>
            )}
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-start text-text-secondary">
                    <th scope="col" className="py-1 pe-3 text-start font-medium">{t('columns.when')}</th>
                    <th scope="col" className="py-1 pe-3 text-start font-medium">{t('columns.language')}</th>
                    <th scope="col" className="py-1 pe-3 text-start font-medium">{t('columns.rule')}</th>
                    <th scope="col" className="py-1 pe-3 text-start font-medium">{t('columns.result')}</th>
                    <th scope="col" className="py-1 text-start font-medium">{t('columns.differs')}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} className="border-t border-border">
                      <td className="py-1.5 pe-3 whitespace-nowrap">{dateFmt.format(new Date(r.created_at))}</td>
                      <td className="py-1.5 pe-3">{r.language_key ? r.language_key.toUpperCase() : t('unknownLanguage')}</td>
                      <td className="py-1.5 pe-3">{r.matched_rule_kind ? t(`ruleKinds.${r.matched_rule_kind}`) : t('noRule')}</td>
                      <td className="py-1.5 pe-3">{t(`results.${r.applied_source}`)}</td>
                      <td className="py-1.5">{r.differs_from_legacy ? t('yes') : t('no')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      <ConfirmDialog
        open={pending === 'enforce'}
        title={t('confirm.title')}
        description={t('confirm.description')}
        confirmLabel={t('confirm.confirmLabel')}
        onConfirm={() => apply('enforce')}
        onCancel={() => setPending(null)}
      />
    </Card>
  );
}
