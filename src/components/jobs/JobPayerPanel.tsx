import { useCallback, useEffect, useState } from 'react';
import { Building2, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import {
  CLAIM_STATUSES,
  CLAIM_STATUS_LABEL,
  canManagePayerClaims,
  formatCents,
  getJobPayerClaim,
  listPayers,
  removeJobPayerClaim,
  saveJobPayerClaim,
  validateClaimInput,
  type ClaimStatus,
  type JobPayerClaim,
  type Payer,
} from '@/lib/payerClaims';

const selectClass =
  'focus-ring w-full rounded-xl border border-border bg-bg-primary px-3 py-2 text-sm text-text-primary transition-colors focus-visible:border-accent';

interface Form {
  payerId: string;
  authorizationNumber: string;
  approvedAmount: string;
  status: ClaimStatus;
  notes: string;
}

function toForm(c: JobPayerClaim | null, payers: Payer[]): Form {
  return {
    payerId: c?.payer_id ?? (payers.length === 1 ? payers[0].id : ''),
    authorizationNumber: c?.authorization_number ?? '',
    approvedAmount: c?.approved_amount_cents == null ? '' : (c.approved_amount_cents / 100).toFixed(2),
    status: c?.claim_status ?? 'pending',
    notes: c?.notes ?? '',
  };
}

export function JobPayerPanel({ job }: { job: { id: string } }) {
  const { isOwner, permissions } = useAuth();
  const { toast } = useToast();
  const allowed = canManagePayerClaims(isOwner, permissions);
  const [loading, setLoading] = useState(true);
  const [payers, setPayers] = useState<Payer[]>([]);
  const [claim, setClaim] = useState<JobPayerClaim | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const [p, c] = await Promise.all([listPayers(), getJobPayerClaim(job.id)]);
      setPayers(p);
      setClaim(c);
      setForm(c ? toForm(c, p) : null);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not load payer details.', 'error');
    } finally {
      setLoading(false);
    }
  }, [job.id, toast]);

  useEffect(() => {
    if (allowed) void load();
    else setLoading(false);
  }, [allowed, load]);

  if (!allowed) return null;
  if (loading) {
    return (
      <p className="flex items-center gap-2 py-2 text-sm text-text-secondary" role="status">
        <Loader2 size={14} className="animate-spin" aria-hidden="true" /> Loading payer…
      </p>
    );
  }

  const activePayers = payers.filter((p) => p.is_active || p.id === claim?.payer_id);
  const problem = form ? validateClaimInput(form) : null;

  async function save() {
    if (!form || problem) return;
    setSaving(true);
    try {
      const saved = await saveJobPayerClaim({ jobId: job.id, ...form });
      setClaim(saved);
      setForm(toForm(saved, payers));
      toast('Payer claim saved', 'success');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not save.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!window.confirm('Remove the payer from this job? It goes back to being paid by the customer.')) return;
    try {
      await removeJobPayerClaim(job.id);
      setClaim(null);
      setForm(null);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not remove.', 'error');
    }
  }

  return (
    <details className="rounded-lg border border-border bg-bg-primary p-3" open={!!claim}>
      <summary className="flex cursor-pointer items-center gap-2 text-sm font-medium text-text-primary">
        <Building2 className="h-4 w-4" aria-hidden="true" /> Payer (home warranty)
        <span className="ml-auto text-xs font-normal text-text-secondary">
          {claim ? `${CLAIM_STATUS_LABEL[claim.claim_status]}${claim.approved_amount_cents != null ? ` · ${formatCents(claim.approved_amount_cents)}` : ''}` : 'Customer pays'}
        </span>
      </summary>

      <div className="mt-3 space-y-3">
        {!form ? (
          activePayers.length === 0 ? (
            <p className="text-sm text-text-secondary">
              Add a payer first on the <a className="text-accent underline" href="/dashboard/payer-claims">Payer Claims</a> page.
            </p>
          ) : (
            <Button type="button" variant="secondary" size="sm" onClick={() => setForm(toForm(null, activePayers))}>
              Bill a home-warranty company
            </Button>
          )
        ) : (
          <>
            <label className="block text-xs text-text-secondary">
              Payer
              <select className={`${selectClass} mt-1`} value={form.payerId} onChange={(e) => setForm({ ...form, payerId: e.target.value })}>
                <option value="">Choose a payer…</option>
                {activePayers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <Input label="Authorization number" value={form.authorizationNumber} maxLength={60} onChange={(e) => setForm({ ...form, authorizationNumber: e.target.value })} />
              <Input label="Approved amount" inputMode="decimal" placeholder="0.00" value={form.approvedAmount} onChange={(e) => setForm({ ...form, approvedAmount: e.target.value })} />
            </div>
            <label className="block text-xs text-text-secondary">
              Claim status
              <select className={`${selectClass} mt-1`} value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as ClaimStatus })}>
                {CLAIM_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {CLAIM_STATUS_LABEL[s]}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-xs text-text-secondary">
              Notes
              <textarea className={`${selectClass} mt-1`} rows={2} maxLength={1000} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            </label>
            {problem && form.payerId && (
              <p className="text-sm text-danger" role="alert">
                {problem}
              </p>
            )}
            <div className="flex gap-2">
              <Button type="button" loading={saving} disabled={!!problem} disabledReason={problem ?? undefined} onClick={() => void save()}>
                Save
              </Button>
              {claim && (
                <Button type="button" variant="ghost" onClick={() => void remove()}>
                  Remove payer
                </Button>
              )}
              {!claim && (
                <Button type="button" variant="ghost" onClick={() => setForm(null)}>
                  Cancel
                </Button>
              )}
            </div>
          </>
        )}
      </div>
    </details>
  );
}
