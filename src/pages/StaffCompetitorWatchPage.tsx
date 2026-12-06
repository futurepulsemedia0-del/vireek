/**
 * Staff view — /staff/competitor-watch (wrapped in <StaffRoute>). Vireek staff only.
 * Lists the public competitor pages we watch, shows what changed, and runs checks through the
 * competitor-watch-run edge function. Data: competitor_watch + competitor_watch_snapshots (RLS: is_vireek_staff).
 * Method and limits: docs/sales/competitor-watch.md.
 */
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { AlertTriangle } from 'lucide-react';
import { useCompetitorWatchT } from '@/i18n/competitorWatchNamespace';
import { useToast } from '@/contexts/ToastContext';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
import { Select } from '@/components/ui/Select';
import { Switch } from '@/components/ui/Switch';
import { EmptyState } from '@/components/EmptyState';
import { SkeletonPage } from '@/components/Skeleton';
import {
  CompetitorWatchApiError, createSource, deleteSource, fetchSnapshots, fetchSources, runCheck, setSourceEnabled,
} from '@/lib/competitorWatchApi';
import {
  LIMITS, SOURCE_KINDS, STALE_AFTER_DAYS, emptyDraft, hostOf, isStale, sortSources, statusTone, summarizeRun, validateDraft,
  type CompetitorWatchRow, type DraftErrors, type SnapshotRow, type StatusTone, type WatchDraft,
} from '@/lib/competitorWatch';

type Load = 'loading' | 'ready' | 'error' | 'forbidden';
type History = { state: 'loading' } | { state: 'error' } | { state: 'ready'; rows: SnapshotRow[] };

const TONE_CLASS: Record<StatusTone, string> = {
  neutral: 'text-text-secondary',
  info: 'text-info',
  success: 'text-success',
  warning: 'text-warning',
  danger: 'text-danger',
};

