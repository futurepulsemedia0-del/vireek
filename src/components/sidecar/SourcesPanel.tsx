/** Sources list + add form, QuickBooks read, per-source settings, and the advisory invoice checks. */
import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/EmptyState';
import { useToast } from '@/contexts/ToastContext';
import { useSidecarT } from '@/i18n/sidecarNamespace';
import { createSource, fetchAdvisories, qboPull, runAdvisories, updateSourceSettings, type AdvisoryRow, type ConnectionMode, type ExternalSource, type SourceSystem } from '@/lib/sidecarApi';
import { INPUT_CLASS, SELECT_CLASS, errText, fmtMoney, useOnline } from './shared';

interface Props {
  sources: ExternalSource[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onChanged: () => Promise<void>;
}

const SYSTEMS: SourceSystem[] = ['quickbooks', 'servicetitan', 'jobber', 'housecall_pro', 'other'];
const modeFor = (s: SourceSystem): ConnectionMode => (s === 'quickbooks' ? 'oauth_read' : 'csv');

export function SourcesPanel({ sources, selectedId, onSelect, onChanged }: Props) {
  const { t, language } = useSidecarT();
  const { toast } = useToast();
  const online = useOnline();
  const [system, setSystem] = useState<SourceSystem>('servicetitan');
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const selected = sources.find((s) => s.id === selectedId) ?? null;

  const create = async () => {
    setBusy('create');
    setFormError(null);
    try {
      const { id } = await createSource({ source_system: system, label: label.trim(), connection_mode: system === 'quickbooks' ? 'oauth_read' : 'csv' });
      toast(t('sources.created'), 'success');
      setLabel('');
      await onChanged();
      onSelect(id);
    } catch (e) {
      const code = (e as { code?: string }).code;
      setFormError(code === 'source_exists' ? t('sources.exists') : code === 'qbo_not_connected' ? t('sources.qboNotConnected') : code === 'invalid_input' ? t('sources.invalid') : errText(t, e));
    } finally {
      setBusy(null);
    }
  };

  const pull = async (s: ExternalSource) => {
    setBusy('pull');
    try {
      const r = await qboPull(s.id);
      toast(r.done ? t('sources.synced') : t('sources.partial'), r.done ? 'success' : 'info');
      await onChanged();
    } catch (e) {
      toast(errText(t, e), 'error');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-6">
      <Card padding="md" interactive={false} className="space-y-4">
        <h2 className="text-lg font-semibold text-text-primary">{t('sources.title')}</h2>
        {sources.length === 0 ? (
          <EmptyState compact title={t('sources.noneTitle')} description={t('sources.noneBody')} />
        ) : (
          <ul className="space-y-2" aria-label={t('sources.title')}>
            {sources.map((s) => (
              <li key={s.id} className={`flex flex-wrap items-center justify-between gap-3 rounded-control border p-3 ${s.id === selectedId ? 'border-text-primary' : 'border-border'}`}>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-text-primary">{s.label}</p>
                  <p className="text-xs text-text-secondary">
                    {t(`sources.systems.${s.source_system}`)} · {t(`sources.modes.${s.connection_mode}`)} · {t(`sources.status.${s.status}`)} · {t('sources.lastSync')}: {s.last_sync_at ? new Date(s.last_sync_at).toLocaleString(language) : t('sources.never')}
                  </p>
                  {s.last_error_code && <p role="alert" className="text-xs text-danger">{t(`wizard.errors.${s.last_error_code}`, { defaultValue: t('common.error', { code: s.last_error_code }) })}</p>}
                </div>
                <div className="flex gap-2">
                  {s.connection_mode === 'oauth_read' && s.status !== 'disconnected' && (
                    <Button size="sm" variant="secondary" loading={busy === 'pull'} loadingLabel={t('sources.syncing')} disabled={!online} disabledReason={t('page.offline')} onClick={() => void pull(s)}>{t('sources.syncNow')}</Button>
                  )}
                  <Button size="sm" variant={s.id === selectedId ? 'primary' : 'ghost'} selected={s.id === selectedId} onClick={() => onSelect(s.id)}>{s.id === selectedId ? t('sources.selected') : t('sources.select')}</Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card padding="md" interactive={false} className="space-y-3">
        <h3 className="text-base font-semibold text-text-primary">{t('sources.add')}</h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="src-system" className="mb-1 block text-sm font-medium text-text-primary">{t('sources.system')}</label>
            <select id="src-system" className={SELECT_CLASS} value={system} onChange={(e) => setSystem(e.target.value as SourceSystem)}>
              {SYSTEMS.map((s) => (
                <option key={s} value={s}>{t(`sources.systems.${s}`)}</option>
              ))}
            </select>
            <p className="mt-1 text-xs text-text-secondary">{t('sources.mode')}: {t(`sources.modes.${modeFor(system)}`)}</p>
          </div>
          <div>
            <label htmlFor="src-label" className="mb-1 block text-sm font-medium text-text-primary">{t('sources.label')}</label>
            <input id="src-label" className={INPUT_CLASS} value={label} maxLength={80} placeholder={t('sources.labelHint')} onChange={(e) => setLabel(e.target.value)} aria-describedby="src-err" />
          </div>
        </div>
        <p id="src-err" role="alert" className="text-sm text-danger">{formError}</p>
        <Button onClick={() => void create()} loading={busy === 'create'} loadingLabel={t('sources.creating')} disabled={!online || label.trim().length === 0} disabledReason={!online ? t('page.offline') : t('sources.invalid')}>{t('sources.create')}</Button>
      </Card>

      {selected && selected.status !== 'disconnected' && <SourceSettings source={selected} onChanged={onChanged} />}
      {selected && selected.status === 'active' && <AdvisoryList source={selected} />}
    </div>
  );
}

function SourceSettings({ source, onChanged }: { source: ExternalSource; onChanged: () => Promise<void> }) {
  const { t } = useSidecarT();
  const { toast } = useToast();
  const [autoApply, setAutoApply] = useState(source.config.auto_apply_payments !== false);
  const [requirePo, setRequirePo] = useState(source.config.advisory_policy?.requirePo === true);
  const [requireProof, setRequireProof] = useState(source.config.advisory_policy?.requireCompletionProof === true);
  const [retention, setRetention] = useState(source.retention_days === null ? '' : String(source.retention_days));
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setAutoApply(source.config.auto_apply_payments !== false);
    setRequirePo(source.config.advisory_policy?.requirePo === true);
    setRequireProof(source.config.advisory_policy?.requireCompletionProof === true);
    setRetention(source.retention_days === null ? '' : String(source.retention_days));
  }, [source]);
  const days = retention.trim() === '' ? null : Number(retention);
  const invalid = days !== null && (!Number.isInteger(days) || days < 1 || days > 3650);
  const save = async () => {
    setBusy(true);
    try {
      await updateSourceSettings({ source_id: source.id, auto_apply_payments: autoApply, require_po: requirePo, require_completion_proof: requireProof, retention_days: days });
      toast(t('sources.saved'), 'success');
      await onChanged();
    } catch (e) {
      toast(errText(t, e), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card padding="md" interactive={false} className="space-y-3">
      <h3 className="text-base font-semibold text-text-primary">{source.label}</h3>
      {([['sc-auto', autoApply, setAutoApply, 'sources.autoApply'], ['sc-po', requirePo, setRequirePo, 'sources.requirePo'], ['sc-proof', requireProof, setRequireProof, 'sources.requireProof']] as const).map(([id, v, set, key]) => (
        <label key={id} htmlFor={id} className="flex items-start gap-2 text-sm text-text-primary">
          <input id={id} type="checkbox" className="mt-1" checked={v} onChange={(e) => set(e.target.checked)} />
          {t(key)}
        </label>
      ))}
      <div>
        <label htmlFor="sc-ret" className="mb-1 block text-sm font-medium text-text-primary">{t('sources.retention')}</label>
        <input id="sc-ret" inputMode="numeric" className={INPUT_CLASS} value={retention} onChange={(e) => setRetention(e.target.value)} aria-invalid={invalid} aria-describedby="sc-ret-hint" />
        <p id="sc-ret-hint" className={`mt-1 text-xs ${invalid ? 'text-danger' : 'text-text-secondary'}`}>{t('sources.retentionHint')}</p>
      </div>
      <Button onClick={() => void save()} loading={busy} disabled={invalid} disabledReason={t('sources.retentionHint')}>{t('sources.saveSettings')}</Button>
    </Card>
  );
}

function AdvisoryList({ source }: { source: ExternalSource }) {
  const { t, language } = useSidecarT();
  const { toast } = useToast();
  const online = useOnline();
  const [rows, setRows] = useState<AdvisoryRow[] | null>(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    setError(false);
    try {
      setRows(await fetchAdvisories(source.id));
    } catch {
      setError(true);
    }
  }, [source.id]);
  useEffect(() => {
    setRows(null);
    void load();
  }, [load]);
  const run = async () => {
    setBusy(true);
    try {
      const r = await runAdvisories(source.id);
      toast(t('advisory.ran', { n: r.evaluated, likely: r.likelyRejected }), 'success');
      await load();
    } catch (e) {
      toast(errText(t, e), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card padding="md" interactive={false} className="space-y-3">
      <div>
        <h3 className="text-base font-semibold text-text-primary">{t('advisory.title')}</h3>
        <p className="text-xs text-text-secondary">{t('advisory.hint')}</p>
      </div>
      <Button size="sm" variant="secondary" onClick={() => void run()} loading={busy} loadingLabel={t('advisory.running')} disabled={!online} disabledReason={t('page.offline')}>{t('advisory.run')}</Button>
      {error && <p role="alert" className="text-sm text-danger">{t('page.loadFailed')} <Button variant="link" onClick={() => void load()}>{t('page.retry')}</Button></p>}
      {rows === null && !error && <p role="status" className="text-sm text-text-secondary">{t('page.loading')}</p>}
      {rows !== null && rows.length === 0 && <EmptyState compact title={t('advisory.empty')} />}
      {rows !== null && rows.length > 0 && (
        <ul className="space-y-2">
          {rows.map((r) => (
            <li key={r.external_invoice_id} className="rounded-control border border-border p-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium text-text-primary">{t('advisory.invoice')} {r.invoice?.invoice_number ?? '—'} · {r.invoice ? fmtMoney(r.invoice.total_cents, language) : ''}</span>
                <span className={r.likely_rejected ? 'font-medium text-danger' : 'text-text-secondary'}>{r.likely_rejected ? t('advisory.likely') : r.findings.length > 0 ? t('advisory.caution') : t('advisory.clean')} · {t(r.phase === 'before_send' ? 'advisory.before' : 'advisory.after')}</span>
              </div>
              <ul className="mt-1.5 grid grid-cols-1 gap-x-6 sm:grid-cols-2">
                {r.checklist.map((c) => (
                  <li key={c.code} className="flex justify-between gap-2 text-xs text-text-secondary">
                    <span>{t(`advisory.codes.${c.code}`, { defaultValue: c.code })}</span>
                    <span className={c.state === 'missing' ? 'text-danger' : ''}>{t(`advisory.state.${c.state}`)}</span>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
