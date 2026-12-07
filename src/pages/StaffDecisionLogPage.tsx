/**
 * Staff view: /staff/decision-log (wrapped in <StaffRoute>). Vireek staff only.
 * Append-only decision log. Data: decision_log_current (latest version) + decision_log_entries (history), RLS: is_vireek_staff.
 * "Edit" always saves a NEW version; nothing is updated or deleted. Process: docs/governance/decision-log.md.
 */
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { AlertTriangle } from 'lucide-react';
import { useDecisionLogT } from '@/i18n/decisionLogNamespace';
import { useToast } from '@/contexts/ToastContext';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input, Textarea } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
import { Select } from '@/components/ui/Select';
import { EmptyState } from '@/components/EmptyState';
import { SkeletonPage } from '@/components/Skeleton';
import {
  DecisionLogApiError, LIST_LIMIT, addVersion, createDecision, fetchCurrentDecisions, fetchHistory,
} from '@/lib/decisionLogApi';
import {
  DECISION_STATUSES, LIMITS, draftFromEntry, emptyDraft, hasErrors, isDecisionStatus, isReversalDue, matchesQuery, sortVersionsDesc,
  toPayload, validateDraft, type DecisionCurrent, type DecisionDraft, type DecisionEntry, type DraftErrors,
} from '@/lib/decisionLog';

type Load = 'loading' | 'ready' | 'error' | 'forbidden';
const todayUtc = () => new Date().toISOString().slice(0, 10);

