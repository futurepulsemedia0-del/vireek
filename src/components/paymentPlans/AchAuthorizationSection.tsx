/** Bank-debit authorization evidence + revocation for one payment plan. Renders nothing when the plan never used a bank account. */

import { useCallback, useEffect, useState } from 'react';
import { Landmark, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { useToast } from '@/contexts/ToastContext';
import { TONE_CLASS } from '@/lib/paymentPlans';
import {
  ACH_STATUS_META, REVOKED_BY_LABEL, STAFF_CHANNELS, copyWarning, currentAuthorization, fetchAchAuthorizations, revokePlanAchAuthorization,
  type AchAuthorizationRow, type StaffRevocationChannel,
} from '@/lib/achAuthorization';

export function AchAuthorizationSection({ planId, ownerId, planStatus, onChanged }: { planId: string; ownerId: string; planStatus: string; onChanged: () => void }) {
  const { toast } = useToast();
  const [rows, setRows] = useState<AchAuthorizationRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [channel, setChannel] = useState<StaffRevocationChannel>('phone');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try { setRows(await fetchAchAuthorizations(ownerId, planId)); setFailed(false); } catch { setFailed(true); }
  }, [ownerId, planId]);
  useEffect(() => { void load(); }, [load]);

  if (failed) return <p role="status" className="text-xs text-text-secondary">Bank authorization details could not be loaded.</p>;
  if (!rows || rows.length === 0) return null;

  const current = currentAuthorization(rows);
  if (!current) return null;
  const meta = ACH_STATUS_META[current.status];
  const warn = copyWarning(current);
  const live = current.status === 'active' || current.status === 'pending';
  const bank = current.account_last4 ? `${current.bank_name ? `${current.bank_name} ` : ''}ending ${current.account_last4}` : 'Bank account not linked yet';

  const revoke = async () => {
    setBusy(true);
    try {
      await revokePlanAchAuthorization(planId, channel, note);
      toast('Authorization revoked — no further bank debits will be attempted', 'success');
      setConfirming(false); setNote('');
      await load(); onChanged();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not revoke the authorization.', 'error');
    } finally { setBusy(false); }
  };

  return (
    <section aria-label="Bank debit authorization" className="rounded-2xl border border-border bg-bg-secondary p-4">
      <div className="flex items-start justify-between gap-3">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-text-primary"><Landmark className="h-4 w-4" aria-hidden="true" /> Bank debit authorization</h3>
        <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold ${TONE_CLASS[meta.tone]}`}>{meta.label}</span>
      </div>
      <dl className="mt-3 grid grid-cols-1 gap-x-4 gap-y-1 text-xs sm:grid-cols-2">
        <div><dt className="text-text-secondary">Account</dt><dd className="text-text-primary">{bank}</dd></div>
        <div><dt className="text-text-secondary">Type</dt><dd className="text-text-primary">{current.authorization_type === 'recurring' ? 'Recurring debits' : 'One-time debit'}</dd></div>
        <div><dt className="text-text-secondary">Agreed</dt><dd className="text-text-primary">{new Date(current.consented_at).toLocaleString()}</dd></div>
        <div><dt className="text-text-secondary">Wording version</dt><dd className="text-text-primary">{current.text_version}</dd></div>
        <div><dt className="text-text-secondary">IP address</dt><dd className="text-text-primary">{current.consent_ip ?? 'Not captured'}</dd></div>
        <div><dt className="text-text-secondary">Copy sent to customer</dt><dd className="text-text-primary">{current.copy_sent_at ? `${new Date(current.copy_sent_at).toLocaleString()} (${current.copy_channel === 'email_sms' ? 'email + text' : current.copy_channel})` : 'Not delivered'}</dd></div>
        {current.revoked_at && <div className="sm:col-span-2"><dt className="text-text-secondary">Revoked</dt><dd className="text-text-primary">{new Date(current.revoked_at).toLocaleString()} by {current.revoked_by ? REVOKED_BY_LABEL[current.revoked_by] : 'unknown'}</dd></div>}
      </dl>
      {warn && <p role="status" className="mt-2 text-xs text-warning">{warn}</p>}
      <details className="mt-3 text-xs">
        <summary className="focus-ring cursor-pointer rounded text-text-secondary">Exact text the customer agreed to</summary>
        <p className="mt-2 whitespace-pre-line leading-relaxed text-text-secondary">{current.text_body}</p>
        <p className="mt-1 break-all text-[11px] text-text-secondary">SHA-256: {current.text_sha256}</p>
      </details>
      {live && planStatus !== 'canceled' && planStatus !== 'completed' && (
        <div className="mt-3">
          {!open ? (
            <Button size="sm" variant="ghost" className="text-danger" onClick={() => setOpen(true)}>Record a revocation request</Button>
          ) : (
            <div className="space-y-2 rounded-xl border border-border bg-bg-primary p-3">
              <label className="block text-xs font-medium text-text-primary" htmlFor="ach-revoke-channel">How did the customer ask?</label>
              <select id="ach-revoke-channel" value={channel} onChange={(e) => setChannel(e.target.value as StaffRevocationChannel)} className="focus-ring min-h-11 w-full rounded-lg border border-border bg-bg-primary px-3 text-sm">
                {STAFF_CHANNELS.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
              </select>
              <label className="block text-xs font-medium text-text-primary" htmlFor="ach-revoke-note">Note (optional)</label>
              <textarea id="ach-revoke-note" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} rows={2} className="focus-ring w-full rounded-lg border border-border bg-bg-primary px-3 py-2 text-sm" />
              <div className="flex flex-wrap gap-2">
                <Button size="sm" disabled={busy} onClick={() => setConfirming(true)}>{busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null} Revoke authorization</Button>
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => setOpen(false)}>Cancel</Button>
              </div>
            </div>
          )}
        </div>
      )}
      <ConfirmDialog open={confirming} title="Revoke this bank debit authorization?"
        description="Future bank debits stop immediately and the saved bank account is removed from the plan. A debit already in progress may still complete. The customer will need to authorize again to resume bank payments."
        confirmLabel="Revoke" onConfirm={revoke} onCancel={() => setConfirming(false)} />
    </section>
  );
}
