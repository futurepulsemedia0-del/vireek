import { useState } from 'react';
import { Check, Copy, Sparkles, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { useToast } from '@/contexts/ToastContext';
import { useEscapeToClose, useFocusTrap } from '@/lib/a11y/focusTrap';
import { usePayerT } from '@/i18n/payerPipelineNamespace';
import { parseMoneyToCents } from '@/lib/payerClaims';
import { DENIAL_REASONS, amountOf, hasDoc, missingDocs, risksOf, stageOf, type DenialReason, type PipelineClaim } from '@/lib/payerPipeline';
import { draftAppeal, markAppealSubmitted, saveAppealDraft, saveFollowup } from '@/lib/payerPipelineApi';
import { StageBadge } from './StageBadge';

const asInput = (cents: number | null) => (cents === null ? '' : (cents / 100).toFixed(2));

/** Mount with key={claim.id} so form state never leaks between claims. */
export function ClaimDrawer({ claim, onClose, onChanged }: { claim: PipelineClaim; onClose: () => void; onChanged: () => Promise<void> }) {
  const { t, money, date, lang } = usePayerT();
  const { toast } = useToast();
  const ref = useFocusTrap(true);
  useEscapeToClose(true, onClose);

  const [requested, setRequested] = useState(asInput(claim.requested_amount_cents));
  const [paid, setPaid] = useState(asInput(claim.paid_amount_cents));
  const [due, setDue] = useState(claim.due_date ?? '');
  const [reason, setReason] = useState<DenialReason | ''>(claim.denial_reason ?? '');
  const [disputed, setDisputed] = useState(claim.disputed);
  const [draft, setDraft] = useState(claim.appeal_draft ?? '');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState<'save' | 'draft' | 'appeal' | null>(null);

  async function run(kind: 'save' | 'draft' | 'appeal', work: () => Promise<void>) {
    setBusy(kind);
    try {
      await work();
    } catch (e) {
      toast(e instanceof Error && e.message === 'draft_unavailable' ? t('appeal.unavailable') : e instanceof Error ? e.message : t('loadError'), 'error');
    } finally {
      setBusy(null);
    }
  }

  function save() {
    const r = parseMoneyToCents(requested);
    const p = parseMoneyToCents(paid);
    if (r === undefined || p === undefined) return toast(t('drawer.badAmount'), 'error');
    void run('save', async () => {
      await saveFollowup(claim.id, { requested: r, paid: p, due: due || null, reason: reason || null, disputed });
      await onChanged();
      toast(t('drawer.saved'), 'success');
    });
  }

  const missing = missingDocs(claim);
  const open = claim.claim_status === 'denied' && !claim.appeal_submitted_at;

  async function copy() {
    try {
      await navigator.clipboard.writeText(draft);
    } catch {
      toast(t('copyFailed'), 'error');
    }
  }

  return (
    <div className="fixed inset-0 z-modal flex justify-end bg-black/40" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby="claim-drawer-title" tabIndex={-1}
        className="h-full w-full max-w-md space-y-5 overflow-y-auto border-s border-border bg-bg-secondary p-5">
        <div className="flex items-start justify-between gap-3">
          <h2 id="claim-drawer-title" className="text-base font-semibold text-text-primary">
            {claim.authorization_number ?? claim.customer_name} · {claim.payer_name}
          </h2>
          <Button type="button" variant="ghost" size="xs" iconOnly aria-label={t('drawer.close')} onClick={onClose}><X size={16} aria-hidden="true" /></Button>
        </div>
        <div className="flex items-center gap-3">
          <StageBadge stage={stageOf(claim)} />
          <span className="font-semibold tabular-nums">{money(amountOf(claim))}</span>
          <a className="ms-auto text-sm text-accent underline" href={`/dashboard/jobs?job=${claim.job_id}`}>{t('drawer.openJob')}</a>
        </div>

        {risksOf(claim).map((r) => <p key={r} className="rounded-inset bg-warning/10 p-3 text-sm text-warning">{t(`risk.${r}`)}</p>)}

        <section aria-label={t('drawer.evidence')}>
          <h3 className="mb-2 text-xs font-medium">{t('drawer.evidence')}</h3>
          <ul className="space-y-1 text-sm">
            {claim.required_docs.map((d) => (
              <li key={d} className={`flex items-center gap-2 ${hasDoc(claim, d) ? 'text-success' : 'text-danger'}`}>
                {hasDoc(claim, d) ? <Check size={14} aria-hidden="true" /> : <X size={14} aria-hidden="true" />}
                {t(`doc.${d}`)} <span className="sr-only">{t(hasDoc(claim, d) ? 'drawer.present' : 'drawer.missing')}</span>
              </li>
            ))}
          </ul>
          {!missing.length && <p className="mt-2 text-xs text-text-secondary">{t('drawer.complete')}</p>}
        </section>

        <section className="space-y-3 border-t border-border pt-4" aria-label={t('drawer.followup')}>
          <h3 className="text-xs font-medium">{t('drawer.followup')}</h3>
          <Input label={t('drawer.requested')} inputMode="decimal" value={requested} onChange={(e) => setRequested(e.target.value)} />
          {claim.claim_status === 'paid' && <Input label={t('drawer.paid')} inputMode="decimal" value={paid} onChange={(e) => setPaid(e.target.value)} />}
          <Input label={t('drawer.due')} type="date" value={due} onChange={(e) => setDue(e.target.value)} />
          {claim.claim_status === 'denied' && (
            <Select label={t('drawer.reason')} value={reason} onChange={(e) => setReason(e.target.value as DenialReason | '')}>
              <option value="">{t('reason.unset')}</option>
              {DENIAL_REASONS.map((r) => <option key={r} value={r}>{t(`reason.${r}`)}</option>)}
            </Select>
          )}
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="focus-ring h-4 w-4" checked={disputed} onChange={(e) => setDisputed(e.target.checked)} />
            {t('drawer.disputed')}
          </label>
          <Button type="button" size="sm" loading={busy === 'save'} disabled={busy !== null && busy !== 'save'} onClick={save}>{t('drawer.save')}</Button>
        </section>

        {claim.appeal_submitted_at && (
          <p className="rounded-inset bg-info/10 p-3 text-sm text-info">{t('appeal.done', { date: date(claim.appeal_submitted_at) })}</p>
        )}
        {open && (
          <section className="space-y-3 border-t border-border pt-4" aria-label={t('appeal.title')}>
            <h3 className="text-xs font-medium">{t('appeal.title')}</h3>
            <Button type="button" variant="secondary" size="sm" loading={busy === 'draft'} disabled={busy !== null && busy !== 'draft'}
              onClick={() => void run('draft', async () => setDraft(await draftAppeal(claim.id, lang)))}>
              <Sparkles size={14} aria-hidden="true" /> {draft ? t('appeal.replace') : t('appeal.draft')}
            </Button>
            <label className="block text-xs text-text-secondary">
              {t('appeal.label')}
              <textarea dir="auto" rows={10} maxLength={6000} value={draft} onChange={(e) => { setDraft(e.target.value); setConfirming(false); }}
                className="focus-ring mt-1 w-full rounded-control border border-border bg-bg-primary p-3 text-sm leading-relaxed text-text-primary" />
            </label>
            <p className="text-xs text-text-secondary">{t('appeal.note')}</p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="secondary" size="sm" disabled={!draft.trim() || busy !== null}
                onClick={() => void run('appeal', async () => { await saveAppealDraft(claim.id, draft); await onChanged(); toast(t('drawer.saved'), 'success'); })}>
                {t('appeal.save')}
              </Button>
              <Button type="button" variant="ghost" size="sm" disabled={!draft.trim()} onClick={() => void copy()}>
                <Copy size={14} aria-hidden="true" /> {t('appeal.copy')}
              </Button>
              <Button type="button" size="sm" loading={busy === 'appeal'} disabled={!draft.trim() || (busy !== null && busy !== 'appeal')}
                onClick={() => {
                  if (!confirming) return setConfirming(true); // two-step: a person confirms
                  void run('appeal', async () => { await saveAppealDraft(claim.id, draft); await markAppealSubmitted(claim.id); await onChanged(); });
                }}>
                {t(confirming ? 'appeal.confirm' : 'appeal.sent')}
              </Button>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
