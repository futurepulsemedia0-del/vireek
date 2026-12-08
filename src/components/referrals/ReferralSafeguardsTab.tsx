import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { Loader2, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input, Textarea } from '@/components/ui/Input';
import { EmptyState } from '@/components/EmptyState';
import { useToast } from '@/contexts/ToastContext';
import { useEscapeToClose, useFocusTrap } from '@/lib/a11y/focusTrap';
import {
  DEFAULT_FRAUD_SETTINGS,
  PAYOUT_METHOD_LABELS,
  describeHoldReasons,
  formatReward,
  needsReview,
  referrerLabel,
  settingsFromForm,
  settingsToForm,
  validateFraudSettings,
  type ConversionDetail,
  type FraudSettingsErrors,
  type FraudSettingsForm,
} from '@/lib/referrals';
import { fetchFraudSettings, resolveHold, saveFraudSettings } from '@/lib/referralsApi';

interface Props {
  ownerId: string;
  conversions: ConversionDetail[];
  /** Reload the page data after a review decision. */
  onChanged: () => void;
}

const card = 'rounded-2xl border border-border bg-bg-secondary p-4 sm:p-5';

function formatDate(iso: string | null): string {
  return iso ? new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '';
}

function ReviewDialog({
  action,
  note,
  busy,
  onNote,
  onCancel,
  onConfirm,
}: {
  action: 'release' | 'reject';
  note: string;
  busy: boolean;
  onNote: (v: string) => void;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const titleId = useId();
  const ref = useFocusTrap(true);
  const close = useCallback(() => {
    if (!busy) onCancel();
  }, [busy, onCancel]);
  useEscapeToClose(true, close);
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-overlay/50 sm:items-center sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby={titleId} className="w-full max-w-md space-y-4 rounded-t-2xl border border-border bg-bg-primary p-5 sm:rounded-2xl">
        <h3 id={titleId} className="text-base font-semibold text-text-primary">
          {action === 'release' ? 'Release this reward?' : 'Mark as not eligible?'}
        </h3>
        <p className="text-sm text-text-secondary">
          {action === 'release'
            ? 'It moves to Payouts, ready to pay.'
            : 'It will not be paid, and the customer sees it as not eligible. This cannot be undone.'}
        </p>
        <Textarea label="Note (optional)" value={note} maxLength={500} onChange={(e) => onNote(e.target.value)} rows={3} />
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={close} disabled={busy}>Cancel</Button>
          <Button onClick={onConfirm} disabled={busy}>
            {busy && <Loader2 size={16} className="animate-spin" aria-hidden="true" />} {action === 'release' ? 'Release' : 'Confirm'}
          </Button>
        </div>
      </div>
    </div>
  );
}