export function StaffCompetitorWatchPage() {
  const { t, language } = useCompetitorWatchT();
  const { toast } = useToast();
  const [load, setLoad] = useState<Load>('loading');
  const [rows, setRows] = useState<CompetitorWatchRow[]>([]);
  const [draft, setDraft] = useState<WatchDraft>(() => emptyDraft());
  const [errors, setErrors] = useState<DraftErrors>({});
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [checkingAll, setCheckingAll] = useState(false);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [history, setHistory] = useState<Record<string, History | undefined>>({});

  const when = useMemo(() => new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' }), [language]);
  const fmt = (iso: string) => when.format(new Date(iso));

  const refresh = useCallback(async () => {
    try {
      setRows(sortSources(await fetchSources()));
      setLoad('ready');
    } catch (e) {
      setLoad(e instanceof CompetitorWatchApiError && e.code === 'forbidden' ? 'forbidden' : 'error');
    }
  }, []);

  useEffect(() => {
    setLoad('loading');
    void refresh();
  }, [refresh]);

  const set = <K extends keyof WatchDraft>(key: K, value: WatchDraft[K]) => setDraft((d) => ({ ...d, [key]: value }));
  const err = (k: keyof WatchDraft) => (errors[k] ? t(`errors.${errors[k]}`) : undefined);

  const onAdd = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const result = validateDraft(draft);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      await createSource(result.payload);
      toast(t('form.added'), 'success');
      setDraft(emptyDraft());
      await refresh();
    } catch (ex) {
      const code = ex instanceof CompetitorWatchApiError ? ex.code : 'unknown';
      const key = code === 'forbidden' ? 'addForbidden' : code === 'duplicate' ? 'addDuplicate' : code === 'limit' ? 'addLimit' : code === 'invalid' ? 'addInvalid' : 'addFailed';
      toast(t(`form.${key}`, { count: LIMITS.maxSources }), 'error');
    } finally {
      setSaving(false);
    }
  };

  const onCheckOne = async (row: CompetitorWatchRow) => {
    if (busyId || checkingAll) return;
    setBusyId(row.id);
    try {
      const [res] = await runCheck(row.id);
      if (res) toast(t('check.doneOne', { competitor: row.competitor, status: t(`status.${res.status}`) }), res.status === 'failed' || res.status === 'blocked_robots' ? 'error' : 'success');
      setHistory((h) => ({ ...h, [row.id]: undefined })); // reload on next open
      await refresh();
    } catch (ex) {
      toast(t(ex instanceof CompetitorWatchApiError && ex.code === 'forbidden' ? 'check.forbidden' : 'check.failed'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const onCheckAll = async () => {
    if (busyId || checkingAll) return;
    setCheckingAll(true);
    try {
      const s = summarizeRun(await runCheck());
      toast(t('check.doneAll', s), s.problems > 0 ? 'error' : 'success');
      setHistory({});
      await refresh();
    } catch (ex) {
      toast(t(ex instanceof CompetitorWatchApiError && ex.code === 'forbidden' ? 'check.forbidden' : 'check.failed'), 'error');
    } finally {
      setCheckingAll(false);
    }
  };

  const onToggle = async (row: CompetitorWatchRow, enabled: boolean) => {
    setRows((rs) => rs.map((r) => (r.id === row.id ? { ...r, enabled } : r)));
    try {
      await setSourceEnabled(row.id, enabled);
    } catch {
      setRows((rs) => rs.map((r) => (r.id === row.id ? { ...r, enabled: row.enabled } : r)));
      toast(t('form.addFailed'), 'error');
    }
  };

  const onDelete = async (id: string) => {
    try {
      await deleteSource(id);
      toast(t('list.deleted'), 'success');
      await refresh();
    } catch {
      toast(t('list.deleteFailed'), 'error');
    } finally {
      setConfirmId(null);
    }
  };

  const toggleHistory = async (id: string) => {
    if (history[id]) {
      setHistory((h) => ({ ...h, [id]: undefined }));
      return;
    }
    setHistory((h) => ({ ...h, [id]: { state: 'loading' } }));
    try {
      const snaps = await fetchSnapshots(id, 10);
      setHistory((h) => ({ ...h, [id]: { state: 'ready', rows: snaps } }));
    } catch {
      setHistory((h) => ({ ...h, [id]: { state: 'error' } }));
    }
  };

  if (load === 'loading') return <main className="mx-auto max-w-6xl p-4 sm:p-6" aria-busy="true"><SkeletonPage /></main>;

  if (load === 'forbidden' || load === 'error') {
    const forbidden = load === 'forbidden';
    return (
      <main className="mx-auto max-w-6xl p-4 sm:p-6">
        <EmptyState
          icon={AlertTriangle}
          variant={forbidden ? 'no-permission' : 'load-failed'}
          title={t(forbidden ? 'page.forbiddenTitle' : 'page.loadFailedTitle')}
          description={t(forbidden ? 'page.forbiddenBody' : 'page.loadFailedBody')}
          action={forbidden ? undefined : { label: t('page.retry'), onClick: () => { setLoad('loading'); void refresh(); } }}
        />
      </main>
    );
  }

  const now = new Date();

  return (
    <main className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
      <PageHeader title={t('page.title')} context={t('page.subtitle')} />
      <p className="text-sm text-text-secondary">{t('page.rules')}</p>

      <section aria-labelledby="cw-form">
        <Card padding="md" interactive={false}>
          <h2 id="cw-form" className="mb-4 text-base font-semibold text-text-primary">{t('form.title')}</h2>
          <form onSubmit={(e) => void onAdd(e)} noValidate className="grid gap-4 md:grid-cols-2">
            <Input label={t('form.competitor')} helperText={t('form.competitorHelp')} value={draft.competitor} maxLength={LIMITS.competitor + 20}
              onChange={(e) => set('competitor', e.target.value)} error={err('competitor')} required />
            <Select label={t('form.kind')} value={draft.sourceKind} onChange={(e) => set('sourceKind', e.target.value as WatchDraft['sourceKind'])}>
              {SOURCE_KINDS.map((k) => <option key={k} value={k}>{t(`kinds.${k}`)}</option>)}
            </Select>
            <div className="md:col-span-2">
              <Input label={t('form.url')} helperText={t('form.urlHelp')} type="url" inputMode="url" dir="ltr" autoComplete="off" value={draft.sourceUrl}
                maxLength={LIMITS.url + 50} onChange={(e) => set('sourceUrl', e.target.value)} error={err('sourceUrl')} required />
            </div>
            <div className="md:col-span-2">
              <Button type="submit" loading={saving} loadingLabel={t('form.adding')}>{t('form.add')}</Button>
            </div>
          </form>
        </Card>
      </section>

      <section aria-labelledby="cw-list" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="cw-list" className="text-base font-semibold text-text-primary">{t('list.title')}</h2>
          {rows.length > 0 && (
            <Button variant="secondary" loading={checkingAll} loadingLabel={t('list.checking')} disabled={busyId !== null} onClick={() => void onCheckAll()}>
              {t('check.all')}
            </Button>
          )}
        </div>

        {rows.length === 0 ? (
          <EmptyState compact icon={AlertTriangle} title={t('list.empty')} />
        ) : (
          <ul className="space-y-3">
            {rows.map((r) => {
              const status = r.last_status ?? null;
              const h = history[r.id];
              const stale = isStale(r.last_checked_at, now);
              return (
                <li key={r.id}>
                  <Card padding="sm" interactive={false}>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <p className="font-medium text-text-primary">
                          {r.competitor} <span className="text-xs font-normal text-text-secondary">· {t(`kinds.${r.source_kind}`)}</span>
                        </p>
                        <a href={r.source_url} target="_blank" rel="noopener noreferrer" dir="ltr"
                          className="block break-all text-sm text-accent underline-offset-2 hover:underline">
                          {hostOf(r.source_url)}
                          <span className="sr-only"> — {t('list.open')} {t('list.opensNewTab')}</span>
                        </a>
                        <p className="text-xs text-text-secondary">
                          <span className={`font-medium ${TONE_CLASS[statusTone(status)]}`}>{status ? t(`status.${status}`) : t('status.never')}</span>
                          {' · '}
                          {r.last_checked_at ? t('list.lastChecked', { when: fmt(r.last_checked_at) }) : t('list.neverChecked')}
                          {r.last_changed_at ? ` · ${t('list.lastChanged', { when: fmt(r.last_changed_at) })}` : ''}
                          {!r.enabled ? ` · ${t('list.disabled')}` : ''}
                        </p>
                        {stale && <p role="status" className="text-xs text-warning">{t('list.stale', { days: STALE_AFTER_DAYS })}</p>}
                        {(status === 'failed' || status === 'blocked_robots') && r.last_error_code && (
                          <p className="text-xs text-danger">{t(`codes.${r.last_error_code}`, { defaultValue: t('codes.UNKNOWN') })}</p>
                        )}
                        {r.change_summary && <p className="whitespace-pre-wrap text-sm text-text-primary">{r.change_summary}</p>}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Switch label={t('list.enabled')} hint={t('list.enabledHint')} checked={r.enabled} onChange={(v) => void onToggle(r, v)} />
                        <Button size="xs" variant="secondary" loading={busyId === r.id} loadingLabel={t('list.checking')}
                          disabled={!r.enabled || checkingAll || (busyId !== null && busyId !== r.id)} onClick={() => void onCheckOne(r)}>
                          {t('list.checkNow')}
                        </Button>
                        <Button size="xs" variant="ghost" aria-expanded={!!h} aria-controls={`cw-history-${r.id}`} onClick={() => void toggleHistory(r.id)}>
                          {t(h ? 'list.hideHistory' : 'list.history')}
                        </Button>
                        {confirmId === r.id ? (
                          <>
                            <Button size="xs" variant="danger" onClick={() => void onDelete(r.id)}>{t('list.confirmDelete')}</Button>
                            <Button size="xs" variant="ghost" onClick={() => setConfirmId(null)}>{t('list.cancel')}</Button>
                          </>
                        ) : (
                          <Button size="xs" variant="ghost" onClick={() => setConfirmId(r.id)}>{t('list.delete')}</Button>
                        )}
                      </div>
                    </div>

                    {h && (
                      <div id={`cw-history-${r.id}`} className="mt-3 space-y-3 border-t border-border pt-3">
                        {h.state === 'loading' && <p role="status" className="text-sm text-text-secondary">{t('list.historyLoading')}</p>}
                        {h.state === 'error' && <p role="alert" className="text-sm text-danger">{t('list.historyFailed')}</p>}
                        {h.state === 'ready' && h.rows.length === 0 && <p className="text-sm text-text-secondary">{t('list.historyEmpty')}</p>}
                        {h.state === 'ready' && h.rows.length > 0 && (
                          <ol className="space-y-3">
                            {h.rows.map((s) => (
                              <li key={s.id} className="text-sm">
                                <p className="font-medium text-text-primary">{fmt(s.checked_at)}</p>
                                <p className="text-text-secondary">{s.summary}</p>
                                {s.diff && ((s.diff.added?.length ?? 0) > 0 || (s.diff.removed?.length ?? 0) > 0) && (
                                  <ul className="mt-1 space-y-1" dir="auto">
                                    {(s.diff.added ?? []).slice(0, 20).map((l, i) => (
                                      <li key={`a${i}`} className="text-success"><span className="font-medium">{t('list.added')}: </span>{l}</li>
                                    ))}
                                    {(s.diff.removed ?? []).slice(0, 20).map((l, i) => (
                                      <li key={`r${i}`} className="text-danger"><span className="font-medium">{t('list.removed')}: </span>{l}</li>
                                    ))}
                                    {s.diff.truncated && <li className="text-xs text-text-secondary">{t('list.truncated')}</li>}
                                  </ul>
                                )}
                              </li>
                            ))}
                          </ol>
                        )}
                      </div>
                    )}
                  </Card>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </main>
  );
}
