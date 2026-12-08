import { useMemo, useState } from 'react';
import { Pencil, Plus, Search, Trash2, Users } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Input, Textarea } from '@/components/ui/Input';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { EmptyState } from '@/components/EmptyState';
import { SkeletonCardList } from '@/components/Skeleton';
import { StaffTenantPicker } from '@/components/staff/StaffTenantPicker';
import { ErrorState, Pill, Section, SelectField, Stat, formatDate, useLoader } from '@/components/vehicles/shared';
import { useToast } from '@/contexts/ToastContext';
import { createConsent, deleteConsent, listConsents, listRecruitable, updateConsent } from '@/lib/researchInsightsApi';
import {
  CONSENT_LABEL, CONSENT_STATUSES, CONSENT_TONE, EMPTY_CONSENT_FORM, RESEARCH_SCOPES, SCOPE_LABEL,
  consentLabel, consentToForm, describeContact, filterConsents, parseConsentForm, summariseConsents,
  type ConsentFormValues, type ConsentStatus, type FieldErrors, type ResearchConsent, type ResearchScope,
} from '@/lib/researchInsights';
import { tenantLabel, type TenantHit } from '@/lib/featureFlags';

type FormState = null | { mode: 'create' } | { mode: 'edit'; consent: ResearchConsent };

