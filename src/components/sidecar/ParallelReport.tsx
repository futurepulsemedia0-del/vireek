/** Weekly parallel-run report: Vireek's view vs the other system, so the owner can trust the data. */
import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/EmptyState';
import { useToast } from '@/contexts/ToastContext';
import { useSidecarT } from '@/i18n/sidecarNamespace';
import { fetchReports, runParallelReport, type ParallelReportRow } from '@/lib/sidecarApi';
import { errText, fmtMoney, useOnline } from './shared';

export function ParallelReport({ sourceId }: { sourceId: string }) {
  const { t, language } = useSidecarT();
  const { toast } = useToast();
  const online = useOnline();
  const [rows, setRows] = useState<ParallelReportRow[] | null>(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError(false);
    try {
      setRows(await fetchReports(sourceId));
    } catch {
      setError(true);
    }
  }, [sourceId]);
  useEffect(() => {
    setRows(null);
    void load();
  }, [load]);

  const run = async () => {
    setBusy(true);
    try {
      await runParallelReport(sourceId);
      await load();
      toast(t('page.done'), 'success');
    } catch (e) {
      toast(errText(t, e), 'error');
    } finally {
      setBusy(false);
    }
  };

  if (error) return <EmptyState variant="load-failed" title={t('page.loadFailed')} action={{ label: t('page.retry'), onClick: () => void load() }} />;
  if (rows === null) return <p role="status" className="text-sm text-text-secondary">{t('page.loading')}</p>;
  const [latest, ...older] = rows;
  const date = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString(language, { timeZone: 'UTC' });
  return (
    <div className="space-y-6">
      <Card padding="md" interactive={false} className="space-y-3">
        <div>
          <h2 className="text-lg font-semibold text-text-primary">{t('report.title')}</h2>
          <p className="text-xs text-text-secondary">{t('report.hint')}</p>
        </div>
        <Button size="sm" variant="secondary" onClick={() => void run()} loading={busy} loadingLabel={t('report.running')} disabled={!online} disabledReason={t('page.offline')}>{t('report.run')}</Button>
        {!latest ? (
          <EmptyState compact title={t('report.empty')} description={t('report.emptyBody')} />
        ) : (
          <div className="space-y-3">
            <p role="status" className={`text-base font-semibold ${latest.verdict === 'investigate' ? 'text-danger' : 'text-text-primary'}`}>
              {t('report.week', { start: date(latest.week_start) })}: {t(`report.verdict.${latest.verdict}`)}
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <caption className="sr-only">{t('report.title')}</caption>
                <thead>
                  <tr className="border-b border-border text-text-secondary">
                    <th scope="col" className="py-1.5 text-start" />
                    <th scope="col" className="py-1.5 pe-3 text-start">{t('report.other')}</th>
                    <th scope="col" className="py-1.5 text-start">{t('report.vireek')}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-b border-border/60"><th scope="row" className="py-1.5 pe-3 text-start font-normal text-text-secondary">{t('report.count')}</th><td className="pe-3">{latest.report.external.count}</td><td>{latest.report.vireek.count}</td></tr>
                  <tr className="border-b border-border/60"><th scope="row" className="py-1.5 pe-3 text-start font-normal text-text-secondary">{t('report.total')}</th><td className="pe-3">{fmtMoney(latest.report.external.totalCents, language)}</td><td>{fmtMoney(latest.report.vireek.totalCents, language)}</td></tr>
                </tbody>
              </table>
            </div>
            <dl className="grid grid-cols-1 gap-x-8 text-sm sm:grid-cols-2">
              {([['matched', latest.report.matched], ['unmatchedOther', latest.report.unmatchedExternal], ['unmatchedVireek', latest.report.unmatchedVireek], ['mismatches', latest.report.amountMismatches], ['open', latest.report.openReviewItems]] as const).map(([k, v]) => (
                <div key={k} className="flex justify-between gap-3 border-b border-border/60 py-1.5"><dt className="text-text-secondary">{t(`report.${k}`)}</dt><dd className="font-medium text-text-primary">{v}</dd></div>
              ))}
              <div className="flex justify-between gap-3 border-b border-border/60 py-1.5"><dt className="text-text-secondary">{t('report.delta')}</dt><dd className="font-medium text-text-primary">{fmtMoney(latest.report.totalDeltaCents, language)}</dd></div>
            </dl>
          </div>
        )}
      </Card>
      {older.length > 0 && (
        <Card padding="md" interactive={false} className="space-y-2">
          <h3 className="text-base font-semibold text-text-primary">{t('report.history')}</h3>
          <ul className="space-y-1 text-sm">
            {older.map((r) => (
              <li key={r.id} className="flex justify-between gap-3 border-b border-border/60 py-1.5"><span className="text-text-secondary">{t('report.week', { start: date(r.week_start) })}</span><span className={r.verdict === 'investigate' ? 'text-danger' : 'text-text-primary'}>{t(`report.verdict.${r.verdict}`)}</span></li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
