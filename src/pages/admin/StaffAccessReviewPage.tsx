// /staff/access-review — periodic review of privileged access (SOC 2 READINESS; ACC-03).
// Staff only (wrapped in <StaffRoute>; every read/write is an RPC that re-checks is_vireek_staff + step-up in SQL).
// Not an attestation. Decisions and sign-offs are append-only; nobody can decide their own access.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Download, RefreshCw, ShieldAlert, ShieldQuestion } from 'lucide-react';
import { Header } from '@/components/Header';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/EmptyState';
import { SkeletonTable } from '@/components/Skeleton';
import { useComplianceT } from '@/i18n/complianceNamespace';
import { useSEO } from '@/lib/seo';
import { decideAccessReviewItem, fetchAccessReviewItems, fetchAccessReviewOverview, signOffAccessReview } from '@/lib/compliance/api';
import {
  REVIEW_KINDS,
  bannerTone,
  buildReviewCsv,
  canDecide,
  canRevoke,
  errorKey,
  itemsTotal,
  pendingTotal,
  quarterLabel,
  validateRevokeNote,
  validateSignOff,
  type ItemsPage,
  type ReviewItem,
  type ReviewKind,
  type ReviewOverview,
} from '@/lib/compliance/accessReview';

const PAGE_SIZE = 50;
const fieldCls = 'focus-ring w-full rounded-xl border border-border bg-bg-primary px-3 py-2 text-sm text-text-primary';
const TONE: Record<'ok' | 'info' | 'danger', string> = {
  ok: 'border-success/30 bg-success-subtle text-success',
  info: 'border-border bg-bg-tertiary text-text-secondary',
  danger: 'border-danger/30 bg-danger/10 text-danger',
};

type Load<T> = { status: 'loading' } | { status: 'error'; key: string } | { status: 'ready'; data: T };

