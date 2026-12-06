// /staff/content-reports: moderator queue for DSA notices (Vireek employees only).
// Access is enforced in the database (dsa_staff_* RPCs check is_vireek_staff); the route sits behind <StaffRoute>.
// Never copy notifier personal data into a decision note: the note is shown to the content's author.
import { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { Header } from '@/components/Header';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Textarea } from '@/components/ui/Input';
import { EmptyState } from '@/components/EmptyState';
import { SkeletonCardList } from '@/components/Skeleton';
import { Pill, SelectField, formatDateTime, type Tone } from '@/components/vehicles/shared';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { useDsaReportT } from '@/i18n/dsaReportNamespace';
import { NOTE_LIMITS, REPORT_REASONS, validateDecision, type Decision, type Ground, type ReportStatus, type StaffDetail, type StaffRow } from '@/lib/dsaReports';
import { DsaError, claimStaffReport, decideStaffReport, getStaffReport, listStaffReports } from '@/lib/dsaReportsApi';
import { useSEO } from '@/lib/seo';

const TONE: Record<ReportStatus, Tone> = { open: 'warning', under_review: 'info', actioned: 'success', no_action: 'neutral' };
const kindOf = (e: unknown) => (e instanceof DsaError ? e.kind : 'generic');

function SEO() {
  const { t } = useDsaReportT();
  useSEO({ title: t('staff.seoTitle'), description: t('staff.seoDescription'), canonical: 'https://vireek.com/staff/content-reports' });
  return null;
}

function Detail({ id, onChanged }: { id: string; onChanged: () => void }) {
  const { t } = useDsaReportT();
  const { user } = useAuth();
  const { toast } = useToast();
  const [d, setD] = useState<StaffDetail | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [decision, setDecision] = useState<Decision | ''>('');
  const [ground, setGround] = useState<Ground | ''>('');
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [showErrors, setShowErrors] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try { setD(await getStaffReport(id)); setLoadError(null); } catch (err) { setLoadError(kindOf(err)); }
  }, [id]);
  useEffect(() => { void load(); }, [load]);

  if (loadError) return <p role="alert" className="text-sm text-danger">{t(`staff.errors.${loadError}`)}</p>;
  if (!d) return <p role="status" className="text-sm text-text-secondary">…</p>;

  const errors = showErrors ? validateDecision(decision, ground, reason, note) : {};
  const mine = d.assigned_to !== null && d.assigned_to === user?.id;
  const canClaim = d.status === 'open' && !d.conflict;
  const canDecide = d.status === 'under_review' && mine && !d.conflict;

  async function run(fn: () => Promise<void>, done?: string) {
    if (busy) return;
    setBusy(true);
    try { await fn(); if (done) toast(done, 'success'); onChanged(); await load(); } catch (e) { toast(t(`staff.errors.${kindOf(e)}`), 'error'); } finally { setBusy(false); }
  }

  return (
    <div className="space-y-4 text-sm">
      <dl className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
        <div><dt className="text-text-secondary">{t('staff.received')}</dt><dd className="text-text-primary">{formatDateTime(d.received_at)}</dd></div>
        <div><dt className="text-text-secondary">{t('staff.reporter')}</dt><dd className="text-text-primary">{d.reporter_name ? `${d.reporter_name} · ${d.reporter_email ?? ''}` : t('staff.anonymous')}</dd></div>
      </dl>
      <div><p className="font-medium text-text-primary">{t('staff.explanation')}</p><p className="mt-1 whitespace-pre-wrap text-text-secondary">{d.explanation}</p></div>
      <div>
        <p className="font-medium text-text-primary">{t('staff.content')}</p>
        {d.content === null ? <p className="mt-1 text-text-secondary">{t('staff.contentHidden')}</p> : <p className="mt-1 max-h-60 overflow-auto whitespace-pre-wrap rounded-lg border border-border bg-bg-primary p-3 text-text-primary">{d.content}</p>}
        {d.content !== null && !d.content_unchanged && <p role="status" className="mt-1 text-warning">{t('staff.contentChanged')}</p>}
        <a className="focus-ring mt-1 inline-block text-accent underline" href={d.content_url} target="_blank" rel="noopener noreferrer">{t('staff.open')}</a>
      </div>
      {d.conflict && <p role="status" className="text-text-secondary">{t('staff.conflict')}</p>}
      {canClaim && <Button size="sm" loading={busy} onClick={() => void run(() => claimStaffReport(id))}>{t('staff.claim')}</Button>}
      {canDecide && (
        <form noValidate className="space-y-3 rounded-xl border border-border p-3" onSubmit={(e) => {
          e.preventDefault(); setShowErrors(true);
          if (Object.keys(validateDecision(decision, ground, reason, note)).length) return;
          void run(() => decideStaffReport(id, decision as Decision, ground as Ground, reason, note), t('staff.recorded'));
        }}>
          <h3 className="font-semibold text-text-primary">{t('staff.decisionHeading')}</h3>
          <SelectField label={t('staff.decision')} value={decision} onChange={(e) => setDecision(e.target.value as Decision | '')} error={errors.decision ? t('staff.errors.decision') : undefined} required>
            <option value="" />{(['remove', 'no_action'] as const).map((k) => <option key={k} value={k}>{t(`staff.decisions.${k}`)}</option>)}
          </SelectField>
          <SelectField label={t('staff.ground')} value={ground} onChange={(e) => setGround(e.target.value as Ground | '')} error={errors.ground ? t('staff.errors.ground') : undefined} required>
            <option value="" />{(['illegal_content', 'terms'] as const).map((k) => <option key={k} value={k}>{t(`staff.grounds.${k}`)}</option>)}
          </SelectField>
          <SelectField label={t('staff.reason')} value={reason} onChange={(e) => setReason(e.target.value)} error={errors.reason ? t('staff.errors.reason') : undefined} required>
            <option value="" />{REPORT_REASONS.map((k) => <option key={k} value={k}>{t(`reasons.${k}`)}</option>)}
          </SelectField>
          <Textarea label={t('staff.note')} value={note} onChange={(e) => setNote(e.target.value)} maxLength={NOTE_LIMITS.max} rows={4} error={errors.note ? t('staff.errors.note') : undefined} required />
          <Button type="submit" size="sm" loading={busy} loadingLabel={t('staff.saving')}>{t('staff.submit')}</Button>
        </form>
      )}
      {d.decision && <p className="text-text-secondary">{t(`staff.decisions.${d.decision}`)} · {d.decided_at ? formatDateTime(d.decided_at) : ''}</p>}
    </div>
  );
}

