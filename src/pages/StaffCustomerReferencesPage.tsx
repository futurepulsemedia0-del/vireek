/**
 * Staff view — /staff/customer-references (wrapped in <StaffRoute>). Vireek staff only.
 * Record who agreed to be a reference, for what and until when, and check the result against the code-defined
 * case-study provenance (src/lib/customerStories.ts). Data: customer_references (RLS: is_vireek_staff).
 * Rules: docs/marketing/reference-program.md.
 */
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { AlertTriangle } from 'lucide-react';
import { useCustomerReferencesT } from '@/i18n/customerReferencesNamespace';
import { useToast } from '@/contexts/ToastContext';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Checkbox } from '@/components/ui/Checkbox';
import { Input, Textarea } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
import { Select } from '@/components/ui/Select';
import { EmptyState } from '@/components/EmptyState';
import { SkeletonPage } from '@/components/Skeleton';
import { getStories } from '@/lib/customerStories';
import {
  createReference, deleteReference, fetchAccountOptions, fetchReferences, ReferenceApiError, revokeReference, updateReference,
  type AccountOption,
} from '@/lib/customerReferencesApi';
import {
  CONTACT_ROLES, EXPIRY_WARNING_DAYS, LIMITS, SCOPES, canDelete, decisiveRecord, draftFromReference, editableGroups, effectiveStatus,
  emptyDraft, expiresInDays, parseIsoDate, provenanceFindings, provenanceFromReference, provenanceSnippet, sortForReview, summarize,
  todayUtc, updatePayload, validateDraft,
  type CustomerReference, type DraftErrors, type EffectiveStatus, type ReferenceDraft, type Scope, type Status,
} from '@/lib/customerReferences';

type Load = 'loading' | 'ready' | 'error' | 'forbidden';
const RECORD_LIMIT = 500;
const FORM_STATUSES: readonly Status[] = ['requested', 'granted', 'declined'];
const STATUS_TONE: Record<EffectiveStatus, string> = {
  requested: 'text-text-secondary',
  granted: 'text-success',
  declined: 'text-text-secondary',
  revoked: 'text-danger',
  expired: 'text-warning',
  incomplete: 'text-danger',
};
const SEVERITY_TONE = { action: 'text-danger', review: 'text-warning', info: 'text-success' } as const;

