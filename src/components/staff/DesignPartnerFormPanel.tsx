import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Input, Textarea } from '@/components/ui/Input';
import { Section, SelectField } from '@/components/vehicles/shared';
import { StaffTenantPicker } from '@/components/staff/StaffTenantPicker';
import { useToast } from '@/contexts/ToastContext';
import { createPartner, updatePartner } from '@/lib/designPartnersApi';
import {
  AGREEMENT_LABEL, AGREEMENT_STATUSES, CADENCE_LABEL, DESIGN_PARTNER_STATUSES, EMPTY_PARTNER_FORM, FEEDBACK_CADENCES, STATUS_LABEL,
  nextDueFrom, parseDesignPartnerForm, partnerLabel, partnerToForm, statusChangeWarning, todayIso,
  type DesignPartner, type DesignPartnerFormValues, type FieldErrors,
} from '@/lib/designPartners';
import { tenantLabel, type TenantHit } from '@/lib/featureFlags';

interface Props {
  /** null = register a new partner. */
  partner: DesignPartner | null;
  onSaved: () => void;
  onCancel: () => void;
}

export function DesignPartnerFormPanel({ partner, onSaved, onCancel }: Props) {
  const { toast } = useToast();
  const [form, setForm] = useState<DesignPartnerFormValues>(() => (partner ? partnerToForm(partner) : EMPTY_PARTNER_FORM));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [saving, setSaving] = useState(false);
  const [picked, setPicked] = useState<TenantHit | null>(null);

  const linked = partner?.tenant_id != null;

  const set = <K extends keyof DesignPartnerFormValues>(k: K, v: DesignPartnerFormValues[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
    if (errors[k]) setErrors((prev) => ({ ...prev, [k]: '' }));
  };

  const warning = partner ? statusChangeWarning(partner.status, form.status, partner.flag_grants) : null;
  const suggestion = nextDueFrom(form.feedback_cadence, form.last_feedback_on.trim() || todayIso());

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const parsed = parseDesignPartnerForm(form);
    if (!parsed.ok) { setErrors(parsed.errors); return; }
    setSaving(true);
    try {
      if (partner) {
        await updatePartner(partner.id, parsed.value, linked);
        toast('Partner updated.', 'success');
      } else {
        await createPartner(parsed.value);
        toast('Partner registered.', 'success');
      }
      onSaved();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not save the partner.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Section title={partner ? `Edit partner: ${partnerLabel(partner)}` : 'Register a design partner'}>
      <form onSubmit={submit} noValidate className="space-y-5">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input
            label="Label"
            required
            value={form.display_name}
            onChange={(e) => set('display_name', e.target.value)}
            error={errors.display_name || undefined}
            maxLength={120}
            helperText="A business label. Never a person’s name or an email address."
          />
          <SelectField label="Status" value={form.status} onChange={(e) => set('status', e.target.value as DesignPartnerFormValues['status'])} error={errors.status || undefined}>
            {DESIGN_PARTNER_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
          </SelectField>
        </div>
        {warning && <p role="status" className="rounded-xl border border-warning/30 bg-warning/10 px-4 py-3 text-sm text-text-primary">{warning}</p>}

        {linked ? (
          <p className="text-sm text-text-secondary">
            Linked account: <span className="font-medium text-text-primary">{partner?.company_name ?? partner?.tenant_email ?? 'Account'}</span>
            {partner?.tenant_email && partner.company_name ? ` · ${partner.tenant_email}` : ''} (cannot be changed)
          </p>
        ) : (
          <StaffTenantPicker
            picked={picked}
            onPick={(t) => { setPicked(t); set('tenant_id', t.id); }}
            onClear={() => { setPicked(null); set('tenant_id', ''); }}
            label="Customer account"
            required={form.status === 'active'}
            error={errors.tenant_id || undefined}
            helperText="Optional while the partner is a prospect. Required before they can be active or receive flags."
          />
        )}
        {picked && !linked && <p className="text-xs text-text-secondary">Linking {tenantLabel(picked)}. Once saved, the account cannot be changed.</p>}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input label="Segment" value={form.segment} onChange={(e) => set('segment', e.target.value)} error={errors.segment || undefined} maxLength={60} helperText="For example a trade or company size." />
          <Input label="Focus areas" value={form.focus_areas} onChange={(e) => set('focus_areas', e.target.value)} error={errors.focus_areas || undefined} autoCapitalize="none" spellCheck={false} helperText="Comma-separated product areas, e.g. dispatch, invoicing." />
        </div>

        <fieldset className="space-y-4 rounded-xl border border-border p-4">
          <legend className="px-1 text-sm font-semibold text-text-primary">Feedback</legend>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <SelectField label="Cadence" value={form.feedback_cadence} onChange={(e) => set('feedback_cadence', e.target.value as DesignPartnerFormValues['feedback_cadence'])}>
              {FEEDBACK_CADENCES.map((c) => <option key={c} value={c}>{CADENCE_LABEL[c]}</option>)}
            </SelectField>
            <Input label="Last feedback" type="date" value={form.last_feedback_on} onChange={(e) => set('last_feedback_on', e.target.value)} error={errors.last_feedback_on || undefined} />
            <Input label="Next feedback due" type="date" value={form.next_feedback_due_on} onChange={(e) => set('next_feedback_due_on', e.target.value)} error={errors.next_feedback_due_on || undefined} />
          </div>
          <div>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={!suggestion}
              disabledReason="Ad-hoc partners have no schedule to suggest."
              onClick={() => { if (suggestion) set('next_feedback_due_on', suggestion); }}
            >
              {suggestion ? `Suggest ${suggestion} from the cadence` : 'Suggest from the cadence'}
            </Button>
          </div>
        </fieldset>

        <fieldset className="space-y-4 rounded-xl border border-border p-4">
          <legend className="px-1 text-sm font-semibold text-text-primary">Agreement</legend>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <SelectField label="Agreement status" value={form.agreement_status} onChange={(e) => set('agreement_status', e.target.value as DesignPartnerFormValues['agreement_status'])} error={errors.agreement_status || undefined}>
              {AGREEMENT_STATUSES.map((s) => <option key={s} value={s}>{AGREEMENT_LABEL[s]}</option>)}
            </SelectField>
            <Input label="Where it is stored" value={form.agreement_ref} onChange={(e) => set('agreement_ref', e.target.value)} error={errors.agreement_ref || undefined} maxLength={500} helperText="A pointer (folder or ticket), never the agreement text." />
          </div>
        </fieldset>

        <Textarea label="Internal notes" rows={3} maxLength={2000} value={form.notes} onChange={(e) => set('notes', e.target.value)} error={errors.notes || undefined} helperText="No personal data. Notes are not copied into the history." />

        <div className="flex justify-end gap-3">
          <Button type="button" variant="ghost" size="sm" onClick={onCancel} disabled={saving}>Cancel</Button>
          <Button type="submit" size="sm" disabled={saving}>{saving ? 'Saving…' : partner ? 'Save changes' : 'Register partner'}</Button>
        </div>
      </form>
    </Section>
  );
}