export function StaffDecisionLogPage() {
  const { t, language } = useDecisionLogT();
  const { toast } = useToast();
  const [load, setLoad] = useState<Load>('loading');
  const [rows, setRows] = useState<DecisionCurrent[]>([]);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [draft, setDraft] = useState<DecisionDraft>(() => emptyDraft(todayUtc()));
  const [errors, setErrors] = useState<DraftErrors>({});
  const [versionOf, setVersionOf] = useState<DecisionCurrent | null>(null);
  const [saving, setSaving] = useState(false);
  const [history, setHistory] = useState<{ title: string; items: DecisionEntry[] } | null>(null);
  const [historyBusy, setHistoryBusy] = useState(false);

  const date = useMemo(() => new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeZone: 'UTC' }), [language]);
  const day = (iso: string) => date.format(new Date(`${iso}T00:00:00Z`));
  const today = todayUtc();

  const refresh = useCallback(async () => {
    try {
      setRows(await fetchCurrentDecisions());
      setLoad('ready');
    } catch (e) {
      setLoad(e instanceof DecisionLogApiError && e.code === 'forbidden' ? 'forbidden' : 'error');
    }
  }, []);

  useEffect(() => {
    setLoad('loading');
    void refresh();
  }, [refresh]);

  const visible = useMemo(
    () => rows.filter((r) => (!statusFilter || r.status === statusFilter) && matchesQuery(r, query)),
    [rows, statusFilter, query],
  );

  const set = <K extends keyof DecisionDraft>(key: K, value: DecisionDraft[K]) => setDraft((d) => ({ ...d, [key]: value }));
  const err = (k: keyof DecisionDraft) => (errors[k] ? t(`errors.${errors[k]}`) : undefined);
  const apiMsg = (e: unknown) => t(`api.${e instanceof DecisionLogApiError ? e.code : 'unknown'}`);

  const resetForm = () => {
    setVersionOf(null);
    setDraft(emptyDraft(todayUtc()));
    setErrors({});
  };

  const openHistory = async (r: DecisionCurrent) => {
    setHistoryBusy(true);
    try {
      setHistory({ title: r.title, items: sortVersionsDesc(await fetchHistory(r.decision_id)) });
    } catch (e) {
      toast(apiMsg(e), 'error');
    } finally {
      setHistoryBusy(false);
    }
  };

  const onSubmit = async (ev: FormEvent) => {
    ev.preventDefault();
    if (saving) return;
    const found = validateDraft(draft);
    setErrors(found);
    if (hasErrors(found)) return;
    setSaving(true);
    try {
      if (versionOf) await addVersion(versionOf.decision_id, toPayload(draft));
      else await createDecision(toPayload(draft));
      toast(t(versionOf ? 'form.versionSaved' : 'form.saved'), 'success');
      const reopen = versionOf;
      resetForm();
      await refresh();
      if (reopen) await openHistory(reopen);
    } catch (e) {
      toast(apiMsg(e), 'error');
    } finally {
      setSaving(false);
    }
  };

  const startVersion = (r: DecisionCurrent) => {
    // r is the latest version already (decision_log_current), so the form starts from it.
    setVersionOf(r);
    setDraft(draftFromEntry(r));
    setErrors({});
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (load === 'loading') return <SkeletonPage />;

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

  const th = 'px-3 py-2 text-start text-xs font-medium text-text-secondary';
  const td = 'px-3 py-2 text-sm text-text-primary align-top';

  return (
    <main className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
      <PageHeader title={t('page.title')} context={t('page.subtitle')} />

      <section aria-labelledby="dl-form" className="space-y-3">
        <Card padding="md" interactive={false}>
          <form onSubmit={onSubmit} noValidate className="grid gap-3 sm:grid-cols-2">
            <h2 id="dl-form" className="text-base font-semibold text-text-primary sm:col-span-2">
              {versionOf ? t('form.versionTitle', { title: versionOf.title }) : t('form.newTitle')}
            </h2>
            {versionOf && <p className="text-xs text-text-secondary sm:col-span-2">{t('form.versionHelp')}</p>}
            <p className="text-xs text-text-secondary sm:col-span-2">{t('form.personalData')}</p>
            <div className="sm:col-span-2">
              <Input label={t('form.title')} value={draft.title} maxLength={LIMITS.title} error={err('title')} onChange={(e) => set('title', e.target.value)} />
            </div>
            <div className="sm:col-span-2">
              <Textarea label={t('form.context')} helperText={t('form.contextHelp')} rows={4} value={draft.context} maxLength={LIMITS.context} error={err('context')} onChange={(e) => set('context', e.target.value)} />
            </div>
            <div className="sm:col-span-2">
              <Textarea label={t('form.decision')} rows={3} value={draft.decision} maxLength={LIMITS.decision} error={err('decision')} onChange={(e) => set('decision', e.target.value)} />
            </div>
            <div className="sm:col-span-2">
              <Textarea label={t('form.alternatives')} rows={3} value={draft.alternatives} maxLength={LIMITS.alternatives} error={err('alternatives')} onChange={(e) => set('alternatives', e.target.value)} />
            </div>
            <Input label={t('form.decider')} value={draft.decider} maxLength={LIMITS.decider} error={err('decider')} onChange={(e) => set('decider', e.target.value)} />
            <Input label={t('form.decidedOn')} type="date" value={draft.decidedOn} error={err('decidedOn')} onChange={(e) => set('decidedOn', e.target.value)} />
            <Select label={t('form.status')} value={draft.status} error={err('status')} onChange={(e) => { if (isDecisionStatus(e.target.value)) set('status', e.target.value); }}>
              {DECISION_STATUSES.map((s) => <option key={s} value={s}>{t(`status.${s}`)}</option>)}
            </Select>
            <Input label={t('form.reversalDate')} helperText={t('form.reversalHelp')} type="date" value={draft.reversalDate} error={err('reversalDate')} onChange={(e) => set('reversalDate', e.target.value)} />
            <div className="sm:col-span-2">
              <Input label={t('form.adrPath')} helperText={t('form.adrHelp')} value={draft.adrPath} maxLength={LIMITS.adrPath} error={err('adrPath')} dir="ltr" onChange={(e) => set('adrPath', e.target.value)} />
            </div>
            {versionOf && (
              <div className="sm:col-span-2">
                <Textarea label={t('form.changeNote')} rows={2} value={draft.changeNote} maxLength={LIMITS.changeNote} error={err('changeNote')} onChange={(e) => set('changeNote', e.target.value)} />
              </div>
            )}
            <div className="flex gap-2 sm:col-span-2">
              <Button type="submit" loading={saving}>{t(versionOf ? 'form.submitVersion' : 'form.submitNew')}</Button>
              {versionOf && <Button type="button" variant="ghost" onClick={resetForm}>{t('form.cancel')}</Button>}
            </div>
          </form>
        </Card>
      </section>

      <section aria-labelledby="dl-list" className="space-y-3">
        <h2 id="dl-list" className="text-base font-semibold text-text-primary">{t('list.title')}</h2>
        <div className="flex flex-wrap gap-3">
          <div className="min-w-[14rem] flex-1">
            <Input label={t('list.search')} value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
          <Select label={t('list.statusFilter')} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">{t('list.allStatuses')}</option>
            {DECISION_STATUSES.map((s) => <option key={s} value={s}>{t(`status.${s}`)}</option>)}
          </Select>
        </div>

        {rows.length === 0 ? (
          <EmptyState compact icon={AlertTriangle} title={t('list.empty')} />
        ) : visible.length === 0 ? (
          <EmptyState compact icon={AlertTriangle} title={t('list.noMatch')} />
        ) : (
          <Card padding="sm" interactive={false}>
            <div className="overflow-x-auto">
              <table className="w-full text-start">
                <caption className="sr-only">{t('list.title')}</caption>
                <thead>
                  <tr>
                    {(['title', 'status', 'decided', 'decider', 'reversal', 'adr', 'versions'] as const).map((c) => (
                      <th key={c} scope="col" className={th}>{t(`list.cols.${c}`)}</th>
                    ))}
                    <th scope="col" className={th}><span className="sr-only">{t('list.open')}</span></th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((r) => (
                    <tr key={r.decision_id} className="border-t border-border">
                      <th scope="row" className={`${td} font-medium`}>{r.title}</th>
                      <td className={td}>{t(`status.${r.status}`)}</td>
                      <td className={td}>{day(r.decided_on)}</td>
                      <td className={td}>{r.decider}</td>
                      <td className={td}>
                        {r.reversal_date ? day(r.reversal_date) : t('list.none')}
                        {isReversalDue(r, today) && <span role="status" className="ms-2 text-xs text-warning">{t('list.reversalDue')}</span>}
                      </td>
                      <td className={`${td} font-mono text-xs`} dir="ltr">{r.adr_path ?? t('list.none')}</td>
                      <td className={td}>{r.version_count}</td>
                      <td className={td}>
                        <div className="flex flex-wrap gap-2">
                          <Button size="xs" variant="secondary" disabled={historyBusy} onClick={() => void openHistory(r)}>{t('list.open')}</Button>
                          <Button size="xs" variant="secondary" onClick={() => startVersion(r)}>{t('list.newVersion')}</Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )}
        {rows.length >= LIST_LIMIT && <p className="text-xs text-text-secondary">{t('page.truncated', { count: LIST_LIMIT })}</p>}
      </section>

      {history && (
        <section aria-labelledby="dl-history" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="dl-history" className="text-base font-semibold text-text-primary">{t('history.title', { title: history.title })}</h2>
            <Button size="sm" variant="ghost" onClick={() => setHistory(null)}>{t('history.close')}</Button>
          </div>
          {history.items.length === 0 ? (
            <EmptyState compact title={t('history.empty')} />
          ) : (
            <ol className="space-y-3">
              {history.items.map((v) => (
                <li key={v.id}>
                  <Card padding="md" interactive={false}>
                    <p className="text-sm font-medium text-text-primary">
                      {t('history.version', { n: v.version })} · {t(`status.${v.status}`)} · {day(v.decided_on)}
                    </p>
                    <p className="text-xs text-text-secondary">
                      {v.decider} · {t('history.savedOn', { date: date.format(new Date(v.created_at)) })}
                      {v.adr_path ? ` · ${v.adr_path}` : ''}
                    </p>
                    {v.change_note && <p className="mt-2 text-sm text-text-primary"><span className="font-medium">{t('history.changeNote')}: </span>{v.change_note}</p>}
                    <p className="mt-2 whitespace-pre-wrap text-sm text-text-primary">{v.decision}</p>
                  </Card>
                </li>
              ))}
            </ol>
          )}
        </section>
      )}
    </main>
  );
}
