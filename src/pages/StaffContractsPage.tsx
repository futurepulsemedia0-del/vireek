/**
 * Staff — /staff/contracts (wrapped in <StaffRoute>).
 *
 * Register of Vireek <-> customer agreements (MSA / DPA / Order Form): signed PDF, version history, term, auto-renew,
 * notice period, linked commitments and renewal reminders. It records what staff copy from the signed document; it does
 * not sign anything (no e-signature) and it does not interpret contract text.
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { WifiOff, FileText } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input, Textarea } from '@/components/ui/Input';
import { EmptyState, EmptyStateError } from '@/components/EmptyState';
import { SkeletonCardList } from '@/components/Skeleton';
import { Badge, type Tone } from '@/components/trust-pack/ui';
import { ContractDetailPanel } from '@/components/contracts/ContractDetailPanel';
import { useToast } from '@/contexts/ToastContext';
import { fetchContracts, saveContract } from '@/lib/vireekContractsApi';
import {
  CONTRACT_STATUSES, CONTRACT_TYPES, DRAFT_MESSAGES, STATE_LABEL, STATUS_LABEL, TYPE_LABEL, emptyDraft, reminderFor, sortByUrgency,
  summarize, todayUtc, toDraft, validateDraft,
  type ContractDraft, type ContractRow, type ContractState, type ContractType, type DraftErrors,
} from '@/lib/vireekContracts';

type Load = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; rows: ContractRow[] };

const SELECT_CLASS = 'focus-ring min-h-11 w-full rounded-control border border-border bg-bg-primary px-3 text-sm text-text-primary';

const TONE: Record<ContractState, Tone> = {
  expired: 'bad', term_stale: 'bad', notice_passed: 'warn', notice_soon: 'warn', expiring_soon: 'warn',
  needs_notice: 'warn', no_term_end: 'warn', ok: 'ok', inactive: 'neutral',
};

function SelectField({ id, label, value, onChange, children, error, disabled }: {
  id: string; label: string; value: string; onChange: (v: string) => void; children: ReactNode; error?: string; disabled?: boolean;
}) {
  return (
    <div className="w-full">
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-text-primary">{label}</label>
      <select
        id={id} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}
        aria-invalid={!!error} aria-describedby={error ? `${id}-error` : undefined} className={SELECT_CLASS}
      >
        {children}
      </select>
      {error && <p id={`${id}-error`} role="alert" className="mt-1.5 text-xs text-danger">{error}</p>}
    </div>
  );
}

function ContractForm({ initial, msas, onCancel, onSaved }: {
  initial: ContractDraft; msas: ContractRow[]; onCancel: () => void; onSaved: () => void;
}) {
  const { toast } = useToast();
  const uid = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [d, setD] = useState<ContractDraft>(initial);
  const [errors, setErrors] = useState<DraftErrors>({});
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const idOf = (k: keyof ContractDraft) => `${uid}-${k}`;
  const isNew = initial.id === null;

  useEffect(() => { headingRef.current?.focus(); }, []);

  const set = <K extends keyof ContractDraft>(k: K, v: ContractDraft[K]) => {
    const next = { ...d, [k]: v };
    if (k === 'contract_type' && v === 'msa') next.parent_contract_id = '';
    setD(next);
    if (submitted) setErrors(validateDraft(next)); // live re-validation after the first submit attempt
  };
  const msg = (k: keyof ContractDraft) => (errors[k] ? DRAFT_MESSAGES[errors[k] as keyof typeof DRAFT_MESSAGES] : undefined);

  async function submit() {
    if (busy) return;
    const found = validateDraft(d);
    setSubmitted(true);
    setErrors(found);
    const first = Object.keys(found)[0] as keyof ContractDraft | undefined;
    if (first) { document.getElementById(idOf(first))?.focus(); return; }
    setBusy(true);
    try {
      await saveContract(d);
      toast(isNew ? 'Contract created' : 'Contract saved', 'success');
      onSaved();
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
        <h2 id={`${uid}-title`} ref={headingRef} tabIndex={-1} className="mb-4 text-lg font-semibold text-text-primary focus:outline-none">
          {isNew ? 'New contract' : `Edit ${initial.title}`}
        </h2>
        {errorCount > 0 && (
          <p role="alert" className="mb-4 rounded-inset border border-danger/30 bg-danger-subtle p-3 text-sm text-danger">
            {errorCount === 1 ? 'Fix 1 field to save.' : `Fix ${errorCount} fields to save.`}
          </p>
        )}
        <form noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }} className="grid gap-4 sm:grid-cols-2">
          <SelectField id={idOf('contract_type')} label="Type" value={d.contract_type} disabled={!isNew} onChange={(v) => set('contract_type', v as ContractType)}>
            {CONTRACT_TYPES.map((v) => <option key={v} value={v}>{TYPE_LABEL[v]}</option>)}
          </SelectField>
          <SelectField id={idOf('status')} label="Status" value={d.status} onChange={(v) => set('status', v as ContractDraft['status'])}>
            {CONTRACT_STATUSES.map((v) => <option key={v} value={v}>{STATUS_LABEL[v]}</option>)}
          </SelectField>
          <Input id={idOf('title')} label="Title" value={d.title} onChange={(e) => set('title', e.target.value)} error={msg('title')} maxLength={200} autoComplete="off" />
          <Input id={idOf('customer_name')} label="Customer (as the signed document names it)" value={d.customer_name} onChange={(e) => set('customer_name', e.target.value)} error={msg('customer_name')} maxLength={200} autoComplete="off" />
          <Input id={idOf('vireek_party')} label="Vireek contracting entity (as written)" value={d.vireek_party} onChange={(e) => set('vireek_party', e.target.value)} error={msg('vireek_party')} maxLength={200} autoComplete="off" helperText="TODO(owner): enter the legal entity name from the document." />
          <Input id={idOf('customer_account_id')} label="Vireek account id (optional)" value={d.customer_account_id} onChange={(e) => set('customer_account_id', e.target.value)} error={msg('customer_account_id')} autoComplete="off" spellCheck={false} />
          {d.contract_type !== 'msa' && (
            <SelectField id={idOf('parent_contract_id')} label="Belongs to MSA (optional)" value={d.parent_contract_id} onChange={(v) => set('parent_contract_id', v)} error={msg('parent_contract_id')}>
              <option value="">None</option>
              {msas.filter((m) => m.id !== d.id).map((m) => <option key={m.id} value={m.id}>{m.customer_name} · {m.title}</option>)}
            </SelectField>
          )}
          <Input id={idOf('effective_on')} label="Effective on" type="date" value={d.effective_on} onChange={(e) => set('effective_on', e.target.value)} error={msg('effective_on')} />
          <Input id={idOf('term_end_on')} label="Current term ends on" type="date" value={d.term_end_on} onChange={(e) => set('term_end_on', e.target.value)} error={msg('term_end_on')} />
          <label className="flex min-h-11 items-center gap-2 self-end text-sm text-text-primary">
            <input id={idOf('auto_renew')} type="checkbox" checked={d.auto_renew} onChange={(e) => set('auto_renew', e.target.checked)} className="focus-ring h-4 w-4" />
            Renews automatically
          </label>
          <Input id={idOf('renewal_term_months')} label="Renewal term (months)" inputMode="numeric" value={d.renewal_term_months} onChange={(e) => set('renewal_term_months', e.target.value)} error={msg('renewal_term_months')} autoComplete="off" />
          <Input id={idOf('notice_days')} label="Non-renewal notice (days before term end)" inputMode="numeric" value={d.notice_days} onChange={(e) => set('notice_days', e.target.value)} error={msg('notice_days')} autoComplete="off" helperText="Copy it from the signed document. Leave empty if unknown." />
          <Input id={idOf('reminder_lead_days')} label="Remind this many days before the deadline" inputMode="numeric" value={d.reminder_lead_days} onChange={(e) => set('reminder_lead_days', e.target.value)} error={msg('reminder_lead_days')} autoComplete="off" />
          {d.status === 'terminated' && (
            <Input id={idOf('terminated_on')} label="Terminated on" type="date" value={d.terminated_on} onChange={(e) => set('terminated_on', e.target.value)} error={msg('terminated_on')} />
          )}
          <Input id={idOf('owner')} label="Owner (person or role)" value={d.owner} onChange={(e) => set('owner', e.target.value)} error={msg('owner')} maxLength={120} autoComplete="off" />
          <div className="sm:col-span-2">
            <Textarea id={idOf('notes')} label="Notes" rows={3} value={d.notes} onChange={(e) => set('notes', e.target.value)} error={msg('notes')} helperText="Do not paste contract text or personal data." />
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

export function StaffContractsPage() {
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [q, setQ] = useState('');
  const [type, setType] = useState('all');
  const [status, setStatus] = useState('all');
  const [onlyActionable, setOnlyActionable] = useState(false);
  const [form, setForm] = useState<ContractDraft | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const today = useMemo(() => todayUtc(), []);

  const reload = useCallback(async () => {
    setLoad((p) => (p.kind === 'ready' ? p : { kind: 'loading' })); // keep the table visible during a refresh
    try {
      setLoad({ kind: 'ready', rows: await fetchContracts() });
    } catch {
      setLoad({ kind: 'error' });
    }
  }, []);
  useEffect(() => { void reload(); }, [reload]);

  const rows = useMemo(() => (load.kind === 'ready' ? load.rows : []), [load]);
  const summary = useMemo(() => summarize(rows, today), [rows, today]);
  const sorted = useMemo(() => sortByUrgency(rows, today), [rows, today]);
  const msas = useMemo(() => rows.filter((r) => r.contract_type === 'msa'), [rows]);
  const visible = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return sorted.filter((r) => {
      if (needle && !(r.title.toLowerCase().includes(needle) || r.customer_name.toLowerCase().includes(needle))) return false;
      if (type !== 'all' && r.contract_type !== type) return false;
      if (status !== 'all' && r.status !== status) return false;
      if (onlyActionable && !reminderFor(r, today).actionable) return false;
      return true;
    });
  }, [sorted, q, type, status, onlyActionable, today]);
  const reminders = useMemo(() => sorted.filter((r) => reminderFor(r, today).actionable), [sorted, today]);
  const clearFilters = () => { setQ(''); setType('all'); setStatus('all'); setOnlyActionable(false); };
  const detail = rows.find((r) => r.id === detailId) ?? null;

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      <header className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-text-primary">Contracts</h1>
          <p className="mt-1 text-sm text-text-secondary">
            Vireek agreements with customers: signed PDF, versions, term, auto-renew, notice period, commitments and renewal reminders.
          </p>
          <p role="note" className="mt-3 rounded-inset border border-border bg-bg-secondary p-3 text-sm text-text-secondary">
            This is a register, not a signing tool. Upload agreements that are already signed. Dates and notice periods are copied from
            the signed document by a person. Not legal advice. TODO(counsel): retention period for signed agreements.
          </p>
        </div>
        <Button onClick={() => { setDetailId(null); setForm(emptyDraft()); }}>New contract</Button>
      </header>

      {load.kind === 'loading' && <div aria-busy="true"><span role="status" className="sr-only">Loading contracts</span><SkeletonCardList count={2} rows={3} /></div>}

      {load.kind === 'error' && (
        <EmptyStateError icon={WifiOff} title="Couldn't load contracts" description="Check your connection, or that you are signed in as staff, then try again." onRetry={() => void reload()} />
      )}

      {form && (
        <ContractForm
          key={form.id ?? 'new'}
          initial={form}
          msas={msas}
          onCancel={() => setForm(null)}
          onSaved={() => { setForm(null); void reload(); }}
        />
      )}

      {load.kind === 'ready' && rows.length === 0 && !form && (
        <EmptyState
          icon={FileText}
          title="No contracts yet"
          description="Create the first one, then upload its signed PDF. If this stays empty after you add one, check that migration 20290402000000_vireek_contracts.sql is applied."
          action={{ label: 'New contract', onClick: () => setForm(emptyDraft()) }}
        />
      )}

      {load.kind === 'ready' && rows.length > 0 && (
        <>
          <section aria-labelledby="ct-reminders" className="mb-6">
            <Card padding="md" interactive={false}>
              <h2 id="ct-reminders" className="text-base font-semibold text-text-primary">Renewals and reminders</h2>
              <div role="status" aria-live="polite" className="mt-2 text-sm text-text-secondary">
                {summary.actionable === 0
                  ? 'Nothing needs action right now.'
                  : `${summary.actionable} ${summary.actionable === 1 ? 'contract needs' : 'contracts need'} action.`}{' '}
                {summary.byState.ok} OK, {summary.byState.inactive} not in force.
              </div>
              {reminders.length > 0 && (
                <ul className="mt-3 divide-y divide-border">
                  {reminders.map((r) => {
                    const rem = reminderFor(r, today);
                    return (
                      <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                        <span className="font-medium text-text-primary">{r.customer_name} · {r.title}</span>
                        <span className="flex items-center gap-2">
                          <Badge tone={TONE[rem.state]}>{STATE_LABEL[rem.state]}</Badge>
                          {rem.deadline && <span className="text-text-secondary">{rem.deadline}{rem.daysLeft !== null ? ` (${rem.daysLeft} d)` : ''}</span>}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>
          </section>

          {detail && !form && (
            <ContractDetailPanel key={detail.id} contract={detail} onClose={() => setDetailId(null)} onChanged={() => void reload()} />
          )}

          <div className="mb-4 grid gap-3 sm:grid-cols-4">
            <Input label="Search contracts" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" />
            <SelectField id="ct-f-type" label="Type" value={type} onChange={setType}>
              <option value="all">All</option>
              {CONTRACT_TYPES.map((v) => <option key={v} value={v}>{TYPE_LABEL[v]}</option>)}
            </SelectField>
            <SelectField id="ct-f-status" label="Status" value={status} onChange={setStatus}>
              <option value="all">All</option>
              {CONTRACT_STATUSES.map((v) => <option key={v} value={v}>{STATUS_LABEL[v]}</option>)}
            </SelectField>
            <label className="flex min-h-11 items-center gap-2 self-end text-sm text-text-primary">
              <input type="checkbox" checked={onlyActionable} onChange={(e) => setOnlyActionable(e.target.checked)} className="focus-ring h-4 w-4" />
              Needs action only
            </label>
          </div>

          {visible.length === 0 ? (
            <EmptyState icon={FileText} title="No matching contracts" variant="no-results" onClearFilters={clearFilters} />
          ) : (
            <div className="overflow-x-auto rounded-inset border border-border">
              <table className="w-full text-start text-sm">
                <caption className="sr-only">Contracts, most urgent first</caption>
                <thead className="bg-bg-secondary text-text-secondary">
                  <tr>
                    {['Contract', 'Type', 'Status', 'Term', 'Next deadline', 'Latest signed PDF', ''].map((h, i) => (
                      <th key={i} scope="col" className="whitespace-nowrap px-3 py-2 text-start font-medium">{h || <span className="sr-only">Actions</span>}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {visible.map((r) => {
                    const rem = reminderFor(r, today);
                    return (
                      <tr key={r.id}>
                        <th scope="row" className="px-3 py-2 text-start font-medium text-text-primary">
                          {r.title}
                          <span className="block text-xs font-normal text-text-secondary">{r.customer_name}</span>
                        </th>
                        <td className="whitespace-nowrap px-3 py-2 text-text-primary">{TYPE_LABEL[r.contract_type]}</td>
                        <td className="px-3 py-2"><Badge tone={TONE[rem.state]}>{rem.state === 'inactive' ? STATUS_LABEL[r.status] : STATE_LABEL[rem.state]}</Badge></td>
                        <td className="whitespace-nowrap px-3 py-2 text-text-primary">
                          {r.effective_on ?? '—'} → {r.term_end_on ?? '—'}{r.auto_renew ? ' · auto-renews' : ''}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-text-primary">{rem.deadline ?? '—'}</td>
                        <td className="whitespace-nowrap px-3 py-2 text-text-primary">
                          {r.latest_version_no === null ? 'None' : `v${r.latest_version_no} · ${r.latest_signed_on ?? ''}`}
                          {r.link_count > 0 && <span className="block text-xs text-text-secondary">{r.link_count} linked {r.link_count === 1 ? 'commitment' : 'commitments'}</span>}
                        </td>
                        <td className="px-3 py-2 text-end">
                          <span className="flex justify-end gap-2">
                            <Button size="xs" variant="secondary" onClick={() => { setForm(null); setDetailId(r.id); }} aria-label={`Details for ${r.title}`}>Details</Button>
                            <Button size="xs" variant="secondary" onClick={() => { setDetailId(null); setForm(toDraft(r)); }} aria-label={`Edit ${r.title}`}>Edit</Button>
                          </span>
                        </td>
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
