import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Input, Textarea } from '@/components/ui/Input';
import { Section, SelectField } from '@/components/vehicles/shared';
import { useToast } from '@/contexts/ToastContext';
import { createInsight, updateInsight } from '@/lib/researchInsightsApi';
import {
  CONFIDENCES, CONFIDENCE_LABEL, DECISIONS, DECISION_LABEL, EMPTY_INSIGHT_FORM, EVIDENCE_LABEL, EVIDENCE_TYPES, HYPOTHESIS_OUTCOMES, INSIGHT_KINDS,
  INSIGHT_STATUSES, KIND_LABEL, OUTCOME_LABEL, SEVERITIES, SEVERITY_LABEL, SOURCE_LABEL, SOURCE_TYPES, STATUS_LABEL,
  findPrivacyHints, insightToForm, parseInsightForm,
  type FieldErrors, type InsightFormValues, type ResearchInsight,
} from '@/lib/researchInsights';

interface Props {
  /** null = record a new insight. */
  insight: ResearchInsight | null;
  onSaved: () => void;
  onCancel: () => void;
}

export function ResearchInsightFormPanel({ insight, onSaved, onCancel }: Props) {
  const { toast } = useToast();
  const [form, setForm] = useState<InsightFormValues>(() => (insight ? insightToForm(insight) : EMPTY_INSIGHT_FORM));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [saving, setSaving] = useState(false);

  const set = <K extends keyof InsightFormValues>(k: K, v: InsightFormValues[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
    if (errors[k]) setErrors((prev) => ({ ...prev, [k]: '' }));
  };

  const hints = useMemo(() => findPrivacyHints(form), [form]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const parsed = parseInsightForm(form);
    if (!parsed.ok) { setErrors(parsed.errors); return; }
    setSaving(true);
    try {
      if (insight) {
        await updateInsight(insight.id, parsed.value);
        toast('Insight updated.', 'success');
      } else {
        await createInsight(parsed.value);
        toast('Insight recorded.', 'success');
      }
      onSaved();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not save the insight.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const isFinding = form.kind === 'finding';

  return (
    <Section title={insight ? 'Edit insight' : 'Record an insight'}>
      <form onSubmit={submit} noValidate className="space-y-5">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <SelectField label="Kind" value={form.kind} onChange={(e) => set('kind', e.target.value as InsightFormValues['kind'])}>
            {INSIGHT_KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
          </SelectField>
          <SelectField label="Status" value={form.status} onChange={(e) => set('status', e.target.value as InsightFormValues['status'])}>
            {INSIGHT_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
          </SelectField>
        </div>
        <p className="-mt-2 text-xs text-text-secondary">{isFinding ? 'A finding was seen or heard in a session. It must name its source.' : 'A hypothesis comes from analytics, code or opinion. It is not a finding until someone observes it.'}</p>

        <Input label="Title" required value={form.title} onChange={(e) => set('title', e.target.value)} error={errors.title || undefined} maxLength={160} />
        <Textarea label="What we learned" required rows={3} maxLength={2000} value={form.summary} onChange={(e) => set('summary', e.target.value)} error={errors.summary || undefined} helperText="Neutral and specific. One idea per insight." />
        <Textarea label="Evidence" rows={2} maxLength={2000} value={form.evidence} onChange={(e) => set('evidence', e.target.value)} error={errors.evidence || undefined} helperText="What actually happened, facts only. No names, emails or phone numbers." />

        <fieldset className="space-y-4 rounded-xl border border-border p-4">
          <legend className="px-1 text-sm font-semibold text-text-primary">Source</legend>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <SelectField label="Source type" value={form.source_type} onChange={(e) => set('source_type', e.target.value as InsightFormValues['source_type'])}>
              {SOURCE_TYPES.map((s) => <option key={s} value={s}>{SOURCE_LABEL[s]}</option>)}
            </SelectField>
            <Input label="Source reference" required={isFinding} value={form.source_ref} onChange={(e) => set('source_ref', e.target.value)} error={errors.source_ref || undefined} maxLength={200} helperText="Session or study ID, e.g. S03." />
            <SelectField label="Evidence type" value={form.evidence_type} onChange={(e) => set('evidence_type', e.target.value as InsightFormValues['evidence_type'])}>
              {EVIDENCE_TYPES.map((t) => <option key={t} value={t}>{EVIDENCE_LABEL[t]}</option>)}
            </SelectField>
          </div>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <Input label="Seen in" inputMode="numeric" value={form.observed_in} onChange={(e) => set('observed_in', e.target.value)} error={errors.observed_in || undefined} helperText="sessions" />
            <Input label="Out of" inputMode="numeric" value={form.of_sessions} onChange={(e) => set('of_sessions', e.target.value)} error={errors.of_sessions || undefined} helperText="sessions run" />
            <SelectField label="Severity" value={form.severity} onChange={(e) => set('severity', e.target.value as InsightFormValues['severity'])}>
              <option value="">Not rated</option>
              {SEVERITIES.map((s) => <option key={s} value={s}>{SEVERITY_LABEL[s]}</option>)}
            </SelectField>
            <SelectField label="Confidence" value={form.confidence} onChange={(e) => set('confidence', e.target.value as InsightFormValues['confidence'])} error={errors.confidence || undefined}>
              {CONFIDENCES.map((c) => <option key={c} value={c}>{CONFIDENCE_LABEL[c]}</option>)}
            </SelectField>
          </div>
        </fieldset>

        <fieldset className="space-y-4 rounded-xl border border-border p-4">
          <legend className="px-1 text-sm font-semibold text-text-primary">Quote (optional)</legend>
          <Textarea label="Verbatim quote" rows={2} maxLength={500} value={form.quote} onChange={(e) => set('quote', e.target.value)} error={errors.quote || undefined} />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input label="Participant" value={form.participant_ref} onChange={(e) => set('participant_ref', e.target.value)} error={errors.participant_ref || undefined} placeholder="P07" maxLength={5} helperText="A pseudonym, never a name." />
            <div className="self-end">
              <Checkbox label="Participant consent for this quote is on file" checked={form.participant_consent_recorded} onChange={(e) => set('participant_consent_recorded', e.target.checked)} />
            </div>
          </div>
        </fieldset>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input label="Tags" value={form.tags} onChange={(e) => set('tags', e.target.value)} error={errors.tags || undefined} autoCapitalize="none" spellCheck={false} helperText="Comma-separated. Reuse existing tags before inventing new ones." />
          <Input label="Feature areas" value={form.feature_areas} onChange={(e) => set('feature_areas', e.target.value)} error={errors.feature_areas || undefined} autoCapitalize="none" spellCheck={false} helperText="Product areas this affects, comma-separated." />
        </div>

        <fieldset className="space-y-4 rounded-xl border border-border p-4">
          <legend className="px-1 text-sm font-semibold text-text-primary">Decision</legend>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <SelectField label="Decision" value={form.decision} onChange={(e) => set('decision', e.target.value as InsightFormValues['decision'])} error={errors.decision || undefined}>
              <option value="">Not decided</option>
              {DECISIONS.map((d) => <option key={d} value={d}>{DECISION_LABEL[d]}</option>)}
            </SelectField>
            {!isFinding && (
              <SelectField label="Hypothesis outcome" value={form.hypothesis_outcome} onChange={(e) => set('hypothesis_outcome', e.target.value as InsightFormValues['hypothesis_outcome'])}>
                {HYPOTHESIS_OUTCOMES.map((o) => <option key={o} value={o}>{OUTCOME_LABEL[o]}</option>)}
              </SelectField>
            )}
          </div>
          <Textarea label="Reason" rows={2} maxLength={500} value={form.decision_reason} onChange={(e) => set('decision_reason', e.target.value)} error={errors.decision_reason || undefined} helperText="Required for “Won’t do”." />
        </fieldset>

        {hints.length > 0 && (
          <ul role="status" className="space-y-1 rounded-xl border border-warning/30 bg-warning/10 px-4 py-3 text-sm text-text-primary">
            {hints.map((h) => <li key={h}>{h}</li>)}
          </ul>
        )}

        <div className="flex justify-end gap-3">
          <Button type="button" variant="ghost" size="sm" onClick={onCancel} disabled={saving}>Cancel</Button>
          <Button type="submit" size="sm" disabled={saving}>{saving ? 'Saving…' : insight ? 'Save changes' : 'Record insight'}</Button>
        </div>
      </form>
    </Section>
  );
}