export function StaffContentReportsPage() {
  const { t } = useDsaReportT();
  const [scope, setScope] = useState<'active' | 'closed' | 'all'>('active');
  const [rows, setRows] = useState<StaffRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try { setRows(await listStaffReports(scope)); setError(null); } catch (e) { setError(kindOf(e)); }
  }, [scope]);
  useEffect(() => { setRows(null); void load(); }, [load]);

  return (
    <>
      <SEO />
      <Header />
      <main id="main-content" className="min-h-screen bg-bg-primary px-6 pb-20 pt-28">
        <div className="mx-auto max-w-4xl space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-2xl font-bold text-text-primary">{t('staff.heading')}</h1>
            <div className="flex items-center gap-2">
              <div role="group" aria-label={t('staff.heading')} className="flex gap-1">
                {(['active', 'closed', 'all'] as const).map((s) => (
                  <Button key={s} size="sm" variant="secondary" selected={scope === s} aria-pressed={scope === s} onClick={() => setScope(s)}>{t(`staff.scopes.${s}`)}</Button>
                ))}
              </div>
              <Button size="sm" variant="secondary" onClick={() => void load()} aria-label={t('staff.refresh')}><RefreshCw size={14} aria-hidden="true" /></Button>
            </div>
          </div>
          {error && <p role="alert" className="text-sm text-danger">{t(`staff.errors.${error}`)}</p>}
          {!rows && !error && <SkeletonCardList count={3} />}
          {rows && rows.length === 0 && <EmptyState title={t('staff.empty')} />}
          {rows && rows.map((r) => (
            <Card key={r.id} interactive={false} className="p-4">
              <button type="button" className="focus-ring flex w-full flex-wrap items-center justify-between gap-2 text-start" aria-expanded={openId === r.id} onClick={() => setOpenId(openId === r.id ? null : r.id)}>
                <span className="font-medium text-text-primary">{r.reference} · {t(`staff.targets.${r.target_type}`)} · {t(`reasons.${r.reason_code}`)}</span>
                <Pill tone={TONE[r.status]}>{t(`staff.status.${r.status}`)}</Pill>
              </button>
              {openId === r.id && <div className="mt-3 border-t border-border pt-3"><Detail id={r.id} onChanged={() => void load()} /></div>}
            </Card>
          ))}
        </div>
      </main>
    </>
  );
}

export default StaffContentReportsPage;