function download(filename: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function StaffAccessReviewPage() {
  const { t, language } = useComplianceT();
  useSEO({ title: `${t('accessReview.title')} | Vireek`, description: t('accessReview.subtitle') });

  const [overview, setOverview] = useState<Load<ReviewOverview>>({ status: 'loading' });
  const [page, setPage] = useState<Load<ItemsPage>>({ status: 'loading' });
  const [which, setWhich] = useState<'previous' | 'current'>('previous');
  const [kind, setKind] = useState<ReviewKind | null>(null);
  const [offset, setOffset] = useState(0);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [revoking, setRevoking] = useState<ReviewItem | null>(null);
  const [revokeNote, setRevokeNote] = useState('');
  const [revokeErrors, setRevokeErrors] = useState<string[]>([]);
  const [signNote, setSignNote] = useState('');
  const [signErrors, setSignErrors] = useState<string[]>([]);

  const date = useCallback((iso: string | null | undefined) => (iso ? new Date(iso).toLocaleDateString(language, { year: 'numeric', month: 'short', day: 'numeric' }) : t('accessReview.none')), [language, t]);
  const failure = useCallback((e: unknown) => setMessage({ kind: 'error', text: t(`accessReview.errors.${errorKey(e instanceof Error ? e.message : '')}`) }), [t]);

  const loadOverview = useCallback(async () => {
    try {
      setOverview({ status: 'ready', data: await fetchAccessReviewOverview() });
    } catch (e) {
      setOverview({ status: 'error', key: errorKey(e instanceof Error ? e.message : '') === 'forbidden' ? 'forbidden' : 'load' });
    }
  }, []);

  const period = useMemo(() => {
    if (overview.status !== 'ready') return null;
    const { due, current_period: cur } = overview.data;
    return which === 'previous' ? { year: due.period_year, quarter: due.period_quarter } : { year: cur.year, quarter: cur.quarter };
  }, [overview, which]);

  const loadPage = useCallback(async () => {
    if (!period) return;
    setPage({ status: 'loading' });
    try {
      setPage({ status: 'ready', data: await fetchAccessReviewItems(period.year, period.quarter, kind, PAGE_SIZE, offset) });
    } catch (e) {
      setPage({ status: 'error', key: errorKey(e instanceof Error ? e.message : '') });
    }
  }, [period, kind, offset]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);
  useEffect(() => {
    void loadPage();
  }, [loadPage]);

  const signedOff = useMemo(() => {
    if (overview.status !== 'ready' || !period) return false;
    return overview.data.records.some((r) => r.period_year === period.year && r.period_quarter === period.quarter);
  }, [overview, period]);

  async function reloadAll() {
    await Promise.all([loadOverview(), loadPage()]);
  }

  async function decide(item: ReviewItem, decision: 'confirmed' | 'revoked', note: string) {
    if (!period) return;
    setBusy(`${item.kind}:${item.subject_id}`);
    setMessage(null);
    try {
      await decideAccessReviewItem(period.year, period.quarter, item.kind, item.subject_id, decision, note);
      setMessage({ kind: 'ok', text: t('accessReview.success.decided') });
      setRevoking(null);
      setRevokeNote('');
      await reloadAll();
    } catch (e) {
      failure(e);
    } finally {
      setBusy(null);
    }
  }

  function submitRevoke() {
    if (!revoking) return;
    const errs = validateRevokeNote(revokeNote);
    setRevokeErrors(errs);
    if (errs.length === 0) void decide(revoking, 'revoked', revokeNote);
  }

  async function signOff() {
    if (!period || page.status !== 'ready') return;
    // Revoked items leave the list, so the UI cannot count them: the "exceptions need a note" rule is enforced by SQL and surfaced below.
    const errs = validateSignOff(page.data.counts, 0, signNote);
    setSignErrors(errs);
    if (errs.length > 0) return;
    setBusy('signoff');
    setMessage(null);
    try {
      await signOffAccessReview(period.year, period.quarter, signNote);
      setMessage({ kind: 'ok', text: t('accessReview.success.signedOff') });
      setSignNote('');
      await reloadAll();
    } catch (e) {
      const key = errorKey(e instanceof Error ? e.message : '');
      if (key === 'exceptionsNoteRequired') setSignErrors([key]);
      failure(e);
    } finally {
      setBusy(null);
    }
  }

  const decisionLabel = (i: ReviewItem) =>
    i.decision ? (
      <span>
        <strong className={i.decision === 'revoked' ? 'text-danger' : 'text-success'}>{t(`accessReview.decision.${i.decision}`)}</strong>
        <span className="block text-xs text-text-secondary">{t('accessReview.decision.by', { who: i.decided_by_email ?? t('accessReview.none'), date: date(i.decided_at) })}</span>
        {i.note && <span className="block text-xs text-text-secondary">{i.note}</span>}
      </span>
    ) : (
      <span className="text-text-secondary">{t('accessReview.decision.pending')}</span>
    );

  const data = page.status === 'ready' ? page.data : null;
  const pending = data ? pendingTotal(data.counts) : 0;
  const total = data ? itemsTotal(data.counts) : 0;

  return (
    <>
      <Header />
      <main id="main" className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-text-primary">{t('accessReview.title')}</h1>
            <p className="mt-1 text-sm text-text-secondary">{t('accessReview.subtitle')}</p>
          </div>
          <div className="flex gap-2">
            {data && (
              <Button variant="secondary" size="sm" onClick={() => download(`vireek-access-review-${new Date().toISOString().slice(0, 10)}.csv`, buildReviewCsv(data.items))}>
                <Download className="h-4 w-4" aria-hidden="true" />
                {t('accessReview.export')}
              </Button>
            )}
            <Button variant="secondary" size="sm" onClick={() => void reloadAll()} loading={page.status === 'loading'}>
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              {t('accessReview.refresh')}
            </Button>
          </div>
        </div>

        <p role="note" className="mt-4 flex gap-2 rounded-xl border border-border bg-bg-tertiary p-3 text-sm text-text-secondary">
          <ShieldQuestion className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          {t('accessReview.notice')}
        </p>

        {overview.status === 'ready' && (
          <p role={overview.data.due.state === 'overdue' ? 'alert' : 'status'} className={`mt-4 flex gap-2 rounded-xl border p-3 text-sm ${TONE[bannerTone(overview.data.due)]}`}>
            {overview.data.due.state === 'completed' ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> : <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />}
            {t(`accessReview.banner.${overview.data.due.state}`, {
              period: quarterLabel(overview.data.due.period_year, overview.data.due.period_quarter),
              date: date(overview.data.due.state === 'completed' ? overview.data.due.reviewed_at : overview.data.due.due_at),
              days: overview.data.due.days_overdue,
            })}
          </p>
        )}
        {overview.status === 'error' && <p role="alert" className="mt-4 text-sm text-danger">{t(`accessReview.errors.${overview.key}`)}</p>}

        {message && (
          <p role={message.kind === 'error' ? 'alert' : 'status'} className={`mt-4 text-sm ${message.kind === 'error' ? 'text-danger' : 'text-success'}`}>
            {message.text}
          </p>
        )}

        <div className="mt-6 flex flex-wrap items-end gap-4">
          <label className="text-sm text-text-secondary">
            <span className="me-2">{t('accessReview.period.label')}</span>
            <select value={which} onChange={(e) => { setWhich(e.target.value as 'previous' | 'current'); setOffset(0); }} className="focus-ring rounded-xl border border-border bg-bg-primary px-3 py-2 text-sm text-text-primary">
              <option value="previous">{t('accessReview.period.previous')}</option>
              <option value="current">{t('accessReview.period.current')}</option>
            </select>
          </label>
          <label className="text-sm text-text-secondary">
            <span className="me-2">{t('accessReview.table.kind')}</span>
            <select value={kind ?? 'all'} onChange={(e) => { setKind(e.target.value === 'all' ? null : (e.target.value as ReviewKind)); setOffset(0); }} className="focus-ring rounded-xl border border-border bg-bg-primary px-3 py-2 text-sm text-text-primary">
              <option value="all">{t('accessReview.kind.all')}</option>
              {REVIEW_KINDS.map((k) => (
                <option key={k} value={k}>{t(`accessReview.kind.${k}`)}</option>
              ))}
            </select>
          </label>
          {data && <p className="text-sm text-text-secondary">{t('accessReview.progress', { decided: total - pending, total })}</p>}
        </div>
        {kind === 'team_admin' && <p className="mt-2 text-xs text-text-secondary">{t('accessReview.kindHint.team_admin')}</p>}

        {page.status === 'loading' && <div className="mt-4"><SkeletonTable /></div>}
        {page.status === 'error' && <p role="alert" className="mt-4 text-sm text-danger">{t(`accessReview.errors.${page.key}`)}</p>}
        {data && data.items.length === 0 && (
          <div className="mt-6"><EmptyState icon={ShieldQuestion} title={t('accessReview.empty.title')} description={t('accessReview.empty.body')} /></div>
        )}

        {data && data.items.length > 0 && (
          <div className="mt-4 overflow-x-auto rounded-xl border border-border">
            <table className="w-full text-start text-sm">
              <caption className="sr-only">{t('accessReview.table.caption')}</caption>
              <thead className="bg-bg-tertiary text-xs text-text-secondary">
                <tr>
                  {(['subject', 'kind', 'role', 'lastLogin', 'decision', 'actions'] as const).map((c) => (
                    <th key={c} scope="col" className="px-3 py-2 text-start font-semibold">{t(`accessReview.table.${c}`)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.items.map((i) => {
                  const rowBusy = busy === `${i.kind}:${i.subject_id}`;
                  return (
                    <tr key={`${i.kind}:${i.subject_id}`} className="border-t border-border align-top">
                      <td className="px-3 py-2 text-text-primary break-all">{i.label}</td>
                      <td className="px-3 py-2 text-text-secondary">{t(`accessReview.kind.${i.kind}`)}</td>
                      <td className="px-3 py-2 text-text-secondary">{i.role || t('accessReview.none')}</td>
                      <td className="px-3 py-2 text-text-secondary">{date(i.last_login)}</td>
                      <td className="px-3 py-2">{decisionLabel(i)}</td>
                      <td className="px-3 py-2">
                        {i.is_self && i.decision === null && <span className="text-xs text-text-secondary">{t('accessReview.action.self')}</span>}
                        {canDecide(i) && (
                          <div className="flex flex-wrap gap-2">
                            <Button size="sm" variant="secondary" loading={rowBusy} disabled={busy !== null} onClick={() => void decide(i, 'confirmed', '')}>
                              {t('accessReview.action.confirm')}
                            </Button>
                            {canRevoke(i) && (
                              <Button size="sm" variant="secondary" disabled={busy !== null} onClick={() => { setRevoking(i); setRevokeNote(''); setRevokeErrors([]); setMessage(null); }}>
                                {t('accessReview.action.revoke')}
                              </Button>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {data && data.total > PAGE_SIZE && (
          <div className="mt-3 flex items-center justify-between text-sm text-text-secondary">
            <span>{t('accessReview.paging.range', { from: data.offset + 1, to: Math.min(data.offset + PAGE_SIZE, data.total), total: data.total })}</span>
            <div className="flex gap-2">
              <Button size="sm" variant="secondary" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}>{t('accessReview.paging.prev')}</Button>
              <Button size="sm" variant="secondary" disabled={offset + PAGE_SIZE >= data.total} onClick={() => setOffset(offset + PAGE_SIZE)}>{t('accessReview.paging.next')}</Button>
            </div>
          </div>
        )}

        {revoking && (
          <Card interactive={false} className="mt-6 !p-4" role="dialog" aria-labelledby="revoke-title">
            <h2 id="revoke-title" className="text-base font-semibold text-text-primary">{t('accessReview.revoke.title')}: <span className="break-all font-normal">{revoking.label}</span></h2>
            <p className="mt-1 text-sm text-text-secondary">{t('accessReview.revoke.body')}</p>
            <label className="mt-3 block text-sm text-text-secondary">
              {t('accessReview.revoke.note')}
              <textarea value={revokeNote} onChange={(e) => setRevokeNote(e.target.value)} maxLength={500} rows={3} className={`${fieldCls} mt-1`} aria-invalid={revokeErrors.length > 0} />
            </label>
            {revokeErrors.map((k) => (<p key={k} role="alert" className="mt-1 text-sm text-danger">{t(`accessReview.errors.${k}`)}</p>))}
            <div className="mt-3 flex gap-2">
              <Button size="sm" variant="secondary" onClick={() => setRevoking(null)} disabled={busy !== null}>{t('accessReview.action.cancel')}</Button>
              <Button size="sm" loading={busy === `${revoking.kind}:${revoking.subject_id}`} onClick={submitRevoke}>{t('accessReview.action.revokeConfirm')}</Button>
            </div>
          </Card>
        )}

        {data && !signedOff && (
          <Card interactive={false} className="mt-8 !p-4">
            <h2 className="text-base font-semibold text-text-primary">{t('accessReview.signOff.title')}</h2>
            <p className="mt-1 text-sm text-text-secondary">{period ? t('accessReview.signOff.body', { period: quarterLabel(period.year, period.quarter) }) : null}</p>
            {pending > 0 && <p className="mt-1 text-sm text-warning">{t('accessReview.signOff.pending', { count: pending })}</p>}
            <label className="mt-3 block text-sm text-text-secondary">
              {t('accessReview.signOff.note')}
              <textarea value={signNote} onChange={(e) => setSignNote(e.target.value)} maxLength={500} rows={2} className={`${fieldCls} mt-1`} />
            </label>
            {signErrors.map((k) => (<p key={k} role="alert" className="mt-1 text-sm text-danger">{t(`accessReview.errors.${k}`)}</p>))}
            <div className="mt-3">
              <Button size="sm" loading={busy === 'signoff'} disabled={busy !== null || pending > 0 || total === 0} onClick={() => void signOff()}>
                {t('accessReview.action.signOff')}
              </Button>
            </div>
          </Card>
        )}

        {overview.status === 'ready' && (
          <section className="mt-8" aria-labelledby="records-title">
            <h2 id="records-title" className="text-base font-semibold text-text-primary">{t('accessReview.records.title')}</h2>
            {overview.data.records.length === 0 ? (
              <p className="mt-2 text-sm text-text-secondary">{t('accessReview.records.empty')}</p>
            ) : (
              <div className="mt-2 overflow-x-auto rounded-xl border border-border">
                <table className="w-full text-start text-sm">
                  <thead className="bg-bg-tertiary text-xs text-text-secondary">
                    <tr>
                      {(['period', 'reviewer', 'date', 'outcome'] as const).map((c) => (<th key={c} scope="col" className="px-3 py-2 text-start font-semibold">{t(`accessReview.records.${c}`)}</th>))}
                    </tr>
                  </thead>
                  <tbody>
                    {overview.data.records.map((r) => (
                      <tr key={`${r.period_year}-${r.period_quarter}`} className="border-t border-border">
                        <td className="px-3 py-2 text-text-primary">{quarterLabel(r.period_year, r.period_quarter)}</td>
                        <td className="px-3 py-2 text-text-secondary break-all">{r.reviewer_email}</td>
                        <td className="px-3 py-2 text-text-secondary">{date(r.reviewed_at)}</td>
                        <td className="px-3 py-2 text-text-secondary">
                          {t(`accessReview.records.${r.outcome}`)} ({t('accessReview.records.confirmed')}: {r.items_confirmed}, {t('accessReview.records.revoked')}: {r.items_revoked})
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
      </main>
    </>
  );
}
