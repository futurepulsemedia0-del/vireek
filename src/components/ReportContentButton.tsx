// "Report" control for user-generated content (DSA Art. 16 notice). Works for signed-out visitors: the notice
// does not require an account. Server rules: supabase/migrations/20290312000100_dsa_notice_and_action.sql.
import { useId, useState } from 'react';
import { Flag } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Input, Textarea } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { useDsaReportT } from '@/i18n/dsaReportNamespace';
import { LIMITS, REPORT_REASONS, contentUrl, hasErrors, identityRequired, validateReport, type ReportInput, type TargetType } from '@/lib/dsaReports';
import { DsaError, submitReport } from '@/lib/dsaReportsApi';
import { getPublicOrigin } from '@/lib/appOrigin';

const EMPTY: ReportInput = { reason: '', explanation: '', name: '', email: '', bonaFide: false };

export function ReportContentButton({ targetType, targetRef, path, defaultName = '', defaultEmail = '', className = '' }: {
  targetType: TargetType;
  /** Thread/reply uuid, or the posting slug. */
  targetRef: string;
  /** Path of the page that shows the content, e.g. `/talent/jobs/${slug}`. */
  path: string;
  defaultName?: string;
  defaultEmail?: string;
  className?: string;
}) {
  const { t } = useDsaReportT();
  const formId = useId();
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState<ReportInput>({ ...EMPTY, name: defaultName, email: defaultEmail });
  const [showErrors, setShowErrors] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const errors = showErrors ? validateReport(values) : {};
  const msg = (k?: string) => (k ? t(`errors.${k}`, { min: LIMITS.explanationMin, max: LIMITS.explanationMax }) : undefined);
  const set = <K extends keyof ReportInput>(k: K, v: ReportInput[K]) => setValues((p) => ({ ...p, [k]: v }));

  async function submit(e: { preventDefault: () => void }) {
    e.preventDefault();
    if (busy) return;
    setShowErrors(true);
    if (hasErrors(validateReport(values))) return;
    setBusy(true); setError(null);
    try {
      const res = await submitReport({ type: targetType, ref: targetRef, url: contentUrl(getPublicOrigin(), path) }, values);
      setNotice(t(res.duplicate ? 'duplicate' : 'sent', { reference: res.reference }));
      setOpen(false); setValues({ ...EMPTY, name: defaultName, email: defaultEmail }); setShowErrors(false);
    } catch (err) {
      setError(t(`errors.${err instanceof DsaError ? err.kind : 'generic'}`, { min: LIMITS.explanationMin, max: LIMITS.explanationMax }));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={className}>
      {!open && (
        <Button size="sm" variant="secondary" onClick={() => { setOpen(true); setNotice(null); }} aria-label={t('buttonLabel')} aria-expanded={false}>
          <Flag size={14} aria-hidden="true" className="me-1.5" />{t('button')}
        </Button>
      )}
      {notice && <p role="status" className="mt-2 text-sm text-text-secondary">{notice}</p>}
      {open && (
        <form onSubmit={(e) => void submit(e)} noValidate aria-labelledby={`${formId}-h`} className="mt-2 space-y-3 rounded-xl border border-border bg-bg-secondary p-4">
          <h2 id={`${formId}-h`} className="text-base font-semibold text-text-primary">{t('heading')}</h2>
          <p className="text-sm text-text-secondary">{t('intro')}</p>
          <Select label={t('fields.reason')} value={values.reason} onChange={(e) => set('reason', e.target.value as ReportInput['reason'])} error={msg(errors.reason)} required>
            <option value="">{t('fields.reasonPlaceholder')}</option>
            {REPORT_REASONS.map((r) => <option key={r} value={r}>{t(`reasons.${r}`)}</option>)}
          </Select>
          <Textarea
            label={t('fields.explanation', { min: LIMITS.explanationMin })} helperText={t('fields.explanationHelp')} value={values.explanation}
            onChange={(e) => set('explanation', e.target.value)} maxLength={LIMITS.explanationMax} rows={4} error={msg(errors.explanation)} required
          />
          {!identityRequired(values.reason) && <p className="text-sm text-text-secondary">{t('fields.identityOptional')}</p>}
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label={t('fields.name')} value={values.name} onChange={(e) => set('name', e.target.value)} maxLength={LIMITS.nameMax} autoComplete="name" error={msg(errors.name)} required={identityRequired(values.reason)} />
            <Input label={t('fields.email')} type="email" value={values.email} onChange={(e) => set('email', e.target.value)} maxLength={LIMITS.emailMax} autoComplete="email" error={msg(errors.email)} required={identityRequired(values.reason)} />
          </div>
          <p className="text-xs text-text-secondary">{t('fields.identityNote')}</p>
          <Checkbox label={t('fields.bonaFide')} checked={values.bonaFide} onChange={(e) => set('bonaFide', e.target.checked)} error={msg(errors.bonaFide)} />
          {error && <p role="alert" className="text-sm text-danger">{error}</p>}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="sm" loading={busy} loadingLabel={t('sending')}>{t('submit')}</Button>
            <Button type="button" size="sm" variant="secondary" onClick={() => { setOpen(false); setShowErrors(false); setError(null); }}>{t('cancel')}</Button>
          </div>
        </form>
      )}
    </div>
  );
}
