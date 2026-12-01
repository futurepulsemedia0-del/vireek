/** Anti-lock-in: full data export (async ZIP, signed 5-minute link) and the disconnect/purge flow. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { EmptyState } from '@/components/EmptyState';
import { useToast } from '@/contexts/ToastContext';
import { useSidecarT } from '@/i18n/sidecarNamespace';
import { disconnectSource, fetchExportJobs, getExportLink, startFullExport, type ExportJobRow, type ExternalSource } from '@/lib/sidecarApi';
import { SELECT_CLASS, errCode, errText, useOnline } from './shared';

const mb = (b: number | null) => (b === null ? '—' : `${(b / 1048576).toFixed(1)} MB`);

export function DataControls({ sources, onChanged }: { sources: ExternalSource[]; onChanged: () => Promise<void> }) {
  const { t, language } = useSidecarT();
  const { toast } = useToast();
  const online = useOnline();
  const [jobs, setJobs] = useState<ExportJobRow[] | null>(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);

  const load = useCallback(async () => {
    try {
      setJobs(await fetchExportJobs());
      setError(false);
    } catch {
      setError(true);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  // poll only while something is running
  useEffect(() => {
    window.clearInterval(timer.current);
    if (jobs?.some((j) => j.status === 'queued' || j.status === 'processing')) timer.current = window.setInterval(() => void load(), 5000);
    return () => window.clearInterval(timer.current);
  }, [jobs, load]);

  const startExport = async () => {
    setBusy('export');
    try {
      await startFullExport();
      toast(t('data.exportQueued'), 'success');
      await load();
    } catch (e) {
      const c = errCode(e);
      toast(c === 'export_in_progress' ? t('data.exportInProgress') : c === 'rate_limited' ? t('data.exportRateLimited') : errText(t, e), 'error');
    } finally {
      setBusy(null);
    }
  };
  const download = async (id: string) => {
    setBusy(`dl${id}`);
    try {
      const { url } = await getExportLink(id);
      window.location.assign(url);
    } catch (e) {
      toast(errText(t, e), 'error');
    } finally {
      setBusy(null);
    }
  };

  const [target, setTarget] = useState<string>('');
  const [purge, setPurge] = useState(false);
  const [revoke, setRevoke] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const live = sources.filter((s) => s.status !== 'disconnected');
  const chosen = live.find((s) => s.id === target) ?? null;
  const isQbo = chosen?.connection_mode === 'oauth_read';
  const consequences = [t('data.consequenceStop'), ...(purge ? [t('data.consequencePurge')] : []), ...(revoke && isQbo ? [t('data.consequenceRevoke')] : [])];

  const doDisconnect = async () => {
    if (!chosen) return;
    try {
      await disconnectSource({ source_id: chosen.id, purge, revoke_tokens: revoke && isQbo });
      toast(t('data.disconnected'), 'success');
      setConfirming(false);
      setTarget('');
      setPurge(false);
      setRevoke(false);
      await onChanged();
    } catch {
      setConfirming(false);
      toast(t('data.disconnectFailed'), 'error');
    }
  };

  return (
    <div className="space-y-6">
      <Card padding="md" interactive={false} className="space-y-3">
        <div>
          <h2 className="text-lg font-semibold text-text-primary">{t('data.exportTitle')}</h2>
          <p className="text-sm text-text-secondary">{t('data.exportBody')}</p>
        </div>
        <Button onClick={() => void startExport()} loading={busy === 'export'} loadingLabel={t('data.exportStarting')} disabled={!online} disabledReason={t('page.offline')}>{t('data.exportStart')}</Button>
        <h3 className="pt-2 text-sm font-semibold text-text-primary">{t('data.history')}</h3>
        {error && <p role="alert" className="text-sm text-danger">{t('page.loadFailed')} <Button variant="link" onClick={() => void load()}>{t('page.retry')}</Button></p>}
        {jobs === null && !error && <p role="status" className="text-sm text-text-secondary">{t('page.loading')}</p>}
        {jobs !== null && jobs.length === 0 && <EmptyState compact title={t('data.noExports')} />}
        {jobs !== null && jobs.length > 0 && (
          <ul className="space-y-2" aria-live="polite">
            {jobs.map((j) => (
              <li key={j.id} className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-border p-3 text-sm">
                <div>
                  <p className="font-medium text-text-primary">{new Date(j.created_at).toLocaleString(language)} · {t(`data.status.${j.status}`)}</p>
                  <p className="text-xs text-text-secondary">
                    {j.status === 'completed' && <>{t('data.sizeLabel')}: {mb(j.file_size_bytes)}{j.expires_at ? ` · ${t('data.expires', { date: new Date(j.expires_at).toLocaleDateString(language) })}` : ''}</>}
                    {j.status === 'failed' && <span className="text-danger">{j.error_message === 'archive_too_large' ? t('data.exportTooLarge') : t('data.exportFailed', { code: j.error_message ?? 'unknown' })}</span>}
                  </p>
                  {j.status === 'completed' && j.truncated && <p className="text-xs text-danger">{t('data.incomplete')}</p>}
                </div>
                {j.status === 'completed' && (
                  <div className="text-end">
                    <Button size="sm" variant="secondary" loading={busy === `dl${j.id}`} loadingLabel={t('data.downloading')} disabled={!online} disabledReason={t('page.offline')} onClick={() => void download(j.id)}>{t('data.download')}</Button>
                    <p className="mt-1 text-xs text-text-secondary">{t('data.linkNote')}</p>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>

      {live.length > 0 && (
        <Card padding="md" interactive={false} className="space-y-3">
          <div>
            <h2 className="text-lg font-semibold text-text-primary">{t('data.disconnectTitle')}</h2>
            <p className="text-sm text-text-secondary">{t('data.disconnectBody')}</p>
          </div>
          <div>
            <label htmlFor="dc-source" className="mb-1 block text-sm font-medium text-text-primary">{t('sources.title')}</label>
            <select id="dc-source" className={SELECT_CLASS} value={target} onChange={(e) => { setTarget(e.target.value); setRevoke(false); }}>
              <option value="">—</option>
              {live.map((s) => (
                <option key={s.id} value={s.id}>{s.label}</option>
              ))}
            </select>
          </div>
          <label className="flex items-start gap-2 text-sm text-text-primary">
            <input type="checkbox" className="mt-1" checked={purge} onChange={(e) => setPurge(e.target.checked)} disabled={!chosen} />
            {t('data.purge')}
          </label>
          {isQbo && (
            <label className="flex items-start gap-2 text-sm text-text-primary">
              <input type="checkbox" className="mt-1" checked={revoke} onChange={(e) => setRevoke(e.target.checked)} />
              <span>{t('data.revoke')}<span className="block text-xs text-text-secondary">{t('data.revokeHint')}</span></span>
            </label>
          )}
          <Button variant="danger" disabled={!chosen || !online} disabledReason={!online ? t('page.offline') : t('page.needSource')} onClick={() => setConfirming(true)}>{t('data.disconnect')}</Button>
        </Card>
      )}
      <ConfirmDialog
        open={confirming && chosen !== null}
        title={t('data.confirmTitle', { name: chosen?.label ?? '' })}
        description={t('data.confirmBody')}
        confirmPhrase={t('data.confirmPhrase')}
        confirmLabel={t('data.confirmLabel')}
        consequences={consequences}
        recoverable={false}
        onConfirm={doDisconnect}
        onCancel={() => setConfirming(false)}
      />
    </div>
  );
}