export function ReferralSafeguardsTab({ ownerId, conversions, onChanged }: Props) {
  const { toast } = useToast();
  const [form, setForm] = useState<FraudSettingsForm>(settingsToForm(DEFAULT_FRAUD_SETTINGS));
  const [errors, setErrors] = useState<FraudSettingsErrors>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [reviewing, setReviewing] = useState<{ c: ConversionDetail; action: 'release' | 'reject' } | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchFraudSettings(ownerId)
      .then((s) => {
        if (!cancelled) setForm(settingsToForm(s));
      })
      .catch((e: unknown) => {
        if (!cancelled) setLoadError(e instanceof Error ? e.message : 'Could not load the safeguards.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [ownerId]);

  const queue = useMemo(() => conversions.filter(needsReview), [conversions]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs = validateFraudSettings(form);
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;
    setSaving(true);
    try {
      await saveFraudSettings(ownerId, settingsFromForm(form));
      toast('Safeguards saved. They apply to referrals that convert from now on.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not save the safeguards.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const decide = async () => {
    if (!reviewing) return;
    setBusy(true);
    try {
      await resolveHold(reviewing.c.id, reviewing.action, note);
      toast(reviewing.action === 'release' ? 'Released. It can now be paid.' : 'Marked as not eligible.', 'success');
      setReviewing(null);
      setNote('');
      onChanged();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not save the review.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <form onSubmit={(e) => void save(e)} noValidate className={`${card} space-y-4`}>
        <div>
          <h2 className="text-base font-semibold text-text-primary">Reward limits</h2>
          <p className="mt-1 text-sm text-text-secondary">
            A referral that goes over a limit is held for your review. It is never deleted, and nothing is paid until you release it.
            Referrals where the referrer and the new customer share a phone number or e-mail are always held.
          </p>
        </div>
        {loadError && <p role="alert" className="text-sm text-danger">{loadError}</p>}
        <label className="flex items-center gap-2 text-sm text-text-primary">
          <input
            type="checkbox"
            checked={form.enabled}
            onChange={(e) => setForm({ ...form, enabled: e.target.checked })}
            disabled={loading}
            className="h-4 w-4 accent-accent"
          />
          Hold referrals that go over the limits below
        </label>
        <div className="grid gap-4 sm:grid-cols-3">
          <Input
            label="Rewards per person, last 30 days"
            inputMode="numeric"
            value={form.max30d}
            onChange={(e) => setForm({ ...form, max30d: e.target.value })}
            error={errors.max30d}
            disabled={loading || !form.enabled}
          />
          <Input
            label="Rewards per person, all time"
            inputMode="numeric"
            value={form.maxTotal}
            onChange={(e) => setForm({ ...form, maxTotal: e.target.value })}
            error={errors.maxTotal}
            disabled={loading || !form.enabled}
          />
          <Input
            label="Monthly reward budget"
            inputMode="decimal"
            value={form.monthlyBudget}
            onChange={(e) => setForm({ ...form, monthlyBudget: e.target.value })}
            error={errors.monthlyBudget}
            helperText="Leave empty for no cap."
            endAdornment="$"
            disabled={loading || !form.enabled}
          />
        </div>
        <Button type="submit" disabled={loading || saving}>
          {saving ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <ShieldCheck size={16} aria-hidden="true" />} Save limits
        </Button>
      </form>

      <section aria-labelledby="ref-hold-title" className={card}>
        <h2 id="ref-hold-title" className="text-base font-semibold text-text-primary">
          Waiting for your review{queue.length > 0 ? ` (${queue.length})` : ''}
        </h2>
        {queue.length === 0 ? (
          <div className="mt-3">
            <EmptyState icon={ShieldCheck} title="Nothing to review" description="Held referrals show up here with the reason." />
          </div>
        ) : (
          <ul className="mt-3 divide-y divide-border">
            {queue.map((c) => (
              <li key={c.id} className="flex flex-col gap-3 py-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 space-y-1">
                  <p className="text-sm font-medium text-text-primary">
                    {referrerLabel(c)} referred {c.referred_name ?? 'a new customer'}
                  </p>
                  <p className="text-xs text-text-secondary">
                    {c.reward_type && c.reward_value !== null ? formatReward(c.reward_type, c.reward_value) : 'No reward set'} · converted {formatDate(c.converted_at)}
                    {c.payout_method ? ` · ${PAYOUT_METHOD_LABELS[c.payout_method]}` : ''}
                  </p>
                  <ul className="list-disc pl-4 text-xs text-text-primary">
                    {describeHoldReasons(c.hold_reasons).map((r) => (
                      <li key={r}>{r}</li>
                    ))}
                  </ul>
                </div>
                <div className="flex shrink-0 gap-2">
                  <Button size="sm" variant="secondary" onClick={() => { setNote(''); setReviewing({ c, action: 'reject' }); }}>Not eligible</Button>
                  <Button size="sm" onClick={() => { setNote(''); setReviewing({ c, action: 'release' }); }}>Release</Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {reviewing && (
        <ReviewDialog
          action={reviewing.action}
          note={note}
          busy={busy}
          onNote={setNote}
          onCancel={() => setReviewing(null)}
          onConfirm={() => void decide()}
        />
      )}
    </div>
  );
}
