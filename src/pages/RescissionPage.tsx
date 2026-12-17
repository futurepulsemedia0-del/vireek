/**
 * Right to cancel — /dashboard/right-to-cancel
 * Lists cancellation windows, records notice delivery and cancellations, creates the customer link.
 * Deadlines come from the counsel-reviewed rule engine; notice wording is data. NOT LEGAL ADVICE.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Ban, Link2, ShieldAlert, TriangleAlert } from 'lucide-react';
import { DashboardLayout } from '@/components/DashboardNav';
import { EmptyState } from '@/components/EmptyState';
import { SkeletonCardList } from '@/components/Skeleton';
import { CancellationDialog } from '@/components/rescission/CancellationDialog';
import { NoticeDialog } from '@/components/rescission/NoticeDialog';
import { useRescissionErrorText } from '@/components/rescission/useRescissionErrorText';
import { useAuth } from '@/contexts/AuthContext';
import { useRescissionT } from '@/i18n/rescissionNamespace';
import { supabase } from '@/lib/supabase';
import {
  canManageRescission, displayState, hoursRemaining, isWorkBlocked, issueCancelLink, listWindows,
  type DisplayState, type RescissionWindow,
} from '@/lib/rescission';

type Filter = 'attention' | 'open' | 'all';
const BADGE: Record<DisplayState, string> = {
  pending_notice: 'bg-warning-subtle text-warning',
  notice_overdue: 'bg-danger/10 text-danger',
  open: 'bg-accent/10 text-accent',
  closed: 'bg-bg-tertiary text-text-secondary',
  cancelled: 'bg-bg-tertiary text-text-secondary',
  waived: 'bg-bg-tertiary text-text-secondary',
};

export function RescissionPage() {
  const { t, i18n } = useRescissionT();
  const errText = useRescissionErrorText();
  const { isOwner, permissions, user, teamMember } = useAuth();
  const allowed = canManageRescission(isOwner, permissions);
  const ownerId = isOwner ? user?.id : teamMember?.account_owner_id; // accountOwnerId scoping
  const [rows, setRows] = useState<RescissionWindow[] | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  const [businessName, setBusinessName] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('attention');
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [notice, setNotice] = useState<RescissionWindow | null>(null);
  const [cancel, setCancel] = useState<RescissionWindow | null>(null);
  const [link, setLink] = useState<{ id: string; url: string; expiresAt: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const list = await listWindows();
      setRows(list);
      const ids = [...new Set(list.map((r) => r.customer_id).filter((x): x is string => !!x))];
      if (ids.length) {
        const { data } = await supabase.from('customers').select('id, name').in('id', ids);
        setNames(Object.fromEntries((data ?? []).map((c) => [c.id as string, c.name as string])));
      }
      if (ownerId) {
        const { data } = await supabase.from('profiles').select('company_name').eq('id', ownerId).maybeSingle();
        setBusinessName((data?.company_name as string | null) ?? null);
      }
    } catch (e) {
      setError(errText(e));
    }
  }, [errText, ownerId]);
  useEffect(() => { if (allowed) void load(); }, [allowed, load]);

  const fmt = useMemo(() => new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium' }), [i18n.language]);
  const shown = useMemo(() => {
    const now = new Date();
    return (rows ?? []).filter((r) => {
      const s = displayState(r, now);
      if (filter === 'all') return true;
      if (filter === 'open') return s === 'open' || s === 'pending_notice';
      return s === 'pending_notice' || s === 'notice_overdue' || r.late_request_at !== null || (s === 'open' && r.notice_late);
    });
  }, [rows, filter]);

  async function makeLink(w: RescissionWindow) {
    setError(null);
    try {
      const res = await issueCancelLink(w.id);
      setCopied(false);
      setLink({ id: w.id, url: `${window.location.origin}/cancel-contract?t=${encodeURIComponent(res.token)}`, expiresAt: res.expiresAt });
    } catch (e) {
      setError(errText(e));
    }
  }

  if (!allowed) {
    return (
      <DashboardLayout activeLabel="Right to cancel">
        <EmptyState icon={ShieldAlert} title={t('errors.FORBIDDEN')} description="" />
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout activeLabel="Right to cancel">
      <div className="mx-auto w-full max-w-4xl space-y-5">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-text-primary md:text-3xl">{t('title')}</h1>
          <p className="mt-1 text-sm text-text-secondary">{t('intro')}</p>
        </div>
        <p role="note" className="flex gap-2 rounded-xl border border-warning/40 bg-warning-subtle p-3 text-sm text-text-primary">
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden /><span>{t('legalNote')}</span>
        </p>

        <div role="group" aria-label={t('filters.label')} className="flex flex-wrap gap-2">
          {(['attention', 'open', 'all'] as Filter[]).map((f) => (
            <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}
              className={`focus-ring min-h-[44px] rounded-xl border px-4 text-sm ${filter === f ? 'border-accent bg-accent/10 text-accent' : 'border-border text-text-primary'}`}>
              {t(`filters.${f}`)}
            </button>
          ))}
        </div>

        <div aria-live="polite">
          {flash && <p role="status" className="rounded-xl bg-success-subtle p-3 text-sm text-success">{flash}</p>}
          {error && <p role="alert" className="rounded-xl bg-danger/10 p-3 text-sm text-danger">{error}</p>}
        </div>

        {rows === null && !error ? <SkeletonCardList /> : shown.length === 0 ? (
          <EmptyState icon={Ban} title={t('empty.title')} description={t('empty.body')} />
        ) : (
          <ul className="space-y-3">
            {shown.map((w) => {
              const state = displayState(w);
              const hrs = hoursRemaining(w.closes_at);
              const blocked = isWorkBlocked({ status: w.status, closesAt: w.closes_at, noticeDeliveredAt: w.notice_delivered_at, workHold: w.work_hold });
              const final = w.status === 'cancelled' || w.status === 'waived' || w.status === 'closed';
              return (
                <li key={w.id} className="rounded-2xl border border-border bg-bg-secondary p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-medium text-text-primary">{(w.customer_id && names[w.customer_id]) || w.id.slice(0, 8)}</p>
                      <p className="text-sm text-text-secondary">{t('row.deadline', { date: fmt.format(new Date(`${w.deadline_date}T12:00:00`)) })}</p>
                      <p className="text-xs text-text-secondary">{t('row.jurisdiction', { value: w.jurisdiction })}</p>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <span className={`rounded-full px-3 py-1 text-xs font-medium ${BADGE[state]}`}>{t(`status.${state}`)}</span>
                      {hrs !== null && state === 'open' && <span className="text-xs text-text-secondary">{t('row.hoursLeft', { count: hrs })}</span>}
                    </div>
                  </div>
                  {blocked && <p role="status" className="mt-2 text-sm font-medium text-danger">{t('row.workHold')}</p>}
                  {w.status === 'open' && w.notice_late && <p className="mt-2 text-sm text-warning">{t('row.noticeLate')}</p>}
                  {w.late_request_at && <p className="mt-2 text-sm text-warning">{t('row.lateRequest')}</p>}
                  {w.status === 'cancelled' && w.cancellation_sent_at && (
                    <p className="mt-2 text-sm text-text-secondary">{t('row.cancelledOn', { date: fmt.format(new Date(w.cancellation_sent_at)) })}</p>
                  )}
                  {!final && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {w.status === 'pending_notice' && (
                        <button type="button" onClick={() => setNotice(w)} className="focus-ring min-h-[44px] rounded-xl bg-accent px-4 text-sm font-medium text-on-accent">{t('actions.recordNotice')}</button>
                      )}
                      <button type="button" onClick={() => setCancel(w)} className="focus-ring min-h-[44px] rounded-xl border border-border px-4 text-sm text-text-primary">{t('actions.recordCancellation')}</button>
                      <button type="button" onClick={() => void makeLink(w)} className="focus-ring inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-border px-4 text-sm text-text-primary">
                        <Link2 className="h-4 w-4" aria-hidden />{t('actions.issueLink')}
                      </button>
                    </div>
                  )}
                  {link?.id === w.id && (
                    <div className="mt-3 rounded-xl border border-border bg-bg-primary p-3">
                      <p className="text-sm font-medium text-text-primary">{t('link.title')}</p>
                      <p className="text-xs text-text-secondary">{t('link.hint')} {t('link.expires', { date: fmt.format(new Date(link.expiresAt)) })}</p>
                      <input readOnly aria-label={t('link.title')} value={link.url} onFocus={(e) => e.currentTarget.select()}
                        className="focus-ring mt-2 w-full rounded-lg border border-border bg-bg-secondary px-3 py-2 text-xs text-text-primary" />
                      <button type="button" className="focus-ring mt-2 min-h-[44px] rounded-xl border border-border px-4 text-sm text-text-primary"
                        onClick={() => { void navigator.clipboard?.writeText(link.url).then(() => setCopied(true)); }}>
                        {copied ? t('actions.copied') : t('actions.copy')}
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {notice && (
        <NoticeDialog window={notice} businessName={businessName} customerName={(notice.customer_id && names[notice.customer_id]) || null}
          onClose={() => setNotice(null)} onSaved={(m) => { setNotice(null); setFlash(m); void load(); }} />
      )}
      {cancel && <CancellationDialog window={cancel} onClose={() => setCancel(null)} onSaved={(m) => { setCancel(null); setFlash(m); void load(); }} />}
    </DashboardLayout>
  );
}
