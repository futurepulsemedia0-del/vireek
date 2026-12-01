/**
 * Staff — /staff/telemarketing-registrations (wrapped in <StaffRoute>).
 *
 * Tracker of state telemarketing registration / bond requirements: what each state requires (counsel decision),
 * who is responsible (Vireek or the customer), status, expiry and reminders.
 * Every row starts "not assessed". This page records decisions; it never makes one.
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { WifiOff, ClipboardList } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input, Textarea } from '@/components/ui/Input';
import { EmptyState, EmptyStateError } from '@/components/EmptyState';
import { SkeletonCardList } from '@/components/Skeleton';
import { Badge, type Tone } from '@/components/trust-pack/ui';
import { useToast } from '@/contexts/ToastContext';
import { fetchRegistrations, saveRegistration } from '@/lib/telemarketingRegistrationsApi';
import {
  ACTIONABLE, DRAFT_MESSAGES, LEVEL_LABEL, REG_STATUSES, REQUIREMENTS, REQUIREMENT_LABEL, RESPONSIBLE_LABEL, RESPONSIBLE_PARTIES,
  STATUS_LABEL, reminderFor, sortByUrgency, stateName, summarize, todayUtc, toDraft, validateDraft,
  type Draft, type DraftErrors, type ReminderLevel, type RegistrationRow,
} from '@/lib/telemarketingRegistrations';

type Load = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; rows: RegistrationRow[] };

const SELECT_CLASS = 'focus-ring min-h-11 w-full rounded-control border border-border bg-bg-primary px-3 text-sm text-text-primary';

const TONE: Record<ReminderLevel, Tone> = {
  overdue: 'bad', lapsed: 'bad', due_soon: 'warn', needs_decision: 'warn', needs_expiry: 'warn',
  needs_assessment: 'neutral', open: 'neutral', ok: 'ok', none: 'neutral',
};

function SelectField({ id, label, value, onChange, children, error }: {
  id: string; label: string; value: string; onChange: (v: string) => void; children: ReactNode; error?: string;
}) {
  return (
    <div className="w-full">
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-text-primary">{label}</label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={!!error}
        aria-describedby={error ? `${id}-error` : undefined}
        className={SELECT_CLASS}
      >
        {children}
      </select>
      {error && <p id={`${id}-error`} role="alert" className="mt-1.5 text-xs text-danger">{error}</p>}
    </div>
  );
}

function EditPanel({ row, onCancel, onSaved }: { row: RegistrationRow; onCancel: () => void; onSaved: (r: RegistrationRow) => void }) {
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
    if (submitted) setErrors(validateDraft(next)); // live re-validation after the first submit attempt
  };
  const msg = (k: keyof Draft) => (errors[k] ? DRAFT_MESSAGES[errors[k] as keyof typeof DRAFT_MESSAGES] : undefined);

  async function submit() {
    if (busy) return;
    const found = validateDraft(d);
    setSubmitted(true);
    setErrors(found);
    const first = Object.keys(found)[0] as keyof Draft | undefined;
    if (first) {
      document.getElementById(idOf(first))?.focus();
      return;
    }
    setBusy(true);
    try {
      const saved = await saveRegistration(d);
      toast(`${stateName(row.state_code)} saved`, 'success');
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
        <h2 id={`${uid}-title`} ref={headingRef} tabIndex={-1} className="mb-4 text-lg font-semibold text-text-primary focus:outline-none">
          Edit {stateName(row.state_code)}
        </h2>
        {errorCount > 0 && (
          <p role="alert" className="mb-4 rounded-inset border border-danger/30 bg-danger-subtle p-3 text-sm text-danger">
            {errorCount === 1 ? 'Fix 1 field to save.' : `Fix ${errorCount} fields to save.`}
          </p>
        )}
        <form
          noValidate
          onSubmit={(e) => { e.preventDefault(); void submit(); }}
          className="grid gap-4 sm:grid-cols-2"
        >
          <SelectField id={idOf('requirement')} label="What the state requires (counsel decision)" value={d.requirement} onChange={(v) => set('requirement', v as Draft['requirement'])} error={msg('requirement')}>
            {REQUIREMENTS.map((v) => <option key={v} value={v}>{REQUIREMENT_LABEL[v]}</option>)}
          </SelectField>
          <SelectField id={idOf('responsible_party')} label="Responsible party" value={d.responsible_party} onChange={(v) => set('responsible_party', v as Draft['responsible_party'])}>
            {RESPONSIBLE_PARTIES.map((v) => <option key={v} value={v}>{RESPONSIBLE_LABEL[v]}</option>)}
          </SelectField>
          <SelectField id={idOf('status')} label="Status" value={d.status} onChange={(v) => set('status', v as Draft['status'])}>
            {REG_STATUSES.map((v) => <option key={v} value={v}>{STATUS_LABEL[v]}</option>)}
          </SelectField>
          <Input id={idOf('registration_number')} label="Registration number" value={d.registration_number} onChange={(e) => set('registration_number', e.target.value)} error={msg('registration_number')} maxLength={80} autoComplete="off" />
          <Input id={idOf('effective_on')} label="Effective on" type="date" value={d.effective_on} onChange={(e) => set('effective_on', e.target.value)} error={msg('effective_on')} />
          <Input id={idOf('expires_on')} label="Registration expires on" type="date" value={d.expires_on} onChange={(e) => set('expires_on', e.target.value)} error={msg('expires_on')} />
          <Input id={idOf('bond_amount')} label="Bond amount (USD)" inputMode="decimal" value={d.bond_amount} onChange={(e) => set('bond_amount', e.target.value)} error={msg('bond_amount')} helperText="Only what the surety document says. Leave empty if unknown." autoComplete="off" />
          <Input id={idOf('bond_expires_on')} label="Bond expires on" type="date" value={d.bond_expires_on} onChange={(e) => set('bond_expires_on', e.target.value)} error={msg('bond_expires_on')} />
          <Input id={idOf('reminder_days')} label="Remind this many days before expiry" inputMode="numeric" value={d.reminder_days} onChange={(e) => set('reminder_days', e.target.value)} error={msg('reminder_days')} />
          <Input id={idOf('owner')} label="Owner (person or role)" value={d.owner} onChange={(e) => set('owner', e.target.value)} error={msg('owner')} maxLength={120} autoComplete="off" />
          <Input id={idOf('counsel_reviewed_on')} label="Counsel reviewed on" type="date" value={d.counsel_reviewed_on} onChange={(e) => set('counsel_reviewed_on', e.target.value)} error={msg('counsel_reviewed_on')} />
          <div className="sm:col-span-2">
            <Textarea id={idOf('legal_basis')} label="Legal basis (citation supplied by counsel)" rows={2} value={d.legal_basis} onChange={(e) => set('legal_basis', e.target.value)} error={msg('legal_basis')} helperText="TODO(counsel): leave empty until counsel provides it." />
          </div>
          <div className="sm:col-span-2">
            <Textarea id={idOf('notes')} label="Notes" rows={3} value={d.notes} onChange={(e) => set('notes', e.target.value)} error={msg('notes')} />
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

export function StaffTelemarketingRegistrationsPage() {
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('all');
  const [party, setParty] = useState('all');
  const [onlyActionable, setOnlyActionable] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const today = useMemo(() => todayUtc(), []);

  const reload = useCallback(async () => {
    setLoad({ kind: 'loading' });
    try {
      setLoad({ kind: 'ready', rows: await fetchRegistrations() });
    } catch {
      setLoad({ kind: 'error' });
    }
  }, []);
  useEffect(() => { void reload(); }, [reload]);

  const rows = load.kind === 'ready' ? load.rows : [];
  const summary = useMemo(() => summarize(rows, today), [rows, today]);
  const sorted = useMemo(() => sortByUrgency(rows, today), [rows, today]);
  const visible = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return sorted.filter((r) => {
      if (needle && !(r.state_code.toLowerCase().includes(needle) || stateName(r.state_code).toLowerCase().includes(needle))) return false;
      if (status !== 'all' && r.status !== status) return false;
      if (party !== 'all' && r.responsible_party !== party) return false;
      if (onlyActionable && !ACTIONABLE.has(reminderFor(r, today).level)) return false;
      return true;
    });
  }, [sorted, q, status, party, onlyActionable, today]);
  const clearFilters = () => { setQ(''); setStatus('all'); setParty('all'); setOnlyActionable(false); };
  const editing = rows.find((r) => r.id === editingId) ?? null;
  const reminders = sorted.filter((r) => ACTIONABLE.has(reminderFor(r, today).level));

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      <header className="mb-6">
        <h1 className="text-2xl font-semibold text-text-primary">Telemarketing registrations</h1>
        <p className="mt-1 text-sm text-text-secondary">
          Per-state registration and bond tracker: who is responsible, status, expiry and reminders.
        </p>
        <p role="note" className="mt-3 rounded-inset border border-border bg-bg-secondary p-3 text-sm text-text-secondary">
          Not legal advice. Every state starts as "not assessed". Requirements, responsibility and legal basis are filled in
          only from counsel's written answer. TODO(counsel).
        </p>
      </header>

      {load.kind === 'loading' && <div aria-busy="true"><span role="status" className="sr-only">Loading registrations</span><SkeletonCardList count={2} rows={3} /></div>}

      {load.kind === 'error' && (
        <EmptyStateError icon={WifiOff} title="Couldn't load registrations" description="Check your connection, or that you are signed in as staff, then try again." onRetry={() => void reload()} />
      )}

      {load.kind === 'ready' && rows.length === 0 && (
        <EmptyState icon={ClipboardList} title="No states in the tracker" description="The migration 20290312000000_telemarketing_registrations.sql has not been applied to this database." />
      )}

      {load.kind === 'ready' && rows.length > 0 && (
        <>
          <section aria-labelledby="tm-reminders" className="mb-6">
            <Card padding="md" interactive={false}>
              <h2 id="tm-reminders" className="text-base font-semibold text-text-primary">Reminders</h2>
              <div role="status" aria-live="polite" className="mt-2 text-sm text-text-secondary">
                {summary.actionable === 0
                  ? 'Nothing needs action right now.'
                  : `${summary.actionable} ${summary.actionable === 1 ? 'state needs' : 'states need'} action.`}{' '}
                {summary.byLevel.needs_assessment} not assessed, {summary.byLevel.ok} OK, {summary.byLevel.none} not required.
              </div>
              {reminders.length > 0 && (
                <ul className="mt-3 divide-y divide-border">
                  {reminders.map((r) => {
                    const rem = reminderFor(r, today);
                    return (
                      <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                        <span className="font-medium text-text-primary">{stateName(r.state_code)}</span>
                        <span className="flex items-center gap-2">
                          <Badge tone={TONE[rem.level]}>{LEVEL_LABEL[rem.level]}</Badge>
                          {rem.dueOn && <span className="text-text-secondary">{rem.dueOn}{rem.daysLeft !== null ? ` (${rem.daysLeft} d)` : ''}</span>}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>
          </section>

          {editing && (
            <EditPanel
              key={editing.id}
              row={editing}
              onCancel={() => setEditingId(null)}
              onSaved={(saved) => {
                setLoad((p) => (p.kind === 'ready' ? { kind: 'ready', rows: p.rows.map((x) => (x.id === saved.id ? saved : x)) } : p));
                setEditingId(null);
              }}
            />
          )}

          <div className="mb-4 grid gap-3 sm:grid-cols-4">
            <Input label="Search state" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" />
            <SelectField id="tm-f-status" label="Status" value={status} onChange={setStatus}>
              <option value="all">All</option>
              {REG_STATUSES.map((v) => <option key={v} value={v}>{STATUS_LABEL[v]}</option>)}
            </SelectField>
            <SelectField id="tm-f-party" label="Responsible" value={party} onChange={setParty}>
              <option value="all">All</option>
              {RESPONSIBLE_PARTIES.map((v) => <option key={v} value={v}>{RESPONSIBLE_LABEL[v]}</option>)}
            </SelectField>
            <label className="flex min-h-11 items-center gap-2 self-end text-sm text-text-primary">
              <input type="checkbox" checked={onlyActionable} onChange={(e) => setOnlyActionable(e.target.checked)} className="focus-ring h-4 w-4" />
              Needs action only
            </label>
          </div>

          {visible.length === 0 ? (
            <EmptyState icon={ClipboardList} title="No matching states" variant="no-results" onClearFilters={clearFilters} />
          ) : (
            <div className="overflow-x-auto rounded-inset border border-border">
              <table className="w-full text-start text-sm">
                <caption className="sr-only">Telemarketing registration status by state, most urgent first</caption>
                <thead className="bg-bg-secondary text-text-secondary">
                  <tr>
                    {['State', 'Requires', 'Responsible', 'Status', 'Registration no.', 'Next expiry', 'Reminder', ''].map((h, i) => (
                      <th key={i} scope="col" className="whitespace-nowrap px-3 py-2 text-start font-medium">{h || <span className="sr-only">Actions</span>}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {visible.map((r) => {
                    const rem = reminderFor(r, today);
                    return (
                      <tr key={r.id}>
                        <th scope="row" className="whitespace-nowrap px-3 py-2 text-start font-medium text-text-primary">{stateName(r.state_code)} <span className="text-text-secondary">({r.state_code})</span></th>
                        <td className="px-3 py-2 text-text-primary">{REQUIREMENT_LABEL[r.requirement]}</td>
                        <td className="px-3 py-2 text-text-primary">{RESPONSIBLE_LABEL[r.responsible_party]}</td>
                        <td className="px-3 py-2 text-text-primary">{STATUS_LABEL[r.status]}</td>
                        <td className="px-3 py-2 text-text-primary">{r.registration_number ?? '—'}</td>
                        <td className="whitespace-nowrap px-3 py-2 text-text-primary">{rem.dueOn ?? '—'}</td>
                        <td className="px-3 py-2"><Badge tone={TONE[rem.level]}>{LEVEL_LABEL[rem.level]}</Badge></td>
                        <td className="px-3 py-2 text-end">
                          <Button size="xs" variant="secondary" onClick={() => setEditingId(r.id)} aria-label={`Edit ${stateName(r.state_code)}`}>Edit</Button>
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