export function StaffCustomerReferencesPage() {
  const { t, language } = useCustomerReferencesT();
  const { toast } = useToast();
  const [load, setLoad] = useState<Load>('loading');
  const [records, setRecords] = useState<CustomerReference[]>([]);
  const [accounts, setAccounts] = useState<AccountOption[]>([]);
  const [draft, setDraft] = useState<ReferenceDraft>(() => emptyDraft());
  const [errors, setErrors] = useState<DraftErrors>({});
  const [editing, setEditing] = useState<{ id: string; status: Status } | null>(null);
  const [saving, setSaving] = useState(false);
  const [pending, setPending] = useState<{ id: string; action: 'revoke' | 'delete' } | null>(null);
  const [copied, setCopied] = useState<{ slug: string; ok: boolean } | null>(null);

  const today = todayUtc();
  const date = useMemo(() => new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeZone: 'UTC' }), [language]);
  const fmt = (iso: string | null) => (iso && parseIsoDate(iso) !== null ? date.format(new Date(`${iso}T00:00:00Z`)) : '—');
  const stories = useMemo(() => getStories().map((s) => ({ slug: s.slug, label: s.business })), []);

  const refresh = useCallback(async () => {
    try {
      // The account list is a convenience for the picker; the page still works if it cannot be loaded.
      const [recs, accs] = await Promise.all([fetchReferences(RECORD_LIMIT), fetchAccountOptions().catch(() => [] as AccountOption[])]);
      setRecords(recs);
      setAccounts(accs);
      setLoad('ready');
    } catch (e) {
      setLoad(e instanceof ReferenceApiError && e.code === 'forbidden' ? 'forbidden' : 'error');
    }
  }, []);

  useEffect(() => {
    setLoad('loading');
    void refresh();
  }, [refresh]);

  const accountLabel = useCallback(
    (id: string) => accounts.find((a) => a.id === id)?.label ?? t('records.unknownAccount', { id: id.slice(0, 8) }),
    [accounts, t],
  );
  const summary = useMemo(() => summarize(records, today), [records, today]);
  const sorted = useMemo(() => sortForReview(records, today), [records, today]);
  const findings = useMemo(() => provenanceFindings(records, stories.map((s) => s.slug), today), [records, stories, today]);

  const groups = editableGroups(editing ? editing.status : null);
  const can = (g: 'account' | 'contact' | 'terms' | 'notes') => groups.includes(g);
  const set = <K extends keyof ReferenceDraft>(key: K, value: ReferenceDraft[K]) => setDraft((d) => ({ ...d, [key]: value }));
  const err = (k: keyof ReferenceDraft) => (errors[k] ? t(`errors.${errors[k]}`) : undefined);
  const toggleScope = (s: Scope, on: boolean) =>
    setDraft((d) => ({ ...d, scopes: on ? [...new Set([...d.scopes, s])] : d.scopes.filter((x) => x !== s) }));

  const resetForm = () => {
    setDraft(emptyDraft());
    setErrors({});
    setEditing(null);
  };

  const saveError = (ex: unknown): string => {
    const code = ex instanceof ReferenceApiError ? ex.code : 'unknown';
    return t(code === 'forbidden' ? 'form.saveForbidden' : code === 'invalid' ? 'form.saveInvalid' : code === 'locked' ? 'form.saveLocked' : 'form.saveFailed');
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const result = validateDraft(draft, today);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      if (editing) await updateReference(editing.id, updatePayload(result.payload, editing.status));
      else await createReference(result.payload);
      toast(t(editing ? 'form.updated' : 'form.saved'), 'success');
      resetForm();
      await refresh();
    } catch (ex) {
      toast(saveError(ex), 'error');
    } finally {
      setSaving(false);
    }
  };

  const onRevoke = async (id: string) => {
    try {
      await revokeReference(id, today);
      toast(t('records.revoked'), 'success');
      if (editing?.id === id) resetForm();
      await refresh();
    } catch {
      toast(t('records.revokeFailed'), 'error');
    } finally {
      setPending(null);
    }
  };

  const onDelete = async (id: string) => {
    try {
      await deleteReference(id);
      toast(t('records.deleted'), 'success');
      if (editing?.id === id) resetForm();
      await refresh();
    } catch (ex) {
      toast(t(ex instanceof ReferenceApiError && ex.code === 'locked' ? 'records.deleteLocked' : 'records.deleteFailed'), 'error');
    } finally {
      setPending(null);
    }
  };

  const onCopy = async (slug: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied({ slug, ok: true });
    } catch {
      setCopied({ slug, ok: false });
    }
  };

  if (load === 'loading') return <main className="mx-auto max-w-6xl p-4 sm:p-6" aria-busy="true"><SkeletonPage /></main>;

  if (load === 'forbidden' || load === 'error') {
    const forbidden = load === 'forbidden';
    return (
      <main className="mx-auto max-w-6xl p-4 sm:p-6">
        <EmptyState
          icon={AlertTriangle}
          variant={forbidden ? 'no-permission' : 'load-failed'}
          title={t(forbidden ? 'page.forbiddenTitle' : 'page.loadFailedTitle')}
          description={t(forbidden ? 'page.forbiddenBody' : 'page.loadFailedBody')}
          action={forbidden ? undefined : { label: t('page.retry'), onClick: () => { setLoad('loading'); void refresh(); } }}
        />
      </main>
    );
  }

  const accountOptions = accounts.some((a) => a.id === draft.accountOwnerId) || !draft.accountOwnerId
    ? accounts
    : [{ id: draft.accountOwnerId, label: accountLabel(draft.accountOwnerId) }, ...accounts];
  const statusOptions: Status[] = draft.status === 'revoked' ? [...FORM_STATUSES, 'revoked'] : [...FORM_STATUSES];

  return (
    <main className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
      <PageHeader title={t('page.title')} context={t('page.subtitle')} />

      <section aria-labelledby="cr-summary" className="space-y-3">
        <h2 id="cr-summary" className="text-base font-semibold text-text-primary">{t('summary.title')}</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {([
            ['summary.total', summary.total],
            ['summary.granted', summary.byStatus.granted],
            ['summary.requested', summary.byStatus.requested],
            ['summary.attention', summary.byStatus.expired + summary.byStatus.incomplete],
            ['summary.expiringSoon', summary.expiringSoon],
          ] as const).map(([k, v]) => (
            <Card key={k} padding="md" interactive={false}>
              <h3 className="text-sm text-text-secondary">{t(k, { days: EXPIRY_WARNING_DAYS })}</h3>
              <p className="mt-1 text-2xl font-semibold text-text-primary">{v}</p>
            </Card>
          ))}
        </div>
        <p className="text-xs text-text-secondary">{t('summary.note')}</p>
      </section>

      <section aria-labelledby="cr-findings" className="space-y-3">
        <h2 id="cr-findings" className="text-base font-semibold text-text-primary">{t('findings.title')}</h2>
        <p className="text-sm text-text-secondary">{t('findings.intro')}</p>
        {findings.length === 0 ? (
          <p role="status" className="text-sm text-text-secondary">{t('findings.empty')}</p>
        ) : (
          <ul className="space-y-3">
            {findings.map((f) => {
              const rec = f.referenceId ? decisiveRecord(records, f.slug) : null;
              const prov = f.kind === 'ready_to_verify' && rec ? provenanceFromReference(rec, today) : null;
              const snippet = prov ? provenanceSnippet(f.slug, prov) : null;
              return (
                <li key={`${f.slug}:${f.kind}`}>
                  <Card padding="sm" interactive={false}>
                    <p className={`text-xs font-semibold ${SEVERITY_TONE[f.severity]}`}>{t(`findings.severity.${f.severity}`)}</p>
                    <p className="mt-1 font-medium text-text-primary">{t('findings.story', { slug: f.slug })}</p>
                    <p className="mt-1 text-sm text-text-secondary">{t(`findings.kinds.${f.kind}`)}</p>
                    {snippet && (
                      <div className="mt-3 space-y-2">
                        <pre dir="ltr" className="overflow-x-auto rounded-lg bg-bg-tertiary p-3 text-xs text-text-primary">{snippet}</pre>
                        <Button size="xs" variant="secondary" onClick={() => void onCopy(f.slug, snippet)}>{t('findings.copy')}</Button>
                        {copied?.slug === f.slug && (
                          <p role="status" className={`text-xs ${copied.ok ? 'text-success' : 'text-danger'}`}>{t(copied.ok ? 'findings.copied' : 'findings.copyFailed')}</p>
                        )}
                      </div>
                    )}
                  </Card>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-labelledby="cr-form">
        <Card padding="md" interactive={false}>
          <h2 id="cr-form" className="mb-4 text-base font-semibold text-text-primary">{t(editing ? 'form.titleEdit' : 'form.titleNew')}</h2>
          {editing?.status === 'granted' && <p role="note" className="mb-4 text-sm text-text-secondary">{t('form.lockedGranted')}</p>}
          {editing?.status === 'revoked' && <p role="note" className="mb-4 text-sm text-text-secondary">{t('form.lockedRevoked')}</p>}
          <form onSubmit={(e) => void onSubmit(e)} noValidate className="grid gap-4 md:grid-cols-2">
            <Select label={t('form.account')} helperText={t('form.accountHelp')} value={draft.accountOwnerId} disabled={!can('account')}
              onChange={(e) => set('accountOwnerId', e.target.value)} error={err('accountOwnerId')} required>
              <option value="">{t('form.accountChoose')}</option>
              {accountOptions.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
            </Select>
            <Input label={t('form.publicName')} helperText={t('form.publicNameHelp')} value={draft.publicName} maxLength={LIMITS.publicName + 50}
              disabled={!can('terms')} onChange={(e) => set('publicName', e.target.value)} error={err('publicName')} required />
            <Input label={t('form.contactName')} value={draft.contactName} maxLength={LIMITS.contactName + 20} disabled={!can('contact')}
              onChange={(e) => set('contactName', e.target.value)} error={err('contactName')} required />
            <Select label={t('form.contactRole')} value={draft.contactRole} disabled={!can('contact')}
              onChange={(e) => set('contactRole', e.target.value as ReferenceDraft['contactRole'])} error={err('contactRole')} required>
              <option value="">{t('form.contactRoleChoose')}</option>
              {CONTACT_ROLES.map((r) => <option key={r} value={r}>{t(`roles.${r}`)}</option>)}
            </Select>
            <Input label={t('form.contactEmail')} helperText={t('form.contactEmailHelp')} type="email" value={draft.contactEmail} disabled={!can('contact')}
              onChange={(e) => set('contactEmail', e.target.value)} error={err('contactEmail')} />
            <Select label={t('form.status')} value={draft.status} disabled={!can('terms')} onChange={(e) => set('status', e.target.value as Status)}>
              {statusOptions.map((s) => <option key={s} value={s}>{t(`statuses.${s}`)}</option>)}
            </Select>

            <fieldset className="md:col-span-2" aria-describedby="cr-scopes-help" disabled={!can('terms')}>
              <legend className="mb-1 text-sm font-medium text-text-primary">{t('form.scopes')}</legend>
              <p id="cr-scopes-help" className="mb-2 text-xs text-text-secondary">{t('form.scopesHelp')}</p>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {SCOPES.map((s) => (
                  <Checkbox key={s} label={t(`scopes.${s}`)} checked={draft.scopes.includes(s)} onChange={(e) => toggleScope(s, e.target.checked)} />
                ))}
              </div>
              {errors.scopes && <p role="alert" className="mt-2 text-sm text-danger">{err('scopes')}</p>}
            </fieldset>

            <Input label={t('form.consentOn')} type="date" value={draft.consentOn} min={LIMITS.minDate} max={today} disabled={!can('terms')}
              onChange={(e) => set('consentOn', e.target.value)} error={err('consentOn')} required={draft.status === 'granted'} />
            <Input label={t('form.expiresOn')} helperText={t('form.expiresHelp')} type="date" value={draft.expiresOn} min={draft.consentOn || LIMITS.minDate}
              disabled={!can('terms')} onChange={(e) => set('expiresOn', e.target.value)} error={err('expiresOn')} required={draft.status === 'granted'} />
            <Input label={t('form.evidenceRef')} helperText={t('form.evidenceHelp')} value={draft.consentEvidenceRef} maxLength={LIMITS.evidenceRef + 50}
              disabled={!can('terms')} onChange={(e) => set('consentEvidenceRef', e.target.value)} error={err('consentEvidenceRef')} required={draft.status === 'granted'} />
            <Input label={t('form.approvedBy')} helperText={t('form.approvedByHelp')} value={draft.approvedBy} maxLength={LIMITS.approvedBy + 20}
              disabled={!can('terms')} onChange={(e) => set('approvedBy', e.target.value)} error={err('approvedBy')} required={draft.status === 'granted'} />
            <Select label={t('form.caseStudy')} helperText={t('form.caseStudyHelp')} value={draft.caseStudySlug} disabled={!can('terms')}
              onChange={(e) => set('caseStudySlug', e.target.value)} error={err('caseStudySlug')}>
              <option value="">{t('form.caseStudyNone')}</option>
              {stories.map((s) => <option key={s.slug} value={s.slug}>{s.label}</option>)}
              {draft.caseStudySlug && !stories.some((s) => s.slug === draft.caseStudySlug) && <option value={draft.caseStudySlug}>{draft.caseStudySlug}</option>}
            </Select>
            <div className="md:col-span-2">
              <Textarea label={t('form.notes')} helperText={t('form.notesHelp')} value={draft.notes} disabled={!can('notes')}
                onChange={(e) => set('notes', e.target.value)} error={err('notes')} rows={3} />
            </div>

            <div className="flex flex-wrap gap-3 md:col-span-2">
              <Button type="submit" loading={saving} loadingLabel={t('form.saving')}>{t(editing ? 'form.saveChanges' : 'form.save')}</Button>
              {editing && <Button type="button" variant="secondary" onClick={resetForm}>{t('form.cancelEdit')}</Button>}
            </div>
          </form>
        </Card>
      </section>

      <section aria-labelledby="cr-records" className="space-y-3">
        <h2 id="cr-records" className="text-base font-semibold text-text-primary">{t('records.title')}</h2>
        {sorted.length === 0 ? (
          <EmptyState compact icon={AlertTriangle} title={t('records.empty')} />
        ) : (
          <ul className="space-y-3">
            {sorted.map((r) => {
              const status = effectiveStatus(r, today);
              const left = expiresInDays(r, today);
              return (
                <li key={r.id}>
                  <Card padding="sm" interactive={false}>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-medium text-text-primary">
                          {r.public_name} <span className={`ms-2 text-xs font-semibold ${STATUS_TONE[status]}`}>{t(`statuses.${status}`)}</span>
                        </p>
                        <p className="text-xs text-text-secondary">
                          {accountLabel(r.account_owner_id)} · {t('records.contact', { name: r.contact_name, role: t(`roles.${r.contact_role}`) })}
                        </p>
                        {r.scopes.length > 0 && <p className="mt-1 text-xs text-text-secondary">{r.scopes.map((s) => t(`scopes.${s}`)).join(', ')}</p>}
                        {(r.consent_on || r.expires_on || r.revoked_on) && (
                          <p className="mt-1 text-xs text-text-secondary">
                            {[
                              r.consent_on ? t('records.consent', { date: fmt(r.consent_on) }) : null,
                              r.approved_by ? t('records.approvedBy', { name: r.approved_by }) : null,
                              r.expires_on ? t(status === 'expired' ? 'records.expiredOn' : 'records.expires', { date: fmt(r.expires_on) }) : null,
                              r.revoked_on ? t('records.revokedOn', { date: fmt(r.revoked_on) }) : null,
                            ].filter(Boolean).join(' · ')}
                          </p>
                        )}
                        {left !== null && <p role="status" className="mt-1 text-xs text-warning">{left === 0 ? t('records.expiresToday') : t('records.expiresIn', { count: left })}</p>}
                        {r.case_study_slug && <p className="mt-1 text-xs text-text-secondary">{t('records.story', { slug: r.case_study_slug })}</p>}
                        {r.notes && <p className="mt-2 whitespace-pre-wrap text-sm text-text-primary">{r.notes}</p>}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Button size="xs" variant="secondary" onClick={() => { setEditing({ id: r.id, status: r.status }); setDraft(draftFromReference(r)); setErrors({}); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>
                          {t('records.edit')}
                        </Button>
                        {r.status === 'granted' && (pending?.id === r.id && pending.action === 'revoke' ? (
                          <>
                            <Button size="xs" variant="danger" onClick={() => void onRevoke(r.id)}>{t('records.confirmRevoke')}</Button>
                            <Button size="xs" variant="ghost" onClick={() => setPending(null)}>{t('records.cancel')}</Button>
                          </>
                        ) : (
                          <Button size="xs" variant="ghost" onClick={() => setPending({ id: r.id, action: 'revoke' })}>{t('records.revoke')}</Button>
                        ))}
                        {canDelete(r.status) && (pending?.id === r.id && pending.action === 'delete' ? (
                          <>
                            <Button size="xs" variant="danger" onClick={() => void onDelete(r.id)}>{t('records.confirmDelete')}</Button>
                            <Button size="xs" variant="ghost" onClick={() => setPending(null)}>{t('records.cancel')}</Button>
                          </>
                        ) : (
                          <Button size="xs" variant="ghost" onClick={() => setPending({ id: r.id, action: 'delete' })}>{t('records.delete')}</Button>
                        ))}
                      </div>
                    </div>
                  </Card>
                </li>
              );
            })}
          </ul>
        )}
        {records.length >= RECORD_LIMIT && <p className="text-xs text-text-secondary">{t('records.limitNote', { count: RECORD_LIMIT })}</p>}
      </section>
    </main>
  );
}