function ConsentForm({ consent, onSaved, onCancel }: { consent: ResearchConsent | null; onSaved: () => void; onCancel: () => void }) {
  const { toast } = useToast();
  const [form, setForm] = useState<ConsentFormValues>(() => (consent ? consentToForm(consent) : EMPTY_CONSENT_FORM));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [saving, setSaving] = useState(false);
  const [picked, setPicked] = useState<TenantHit | null>(null);

  const set = <K extends keyof ConsentFormValues>(k: K, v: ConsentFormValues[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
    if (errors[k]) setErrors((prev) => ({ ...prev, [k]: '' }));
  };
  const toggleScope = (s: ResearchScope) => set('scope', form.scope.includes(s) ? form.scope.filter((x) => x !== s) : [...form.scope, s]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const parsed = parseConsentForm(form);
    if (!parsed.ok) { setErrors(parsed.errors); return; }
    setSaving(true);
    try {
      if (consent) {
        const { tenant_id: _t, ...patch } = parsed.value;
        void _t;
        await updateConsent(consent.id, patch);
        toast('Consent record updated.', 'success');
      } else {
        await createConsent(parsed.value);
        toast('Consent record saved.', 'success');
      }
      onSaved();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not save the consent record.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Section title={consent ? `Edit consent: ${consentLabel(consent)}` : 'Record account consent'}>
      <form onSubmit={submit} noValidate className="space-y-5">
        <p className="text-xs text-text-secondary">This records that the <strong>account</strong> agreed to be contacted. Each person still agrees to each session separately, outside this repository.</p>

        {consent ? (
          <p className="text-sm text-text-secondary">Account: <span className="font-medium text-text-primary">{consentLabel(consent)}</span> (cannot be changed)</p>
        ) : (
          <StaffTenantPicker
            picked={picked}
            onPick={(t) => { setPicked(t); set('tenant_id', t.id); }}
            onClear={() => { setPicked(null); set('tenant_id', ''); }}
            label="Customer account"
            required
            error={errors.tenant_id || undefined}
          />
        )}
        {picked && !consent && <p className="text-xs text-text-secondary">Recording consent for {tenantLabel(picked)}.</p>}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <SelectField label="Status" value={form.status} onChange={(e) => set('status', e.target.value as ConsentStatus)}>
            {CONSENT_STATUSES.map((s) => <option key={s} value={s}>{CONSENT_LABEL[s]}</option>)}
          </SelectField>
          <Input label="Last contacted" type="date" value={form.last_contacted_on} onChange={(e) => set('last_contacted_on', e.target.value)} error={errors.last_contacted_on || undefined} />
        </div>

        <fieldset className="space-y-2 rounded-xl border border-border p-4">
          <legend className="px-1 text-sm font-semibold text-text-primary">What the account agreed to</legend>
          {RESEARCH_SCOPES.map((s) => (
            <Checkbox key={s} label={SCOPE_LABEL[s]} checked={form.scope.includes(s)} onChange={() => toggleScope(s)} />
          ))}
          {errors.scope && <p role="alert" className="text-xs text-danger">{errors.scope}</p>}
        </fieldset>

        <Input label="Where the agreement is recorded" value={form.evidence} onChange={(e) => set('evidence', e.target.value)} error={errors.evidence || undefined} maxLength={500} helperText="A ticket or message reference. Never the content, never an email address." />
        <Textarea label="Notes" rows={2} maxLength={1000} value={form.notes} onChange={(e) => set('notes', e.target.value)} error={errors.notes || undefined} />

        <div className="flex justify-end gap-3">
          <Button type="button" variant="ghost" size="sm" onClick={onCancel} disabled={saving}>Cancel</Button>
          <Button type="submit" size="sm" disabled={saving}>{saving ? 'Saving…' : consent ? 'Save changes' : 'Save consent'}</Button>
        </div>
      </form>
    </Section>
  );
}

function InviteNext() {
  const [scope, setScope] = useState<ResearchScope>('interview');
  const list = useLoader(() => listRecruitable(scope), `recruitable:${scope}`);
  const rows = list.data ?? [];

  return (
    <Section title="Who to invite next">
      <div className="max-w-xs">
        <SelectField label="For" value={scope} onChange={(e) => setScope(e.target.value as ResearchScope)}>
          {RESEARCH_SCOPES.map((s) => <option key={s} value={s}>{SCOPE_LABEL[s]}</option>)}
        </SelectField>
      </div>
      <p className="mt-2 text-xs text-text-secondary">Only accounts with current consent for this kind of research, least recently contacted first. Update “last contacted” after you reach out.</p>
      <div className="mt-3">
        {list.loading && !list.data ? <SkeletonCardList count={1} rows={2} /> : list.error && !list.data ? <ErrorState message={list.error} onRetry={list.reload} /> : rows.length === 0 ? (
          <p className="text-sm text-text-secondary">Nobody has agreed to {SCOPE_LABEL[scope].toLowerCase()} yet.</p>
        ) : (
          <ol className="divide-y divide-border rounded-xl border border-border">
            {rows.slice(0, 10).map((r) => (
              <li key={r.tenant_id} className="px-4 py-2.5">
                <p className="truncate text-sm font-medium text-text-primary">{consentLabel(r)}</p>
                <p className="truncate text-xs text-text-secondary">{r.email}{r.plan ? ` · ${r.plan}` : ''} · {describeContact(r)}</p>
              </li>
            ))}
          </ol>
        )}
      </div>
    </Section>
  );
}

export function ResearchRecruitingTab() {
  const { toast } = useToast();
  const consents = useLoader(listConsents, 'research-consents');
  const [formState, setFormState] = useState<FormState>(null);
  const [pendingDelete, setPendingDelete] = useState<ResearchConsent | null>(null);
  const [status, setStatus] = useState<ConsentStatus | 'all'>('all');
  const [scope, setScope] = useState<ResearchScope | 'all'>('all');
  const [search, setSearch] = useState('');
  const [inviteKey, setInviteKey] = useState(0);

  const rows = useMemo(() => consents.data ?? [], [consents.data]);
  const summary = useMemo(() => summariseConsents(rows), [rows]);
  const visible = useMemo(() => filterConsents(rows, status, scope, search), [rows, status, scope, search]);

  const onSaved = () => { setFormState(null); setInviteKey((k) => k + 1); void consents.reload(); };

  const onDelete = async () => {
    const target = pendingDelete;
    setPendingDelete(null);
    if (!target) return;
    try {
      await deleteConsent(target.id);
      toast(`Consent record for ${consentLabel(target)} deleted.`, 'success');
      setInviteKey((k) => k + 1);
      await consents.reload();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not delete the consent record.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-sm text-text-secondary">Which accounts agreed to be contacted for research. Revoking removes an account from the invite list at once.</p>
        <Button size="sm" onClick={() => setFormState({ mode: 'create' })} disabled={formState?.mode === 'create'}><Plus size={16} /> Record consent</Button>
      </div>

      {formState && (
        <ConsentForm
          key={formState.mode === 'edit' ? formState.consent.id : 'new'}
          consent={formState.mode === 'edit' ? formState.consent : null}
          onSaved={onSaved}
          onCancel={() => setFormState(null)}
        />
      )}

      {consents.loading && !consents.data ? (
        <SkeletonCardList count={2} rows={2} />
      ) : consents.error && !consents.data ? (
        <ErrorState message={consents.error} onRetry={consents.reload} />
      ) : rows.length === 0 ? (
        formState ? null : <EmptyState icon={Users} title="No consent records yet" description="Ask an account whether it is happy to be contacted for research, then record the answer here. Nobody is invited without it." action={{ label: 'Record consent', onClick: () => setFormState({ mode: 'create' }) }} />
      ) : (
        <>
          {consents.error && (
            <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger">
              <span>Couldn't refresh: {consents.error}</span>
              <Button size="sm" variant="ghost" onClick={consents.reload}>Retry</Button>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="Accounts" value={summary.total} />
            <Stat label="Granted" value={summary.granted} tone="success" />
            <Stat label="Requested" value={summary.requested} hint="Waiting for an answer" />
            <Stat label="Never contacted" value={summary.neverContacted} tone={summary.neverContacted > 0 ? 'info' : 'neutral'} hint="Granted, not yet invited" />
          </div>

          <InviteNext key={inviteKey} />

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_180px_200px]">
            <Input label="Search" icon={Search} placeholder="Company or email" value={search} onChange={(e) => setSearch(e.target.value)} />
            <SelectField label="Status" value={status} onChange={(e) => setStatus(e.target.value as ConsentStatus | 'all')}>
              <option value="all">All statuses</option>
              {CONSENT_STATUSES.map((s) => <option key={s} value={s}>{CONSENT_LABEL[s]}</option>)}
            </SelectField>
            <SelectField label="Scope" value={scope} onChange={(e) => setScope(e.target.value as ResearchScope | 'all')}>
              <option value="all">Any scope</option>
              {RESEARCH_SCOPES.map((s) => <option key={s} value={s}>{SCOPE_LABEL[s]}</option>)}
            </SelectField>
          </div>

          {visible.length === 0 ? (
            <EmptyState icon={Search} title="No records match" description="Try a different search or filter." action={{ label: 'Clear filters', onClick: () => { setSearch(''); setStatus('all'); setScope('all'); } }} />
          ) : (
            <ul className="space-y-3">
              {visible.map((c) => (
                <li key={c.id} className="rounded-2xl border border-border bg-bg-secondary p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="break-words text-base font-semibold text-text-primary">{consentLabel(c)}</h3>
                        <Pill tone={CONSENT_TONE[c.status]}>{CONSENT_LABEL[c.status]}</Pill>
                      </div>
                      <p className="mt-0.5 break-all text-xs text-text-secondary">
                        {c.email}{c.plan ? ` · ${c.plan}` : ''} · {describeContact(c)}
                        {c.granted_at ? ` · granted ${formatDate(c.granted_at.slice(0, 10))}` : ''}
                      </p>
                      {c.scope.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1.5">{c.scope.map((s) => <Pill key={s} tone="neutral">{SCOPE_LABEL[s]}</Pill>)}</div>
                      )}
                    </div>
                    <div className="flex gap-2">
                      <Button size="sm" variant="ghost" onClick={() => { setFormState({ mode: 'edit', consent: c }); window.scrollTo?.({ top: 0 }); }}><Pencil size={16} /> Edit</Button>
                      <Button size="sm" variant="ghost" onClick={() => setPendingDelete(c)} aria-label={`Delete consent record for ${consentLabel(c)}`}><Trash2 size={16} /></Button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      <ConfirmDialog
        open={pendingDelete !== null}
        title="Delete this consent record?"
        description={`The account ${pendingDelete ? `“${consentLabel(pendingDelete)}” ` : ''}will no longer appear in any invite list. Prefer “Revoked” if you want to keep proof that consent was withdrawn. A deletion entry stays in the history.`}
        confirmLabel="Delete record"
        onConfirm={onDelete}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  );
}
