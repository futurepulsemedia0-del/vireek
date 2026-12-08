/**
 * Staff — /staff/contract-commitments (wrapped in <StaffRoute>).
 *
 * Contract-commitments register: per customer, the SLA, DPA version, data-residency region, renewal date and notice
 * period Vireek committed to. Staff-only (RLS); the UI gate is a convenience. Renewal alerts (90/60/30 days) come from
 * the database job `contract_commitments_check_renewals`. Not legal advice and not a source of truth for the contract
 * itself: it records what staff entered. Schema: docs/registers/commitments.schema.json.
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import { FileText, WifiOff } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input, Textarea } from '@/components/ui/Input';
import { EmptyState, EmptyStateError } from '@/components/EmptyState';
import { SkeletonCardList } from '@/components/Skeleton';
import { Badge, type Tone } from '@/components/trust-pack/ui';
import { useToast } from '@/contexts/ToastContext';
import { fetchCommitments, importCommitments, saveCommitment } from '@/lib/contractCommitmentsApi';
import {
  ATTENTION_LABEL, COMMITMENT_STATUSES, COMMITMENT_STATUS_LABEL, CSV_COLUMNS, ERROR_MESSAGES, MAX_IMPORT_BYTES, REGION_SUGGESTIONS,
  attentionFor, commitmentsToCsv, countNeedingAction, emptyDraft, parseImport, sortByAttention, todayUtc, toDraft, validateDraft,
  type AttentionLevel, type CommitmentRow, type Draft, type DraftErrors, type ImportResult,
} from '@/lib/contractCommitments';
import { downloadCsvFile } from '@/lib/registerCsv';

type Load = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; rows: CommitmentRow[] };

const SELECT_CLASS = 'focus-ring min-h-11 w-full rounded-control border border-border bg-bg-primary px-3 text-sm text-text-primary';
const TONE: Record<AttentionLevel, Tone> = {
  lapsed: 'bad', notice_passed: 'bad', renews_30: 'warn', renews_60: 'warn', renews_90: 'neutral', no_date: 'neutral', ok: 'ok', inactive: 'neutral',
};
const MAX_ERRORS_SHOWN = 20;

function SelectField({ id, label, value, onChange, children }: { id: string; label: string; value: string; onChange: (v: string) => void; children: ReactNode }) {
  return (
    <div className="w-full">
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-text-primary">{label}</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={SELECT_CLASS}>{children}</select>
    </div>
  );
}

function EditPanel({ initial, onCancel, onSaved }: { initial: Draft; onCancel: () => void; onSaved: (r: CommitmentRow) => void }) {
  const { toast } = useToast();
  const uid = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [d, setD] = useState<Draft>(initial);
  const [errors, setErrors] = useState<DraftErrors>({});
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const idOf = (k: keyof Draft) => `${uid}-${k}`;
  const isNew = initial.id === '';

  useEffect(() => { headingRef.current?.focus(); }, []);

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => {
    const next = { ...d, [k]: v };
    setD(next);
    if (submitted) setErrors(validateDraft(next));
  };
  const msg = (k: keyof Draft) => (errors[k] ? ERROR_MESSAGES[errors[k] as keyof typeof ERROR_MESSAGES] : undefined);

  async function submit() {
    if (busy) return;
    const found = validateDraft(d);
    setSubmitted(true);
    setErrors(found);
    const first = Object.keys(found)[0] as keyof Draft | undefined;
    if (first) { document.getElementById(idOf(first))?.focus(); return; }
    setBusy(true);
    try {
      const saved = await saveCommitment(d);
      toast(`${saved.customer_name} saved`, 'success');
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
          {isNew ? 'Add commitment' : `Edit ${initial.customer_name}`}
        </h2>
        {errorCount > 0 && (
          <p role="alert" className="mb-4 rounded-inset border border-danger/30 bg-danger-subtle p-3 text-sm text-danger">
            {errorCount === 1 ? 'Fix 1 field to save.' : `Fix ${errorCount} fields to save.`}
          </p>
        )}
        <form noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }} className="grid gap-4 sm:grid-cols-2">
          <Input id={idOf('customer_name')} label="Customer" value={d.customer_name} onChange={(e) => set('customer_name', e.target.value)} error={msg('customer_name')} maxLength={160} autoComplete="off" />
          <Input id={idOf('contract_ref')} label="Contract reference" value={d.contract_ref} onChange={(e) => set('contract_ref', e.target.value)} error={msg('contract_ref')} helperText="Needed only if the customer has more than one contract." maxLength={200} autoComplete="off" />
          <Input id={idOf('sla_summary')} label="SLA" value={d.sla_summary} onChange={(e) => set('sla_summary', e.target.value)} error={msg('sla_summary')} helperText="As written in the contract. Leave empty if unknown." maxLength={500} autoComplete="off" />
          <Input id={idOf('dpa_version')} label="DPA version" value={d.dpa_version} onChange={(e) => set('dpa_version', e.target.value)} error={msg('dpa_version')} maxLength={80} autoComplete="off" />
          <div>
            <Input id={idOf('residency_region')} label="Residency region" value={d.residency_region} onChange={(e) => set('residency_region', e.target.value)} error={msg('residency_region')} list={`${uid}-regions`} maxLength={60} autoComplete="off" />
            <datalist id={`${uid}-regions`}>{REGION_SUGGESTIONS.map((r) => <option key={r} value={r} />)}</datalist>
          </div>
          <Input id={idOf('renewal_date')} label="Renewal date" type="date" value={d.renewal_date} onChange={(e) => set('renewal_date', e.target.value)} error={msg('renewal_date')} />
          <Input id={idOf('notice_period_days')} label="Notice period (days)" inputMode="numeric" value={d.notice_period_days} onChange={(e) => set('notice_period_days', e.target.value)} error={msg('notice_period_days')} helperText="Days before the renewal date by which notice must be given." />
          <SelectField id={idOf('auto_renews')} label="Renews automatically" value={d.auto_renews} onChange={(v) => set('auto_renews', v)}>
            <option value="no">No</option>
            <option value="yes">Yes</option>
          </SelectField>
          <SelectField id={idOf('status')} label="Status" value={d.status} onChange={(v) => set('status', v)}>
            {COMMITMENT_STATUSES.map((v) => <option key={v} value={v}>{COMMITMENT_STATUS_LABEL[v]}</option>)}
          </SelectField>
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

function ImportPanel({ onCancel, onImported }: { onCancel: () => void; onImported: () => void }) {
  const { toast } = useToast();
  const uid = useId();
  const [result, setResult] = useState<ImportResult | null>(null);
  const [fileName, setFileName] = useState('');
  const [busy, setBusy] = useState(false);

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    if (file.size > MAX_IMPORT_BYTES) {
      setResult({ rows: [], errors: [{ row: 0, field: 'file', message: `The file is larger than ${MAX_IMPORT_BYTES / 1_000_000} MB.` }], total: 0 });
      return;
    }
    try { setResult(parseImport(await file.text())); } catch { setResult({ rows: [], errors: [{ row: 0, field: 'file', message: 'Could not read this file.' }], total: 0 }); }
  }

  async function run() {
    if (busy || !result || result.errors.length > 0 || result.rows.length === 0) return;
    setBusy(true);
    try {
      const s = await importCommitments(result.rows);
      toast(`Imported: ${s.inserted} new, ${s.updated} updated`, 'success');
      onImported();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Import failed. Nothing was changed.', 'error');
    } finally {
      setBusy(false);
    }
  }

  const errors = result?.errors ?? [];
  return (
    <section aria-labelledby={`${uid}-title`} className="mb-6">
      <Card padding="md" interactive={false}>
        <h2 id={`${uid}-title`} className="mb-2 text-lg font-semibold text-text-primary">Import from CSV</h2>
        <p className="mb-4 text-sm text-text-secondary">
          Columns: {CSV_COLUMNS.join(', ')}. Only customer_name is required; dates are YYYY-MM-DD. A row whose customer and contract_ref already exist
          updates that commitment. If any row is invalid, nothing is imported.
        </p>
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <label htmlFor={`${uid}-file`} className="text-sm font-medium text-text-primary">CSV file</label>
          <input id={`${uid}-file`} type="file" accept=".csv,text/csv" onChange={(e) => void onFile(e)} className="focus-ring text-sm text-text-primary" />
          <Button size="xs" variant="secondary" onClick={() => downloadCsvFile('contract-commitments-template.csv', `${CSV_COLUMNS.join(',')}\r\n`)}>Download template</Button>
        </div>
        <div aria-live="polite">
          {result && errors.length === 0 && <p className="mb-4 text-sm text-text-primary">{fileName}: {result.rows.length} {result.rows.length === 1 ? 'row is' : 'rows are'} ready to import.</p>}
          {errors.length > 0 && (
            <div role="alert" className="mb-4 rounded-inset border border-danger/30 bg-danger-subtle p-3 text-sm text-danger">
              <p className="font-medium">{fileName}: {errors.length === 1 ? '1 problem' : `${errors.length} problems`} found. Nothing was imported.</p>
              <ul className="mt-2 list-disc ps-5">
                {errors.slice(0, MAX_ERRORS_SHOWN).map((er, i) => <li key={i}>{er.row > 0 ? `Row ${er.row}, ${er.field}: ` : ''}{er.message}</li>)}
              </ul>
              {errors.length > MAX_ERRORS_SHOWN && <p className="mt-2">And {errors.length - MAX_ERRORS_SHOWN} more.</p>}
            </div>
          )}
        </div>
        <div className="flex flex-wrap gap-3">
          <Button onClick={() => void run()} loading={busy} loadingLabel="Importing" disabled={!result || errors.length > 0 || result.rows.length === 0}>
            {result && errors.length === 0 && result.rows.length > 0 ? `Import ${result.rows.length} ${result.rows.length === 1 ? 'row' : 'rows'}` : 'Import'}
          </Button>
          <Button variant="secondary" onClick={onCancel} disabled={busy}>Close</Button>
        </div>
      </Card>
    </section>
  );
}

export function StaffContractCommitmentsPage() {
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [panel, setPanel] = useState<{ kind: 'none' } | { kind: 'edit'; draft: Draft } | { kind: 'import' }>({ kind: 'none' });
  const today = useMemo(() => todayUtc(), []);

  const reload = useCallback(async () => {
    setLoad({ kind: 'loading' });
    try { setLoad({ kind: 'ready', rows: await fetchCommitments() }); } catch { setLoad({ kind: 'error' }); }
  }, []);
  useEffect(() => { void reload(); }, [reload]);

  const rows = load.kind === 'ready' ? load.rows : [];
  const sorted = useMemo(() => sortByAttention(rows, today), [rows, today]);
  const needing = useMemo(() => countNeedingAction(rows, today), [rows, today]);

  const upsertRow = (saved: CommitmentRow) =>
    setLoad((p) => {
      if (p.kind !== 'ready') return p;
      return { kind: 'ready', rows: p.rows.some((x) => x.id === saved.id) ? p.rows.map((x) => (x.id === saved.id ? saved : x)) : [...p.rows, saved] };
    });

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      <header className="mb-6">
        <h1 className="text-2xl font-semibold text-text-primary">Contract commitments</h1>
        <p className="mt-1 text-sm text-text-secondary">Per customer: SLA, DPA version, residency region, renewal date and notice period. Staff are alerted 90, 60 and 30 days before each renewal date.</p>
        <p role="note" className="mt-3 rounded-inset border border-border bg-bg-secondary p-3 text-sm text-text-secondary">
          This register holds what staff entered. It is not the contract and not legal advice; check the signed contract before acting on a date. TODO(owner): the
          list of SLA tiers and DPA version labels.
        </p>
      </header>

      {load.kind === 'loading' && <div aria-busy="true"><span role="status" className="sr-only">Loading commitments</span><SkeletonCardList count={2} rows={3} /></div>}

      {load.kind === 'error' && (
        <EmptyStateError icon={WifiOff} title="Couldn't load commitments" description="Check your connection, or that you are signed in as staff, then try again." onRetry={() => void reload()} />
      )}

      {load.kind === 'ready' && (
        <>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div role="status" aria-live="polite" className="text-sm text-text-secondary">
              {needing === 0 ? 'No commitment needs action right now.' : `${needing} ${needing === 1 ? 'commitment needs' : 'commitments need'} action.`}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="xs" onClick={() => setPanel({ kind: 'edit', draft: emptyDraft() })}>Add commitment</Button>
              <Button size="xs" variant="secondary" onClick={() => setPanel({ kind: 'import' })}>Import CSV</Button>
              <Button size="xs" variant="secondary" disabled={rows.length === 0} onClick={() => downloadCsvFile(`contract-commitments-${today}.csv`, commitmentsToCsv(rows, today))}>Export CSV</Button>
            </div>
          </div>

          {panel.kind === 'edit' && (
            <EditPanel key={panel.draft.id || 'new'} initial={panel.draft} onCancel={() => setPanel({ kind: 'none' })} onSaved={(saved) => { upsertRow(saved); setPanel({ kind: 'none' }); }} />
          )}
          {panel.kind === 'import' && <ImportPanel onCancel={() => setPanel({ kind: 'none' })} onImported={() => { setPanel({ kind: 'none' }); void reload(); }} />}

          {rows.length === 0 ? (
            <EmptyState icon={FileText} title="No commitments yet" description="Add a customer by hand, or import a CSV." />
          ) : (
            <div className="overflow-x-auto rounded-inset border border-border">
              <table className="w-full text-start text-sm">
                <caption className="sr-only">Customer contract commitments, most urgent first</caption>
                <thead className="bg-bg-secondary text-text-secondary">
                  <tr>
                    {['Customer', 'Contract', 'SLA', 'DPA', 'Region', 'Renewal', 'Notice by', 'Status', ''].map((h, i) => (
                      <th key={i} scope="col" className="whitespace-nowrap px-3 py-2 text-start font-medium">{h || <span className="sr-only">Actions</span>}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {sorted.map((r) => {
                    const a = attentionFor(r, today);
                    return (
                      <tr key={r.id}>
                        <th scope="row" className="px-3 py-2 text-start font-medium text-text-primary">{r.customer_name}</th>
                        <td className="px-3 py-2 text-text-primary">{r.contract_ref ?? '—'}</td>
                        <td className="px-3 py-2 text-text-primary">{r.sla_summary ?? '—'}</td>
                        <td className="px-3 py-2 text-text-primary">{r.dpa_version ?? '—'}</td>
                        <td className="px-3 py-2 text-text-primary">{r.residency_region ?? '—'}</td>
                        <td className="whitespace-nowrap px-3 py-2 text-text-primary">{r.renewal_date ?? '—'}{r.auto_renews && r.renewal_date ? ' (auto)' : ''}</td>
                        <td className="whitespace-nowrap px-3 py-2 text-text-primary">{a.noticeBy ?? '—'}</td>
                        <td className="px-3 py-2"><Badge tone={TONE[a.level]}>{ATTENTION_LABEL[a.level]}</Badge></td>
                        <td className="px-3 py-2 text-end"><Button size="xs" variant="secondary" onClick={() => setPanel({ kind: 'edit', draft: toDraft(r) })} aria-label={`Edit ${r.customer_name}`}>Edit</Button></td>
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
