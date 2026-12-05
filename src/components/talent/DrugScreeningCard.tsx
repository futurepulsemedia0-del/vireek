import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Skeleton } from '@/components/Skeleton';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { localIsoDate } from '@/lib/hrOnboarding';
import {
  DRUG_SCREENING_LABELS,
  DRUG_SCREENING_STATUSES,
  MAX_FORM_REF_LENGTH,
  canRecordScreening,
  describeDrugScreeningError,
  hasScreeningErrors,
  validateScreening,
  type DrugScreening,
  type DrugScreeningStatus,
  type ScreeningErrors,
} from '@/lib/drugScreening';
import { getDrugScreening, setDrugScreening } from '@/lib/drugScreeningApi';

const selectClass = 'focus-ring w-full rounded-xl border border-border bg-bg-secondary px-3.5 py-3 text-sm text-text-primary focus-visible:border-accent';

/**
 * Optional drug-screening step. Owner only; renders nothing for anyone else. Records a status and a consent date,
 * never a result. It is not part of the hire checklist and does not allow or block a hire.
 * TODO(counsel): approve the wording below (timing, consent, retention) before launch.
 */
export function DrugScreeningCard({ applicationId, applicationStatus }: { applicationId: string; applicationStatus: string }) {
  const { isOwner } = useAuth();
  const { toast } = useToast();
  const [record, setRecord] = useState<DrugScreening | null>(null);
  const [failed, setFailed] = useState(false);
  const [status, setStatus] = useState<DrugScreeningStatus>('not_required');
  const [consentOn, setConsentOn] = useState('');
  const [formRef, setFormRef] = useState('');
  const [errors, setErrors] = useState<ScreeningErrors>({});
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await getDrugScreening(applicationId);
      setRecord(r);
      setStatus(r.status);
      setConsentOn(r.consentOn ?? '');
      setFormRef(r.consentFormRef ?? '');
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [applicationId]);

  useEffect(() => {
    setRecord(null);
    if (isOwner) void load();
  }, [isOwner, load]);

  if (!isOwner) return null;
  if (failed && !record) {
    return (
      <p role="alert" className="text-sm text-danger">
        Could not load the drug-screening status.{' '}
        <button type="button" className="focus-ring rounded font-semibold underline" onClick={() => void load()}>
          Retry
        </button>
      </p>
    );
  }
  if (!record) return <Skeleton className="h-24 w-full rounded-xl" />;

  const eligible = canRecordScreening(applicationStatus);
  // Before an offer there is nothing to show unless a record already exists.
  if (!eligible && record.status === 'not_required') return null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const found = validateScreening({ status, consentOn, consentFormRef: formRef }, { applicationStatus, existingConsentOn: record.consentOn, today: localIsoDate() });
    setErrors(found);
    if (hasScreeningErrors(found)) return;
    setSaving(true);
    try {
      const saved = await setDrugScreening(applicationId, status, consentOn, formRef);
      setRecord(saved);
      toast('Screening status saved', 'success');
    } catch (err) {
      toast(describeDrugScreeningError(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section aria-labelledby="ap-drug" className="space-y-3">
      <h3 id="ap-drug" className="text-sm font-semibold text-text-primary">
        Drug screening <span className="font-normal text-text-secondary">(optional)</span>
      </h3>
      <p className="text-xs leading-relaxed text-text-secondary">
        Record only the status and the date the candidate consented. Do not enter results, substances, lab names or documents here; those stay with the provider. This is visible to the account owner only and
        does not allow or block a hire. Rules vary by location, so check with your advisor before using it.
      </p>
      {!eligible ? (
        <p className="text-sm text-text-primary">
          Status on file: <span className="font-medium">{DRUG_SCREENING_LABELS[record.status]}</span>. Changes are only possible during an open offer or after hire.
        </p>
      ) : (
        <form onSubmit={submit} noValidate className="space-y-3 rounded-xl border border-border p-4">
          <div>
            <label htmlFor="ds-status" className="mb-1.5 block text-sm font-medium text-text-primary">
              Status
            </label>
            <select id="ds-status" className={selectClass} value={status} onChange={(e) => setStatus(e.target.value as DrugScreeningStatus)} aria-invalid={!!errors.status}>
              {DRUG_SCREENING_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {DRUG_SCREENING_LABELS[s]}
                </option>
              ))}
            </select>
            {errors.status && (
              <p role="alert" className="mt-1.5 text-xs text-danger">
                {errors.status}
              </p>
            )}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label="Consent given on" type="date" value={consentOn} error={errors.consentOn} onChange={(e) => setConsentOn(e.target.value)} />
            <Input
              label="Consent form reference (optional)"
              value={formRef}
              maxLength={MAX_FORM_REF_LENGTH}
              error={errors.consentFormRef}
              helperText="For example a version label. No personal details."
              onChange={(e) => setFormRef(e.target.value)}
            />
          </div>
          <div className="flex justify-end">
            <Button type="submit" loading={saving} loadingLabel="Saving">
              Save status
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}
