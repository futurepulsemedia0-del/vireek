/**
 * Staff — /staff/telecom-providers (wrapped in <StaffRoute>).
 *
 * Provider register: each carrier / telephony provider Vireek's calling depends on, with the provider's Robocall
 * Mitigation Database (RMD) number, where the proof is kept, and the STIR/SHAKEN attestation level.
 * It records what staff verified. It never assumes a provider's status. See docs/compliance/rmd.md.
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { WifiOff, Radio } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input, Textarea } from '@/components/ui/Input';
import { EmptyState, EmptyStateError } from '@/components/EmptyState';
import { SkeletonCardList } from '@/components/Skeleton';
import { Badge, type Tone } from '@/components/trust-pack/ui';
import { useToast } from '@/contexts/ToastContext';
import { addProvider, fetchProviders, saveProvider } from '@/lib/telecomProvidersApi';
import {
  ATTENTION_LABEL, ATTESTATION_LABEL, ATTESTATION_LEVELS, DRAFT_MESSAGES, RMD_STATUSES, RMD_STATUS_LABEL, attentionFor,
  countNeedingAction, sortByAttention, todayUtc, toDraft, validateDraft,
  type AttentionLevel, type Draft, type DraftErrors, type ProviderRow,
} from '@/lib/telecomProviders';

type Load = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; rows: ProviderRow[] };

const SELECT_CLASS = 'focus-ring min-h-11 w-full rounded-control border border-border bg-bg-primary px-3 text-sm text-text-primary';
const TONE: Record<AttentionLevel, Tone> = { not_listed: 'bad', reverify_due: 'warn', unchecked: 'warn', attestation_unknown: 'warn', ok: 'ok', none: 'neutral' };

function SelectField({ id, label, value, onChange, children }: { id: string; label: string; value: string; onChange: (v: string) => void; children: ReactNode }) {
  return (
    <div className="w-full">
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-text-primary">{label}</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={SELECT_CLASS}>{children}</select>
    </div>
  );
}

function AddProvider({ onAdded }: { onAdded: (r: ProviderRow) => void }) {
  const { toast } = useToast();
  const [name, setName] = useState('');
  const [usedFor, setUsedFor] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (busy) return;
    const n = name.trim();
    if (n.length < 2 || n.length > 120) { setError('Enter the provider name (2 to 120 characters).'); return; }
    setError(undefined);
    setBusy(true);
    try {
      const added = await addProvider(n, usedFor);
      toast(`${added.provider_name} added`, 'success');
      setName(''); setUsedFor('');
      onAdded(added);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not add the provider.', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }} aria-label="Add provider" className="mb-6 grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
      <Input label="Provider name" value={name} onChange={(e) => setName(e.target.value)} error={error} maxLength={120} autoComplete="off" />
      <Input label="Used for" value={usedFor} onChange={(e) => setUsedFor(e.target.value)} maxLength={300} autoComplete="off" />
      <Button type="submit" variant="secondary" loading={busy} loadingLabel="Adding">Add provider</Button>
    </form>
  );
}

function EditPanel({ row, today, onCancel, onSaved }: { row: ProviderRow; today: string; onCancel: () => void; onSaved: (r: ProviderRow) => void }) {
  const { toast } = useToast();
  const uid = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [d, setD] = useState<Draft>(() => toDraft(row));
  const [errors, setErrors] = useState<DraftErrors>({});
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const idOf = (k: keyof Draft) => `${uid}-${k}`;

  useEffect(() => { headingRef.current?.focus(); }, []);

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => {
    const next = { ...d, [k]: v };
    setD(next);
    if (submitted) setErrors(validateDraft(next, today));
  };
  const msg = (k: keyof Draft) => (errors[k] ? DRAFT_MESSAGES[errors[k] as keyof typeof DRAFT_MESSAGES] : undefined);

  async function submit() {
    if (busy) return;
    const found = validateDraft(d, today);
    setSubmitted(true);
    setErrors(found);
    const first = Object.keys(found)[0] as keyof Draft | undefined;
    if (first) { document.getElementById(idOf(first))?.focus(); return; }
    setBusy(true);
    try {
      const saved = await saveProvider(d);
      toast(`${saved.provider_name} saved`, 'success');
      onSaved(saved);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not save. Try again.', 'error');
    } finally {
      setBusy(false);
    }
  }

  const errorCount = Object.keys(errors).length;

  return (
    <section aria-labelledby={`${uid}-title`} className="mb-6">
      <Card padding="md" interactive={false}>
        <h2 id={`${uid}-title`} ref={headingRef} tabIndex={-1} className="mb-4 text-lg font-semibold text-text-primary focus:outline-none">Edit {row.provider_name}</h2>
        {errorCount > 0 && (
          <p role="alert" className="mb-4 rounded-inset border border-danger/30 bg-danger-subtle p-3 text-sm text-danger">
            {errorCount === 1 ? 'Fix 1 field to save.' : `Fix ${errorCount} fields to save.`}
          </p>
        )}
        <form noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }} className="grid gap-4 sm:grid-cols-2">
          <Input id={idOf('provider_name')} label="Provider name" value={d.provider_name} onChange={(e) => set('provider_name', e.target.value)} error={msg('provider_name')} maxLength={120} autoComplete="off" />
          <Input id={idOf('used_for')} label="Used for" value={d.used_for} onChange={(e) => set('used_for', e.target.value)} error={msg('used_for')} maxLength={300} autoComplete="off" />
          <SelectField id={idOf('rmd_status')} label="RMD status" value={d.rmd_status} onChange={(v) => set('rmd_status', v as Draft['rmd_status'])}>
            {RMD_STATUSES.map((v) => <option key={v} value={v}>{RMD_STATUS_LABEL[v]}</option>)}
          </SelectField>
          <Input id={idOf('rmd_number')} label="RMD number" value={d.rmd_number} onChange={(e) => set('rmd_number', e.target.value)} error={msg('rmd_number')} helperText="Exactly as shown in the database entry. Leave empty if unknown." maxLength={40} autoComplete="off" />
          <Input id={idOf('rmd_verified_on')} label="RMD checked on" type="date" value={d.rmd_verified_on} onChange={(e) => set('rmd_verified_on', e.target.value)} error={msg('rmd_verified_on')} />
          <Input id={idOf('rmd_evidence_ref')} label="Where the proof is kept" value={d.rmd_evidence_ref} onChange={(e) => set('rmd_evidence_ref', e.target.value)} error={msg('rmd_evidence_ref')} helperText="Link, screenshot file name or ticket id." maxLength={500} autoComplete="off" />
          <SelectField id={idOf('attestation_level')} label="STIR/SHAKEN attestation level" value={d.attestation_level} onChange={(v) => set('attestation_level', v as Draft['attestation_level'])}>
            {ATTESTATION_LEVELS.map((v) => <option key={v} value={v}>{ATTESTATION_LABEL[v]}</option>)}
          </SelectField>
          <Input id={idOf('attestation_checked_on')} label="Attestation confirmed on" type="date" value={d.attestation_checked_on} onChange={(e) => set('attestation_checked_on', e.target.value)} error={msg('attestation_checked_on')} />
          <Input id={idOf('attestation_evidence_ref')} label="Attestation proof" value={d.attestation_evidence_ref} onChange={(e) => set('attestation_evidence_ref', e.target.value)} error={msg('attestation_evidence_ref')} helperText="Carrier statement, console screenshot or ticket id." maxLength={500} autoComplete="off" />
          <Input id={idOf('reverify_days')} label="Re-verify every (days)" inputMode="numeric" value={d.reverify_days} onChange={(e) => set('reverify_days', e.target.value)} error={msg('reverify_days')} />
          <Input id={idOf('contract_ref')} label="Contract reference" value={d.contract_ref} onChange={(e) => set('contract_ref', e.target.value)} error={msg('contract_ref')} maxLength={200} autoComplete="off" />
          <Input id={idOf('owner')} label="Owner (person or role)" value={d.owner} onChange={(e) => set('owner', e.target.value)} error={msg('owner')} maxLength={120} autoComplete="off" />
          <div className="sm:col-span-2">
            <Textarea id={idOf('notes')} label="Notes" rows={3} value={d.notes} onChange={(e) => set('notes', e.target.value)} error={msg('notes')} helperText='Required when RMD status is "Not applicable": record the counsel answer.' />
          </div>
          <div className="flex flex-wrap gap-3 sm:col-span-2">
            <Button type="submit" loading={busy} loadingLabel="Saving">Save</Button>
            <Button type="button" variant="secondary" onClick={onCancel} disabled={busy}>Cancel</Button>
          </div>
        </form>
      </Card>
    </section>
  );
}

export function StaffTelecomProvidersPage() {
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [editingId, setEditingId] = useState<string | null>(null);
  const today = useMemo(() => todayUtc(), []);

  const reload = useCallback(async () => {
    setLoad({ kind: 'loading' });
    try { setLoad({ kind: 'ready', rows: await fetchProviders() }); } catch { setLoad({ kind: 'error' }); }
  }, []);
  useEffect(() => { void reload(); }, [reload]);

  const rows = load.kind === 'ready' ? load.rows : [];
  const sorted = useMemo(() => sortByAttention(rows, today), [rows, today]);
  const needing = useMemo(() => countNeedingAction(rows, today), [rows, today]);
  const editing = rows.find((r) => r.id === editingId) ?? null;
  const replaceRow = (saved: ProviderRow) => setLoad((p) => (p.kind === 'ready' ? { kind: 'ready', rows: p.rows.map((x) => (x.id === saved.id ? saved : x)) } : p));

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      <header className="mb-6">
        <h1 className="text-2xl font-semibold text-text-primary">Telecom provider register</h1>
        <p className="mt-1 text-sm text-text-secondary">Provider RMD numbers, proof of filing and STIR/SHAKEN attestation level.</p>
        <p role="note" className="mt-3 rounded-inset border border-border bg-bg-secondary p-3 text-sm text-text-secondary">
          Not legal advice. A provider is shown as listed only after someone entered the RMD number, the check date and where the proof is
          kept. Whether Vireek itself must also file is a counsel question. TODO(counsel).
        </p>
      </header>

      {load.kind === 'loading' && <div aria-busy="true"><span role="status" className="sr-only">Loading providers</span><SkeletonCardList count={2} rows={3} /></div>}

      {load.kind === 'error' && (
        <EmptyStateError icon={WifiOff} title="Couldn't load providers" description="Check your connection, or that you are signed in as staff, then try again." onRetry={() => void reload()} />
      )}

      {load.kind === 'ready' && (
        <>
          <div role="status" aria-live="polite" className="mb-4 text-sm text-text-secondary">
            {needing === 0 ? 'No provider needs action right now.' : `${needing} ${needing === 1 ? 'provider needs' : 'providers need'} action.`}
          </div>

          <AddProvider onAdded={(r) => setLoad((p) => (p.kind === 'ready' ? { kind: 'ready', rows: [...p.rows, r] } : p))} />

          {editing && <EditPanel key={editing.id} row={editing} today={today} onCancel={() => setEditingId(null)} onSaved={(saved) => { replaceRow(saved); setEditingId(null); }} />}

          {rows.length === 0 ? (
            <EmptyState icon={Radio} title="No providers yet" description="Add the carriers and telephony providers Vireek's calls run through." />
          ) : (
            <div className="overflow-x-auto rounded-inset border border-border">
              <table className="w-full text-start text-sm">
                <caption className="sr-only">Telecom providers and their RMD and attestation status, most urgent first</caption>
                <thead className="bg-bg-secondary text-text-secondary">
                  <tr>
                    {['Provider', 'RMD status', 'RMD number', 'Checked on', 'Re-verify by', 'Attestation', 'Attention', ''].map((h, i) => (
                      <th key={i} scope="col" className="whitespace-nowrap px-3 py-2 text-start font-medium">{h || <span className="sr-only">Actions</span>}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {sorted.map((r) => {
                    const a = attentionFor(r, today);
                    return (
                      <tr key={r.id}>
                        <th scope="row" className="px-3 py-2 text-start font-medium text-text-primary">{r.provider_name}</th>
                        <td className="px-3 py-2 text-text-primary">{RMD_STATUS_LABEL[r.rmd_status]}</td>
                        <td className="px-3 py-2 text-text-primary">{r.rmd_number ?? '—'}</td>
                        <td className="whitespace-nowrap px-3 py-2 text-text-primary">{r.rmd_verified_on ?? '—'}</td>
                        <td className="whitespace-nowrap px-3 py-2 text-text-primary">{a.reverifyOn ?? '—'}</td>
                        <td className="px-3 py-2 text-text-primary">{ATTESTATION_LABEL[r.attestation_level]}</td>
                        <td className="px-3 py-2"><Badge tone={TONE[a.level]}>{ATTENTION_LABEL[a.level]}</Badge></td>
                        <td className="px-3 py-2 text-end"><Button size="xs" variant="secondary" onClick={() => setEditingId(r.id)} aria-label={`Edit ${r.provider_name}`}>Edit</Button></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </main>
  );
}
