import { useCallback, useEffect, useMemo, useState } from 'react';
import { Building2, Loader2, Upload } from 'lucide-react';
import { DashboardLayout } from '@/components/DashboardNav';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { EmptyState, EmptyStateError } from '@/components/EmptyState';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import {
  CLAIM_STATUSES,
  CLAIM_STATUS_LABEL,
  IMPORT_FIELDS,
  MAX_CSV_BYTES,
  REJECT_LABEL,
  buildImportRows,
  canManagePayerClaims,
  formatCents,
  importPayerClaims,
  listPayerClaims,
  listPayers,
  parseCsv,
  savePayer,
  suggestMapping,
  type ClaimListRow,
  type ClaimStatus,
  type ColumnMapping,
  type ImportResult,
  type ParsedCsv,
  type Payer,
} from '@/lib/payerClaims';

const selectClass =
  'focus-ring w-full rounded-xl border border-border bg-bg-primary px-3 py-2 text-sm text-text-primary transition-colors focus-visible:border-accent';

function ImportPanel({ payers, onDone }: { payers: Payer[]; onDone: () => void }) {
  const { toast } = useToast();
  const [payerId, setPayerId] = useState('');
  const [parsed, setParsed] = useState<ParsedCsv | null>(null);
  const [fileName, setFileName] = useState('');
  const [mapping, setMapping] = useState<ColumnMapping | null>(null);
  const [preview, setPreview] = useState<ImportResult | null>(null);
  const [busy, setBusy] = useState(false);

  const built = useMemo(() => (parsed && mapping ? buildImportRows(parsed, mapping) : null), [parsed, mapping]);

  async function onFile(file: File | undefined) {
    setPreview(null);
    if (!file) return;
    if (file.size > MAX_CSV_BYTES) return toast('That file is too large (limit 1 MB).', 'error');
    const result = parseCsv(await file.text());
    if (result.error) {
      setParsed(null);
      setMapping(null);
      return toast(result.error, 'error');
    }
    setFileName(file.name);
    setParsed(result);
    setMapping(suggestMapping(result.headers));
  }

  async function run(dryRun: boolean) {
    if (!built || built.mappingError || !payerId || built.rows.length === 0) return;
    setBusy(true);
    try {
      const res = await importPayerClaims(payerId, built.rows, dryRun);
      if (dryRun) setPreview(res);
      else {
        setPreview(res);
        toast(`Imported: ${res.created} created, ${res.updated} updated, ${res.unchanged} unchanged`, 'success');
        onDone();
      }
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Import failed.', 'error');
    } finally {
      setBusy(false);
    }
  }

  const clientRejects = built?.rejected ?? [];
  const serverRejects = preview?.rejected ?? [];

  return (
    <section className="space-y-4 rounded-2xl border border-border p-4 sm:p-6" aria-label="Import claims from CSV">
      <div>
        <h2 className="text-lg font-semibold text-text-primary">Import from CSV</h2>
        <p className="text-sm text-text-secondary">
          Export a CSV from the payer’s own portal or statement, then tell us which column is which. Rows update an existing claim only when the
          authorization number matches exactly. To create a new claim from a row, include the Vireek job ID. Nothing is guessed.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-xs text-text-secondary">
          Payer
          <select className={`${selectClass} mt-1`} value={payerId} onChange={(e) => { setPayerId(e.target.value); setPreview(null); }}>
            <option value="">Choose a payer…</option>
            {payers.filter((p) => p.is_active).map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </label>
        <label className="block text-xs text-text-secondary">
          CSV file
          <input type="file" accept=".csv,text/csv" className="mt-1 block w-full text-sm text-text-primary" onChange={(e) => void onFile(e.target.files?.[0])} />
        </label>
      </div>

      {parsed && mapping && (
        <>
          <p className="text-xs text-text-secondary">
            {fileName}: {parsed.rows.length} rows, {parsed.headers.length} columns
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            {IMPORT_FIELDS.map((f) => (
              <label key={f.field} className="block text-xs text-text-secondary">
                {f.label}{f.required ? ' *' : ''}
                <select
                  className={`${selectClass} mt-1`}
                  value={mapping[f.field]}
                  onChange={(e) => { setMapping({ ...mapping, [f.field]: e.target.value }); setPreview(null); }}
                >
                  <option value="">{f.required ? 'Choose a column…' : 'Not in the file'}</option>
                  {parsed.headers.map((h) => (
                    <option key={h} value={h}>{h}</option>
                  ))}
                </select>
              </label>
            ))}
          </div>

          {built?.mappingError ? (
            <p className="text-sm text-danger" role="alert">{built.mappingError}</p>
          ) : (
            <p className="text-sm text-text-secondary" role="status">
              {built?.rows.length ?? 0} rows ready to check{clientRejects.length > 0 ? `, ${clientRejects.length} will be skipped` : ''}.
            </p>
          )}

          {(clientRejects.length > 0 || serverRejects.length > 0) && (
            <details className="rounded-lg bg-bg-tertiary p-3 text-sm">
              <summary className="cursor-pointer font-medium text-text-primary">
                Skipped rows ({clientRejects.length + serverRejects.length})
              </summary>
              <ul className="mt-2 space-y-1 text-text-secondary">
                {[...clientRejects, ...serverRejects].map((r, i) => (
                  <li key={`${r.row}-${i}`}>Row {r.row}: {REJECT_LABEL[r.reason] ?? r.reason}</li>
                ))}
              </ul>
            </details>
          )}

          {preview && (
            <p className="rounded-lg bg-bg-tertiary p-3 text-sm text-text-primary" role="status">
              {preview.dry_run ? 'Preview (nothing saved yet): ' : 'Saved: '}
              {preview.created} to create, {preview.updated} to update, {preview.unchanged} unchanged.
            </p>
          )}

          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="secondary"
              loading={busy}
              disabled={!payerId || !built || !!built.mappingError || built.rows.length === 0}
              disabledReason={!payerId ? 'Choose a payer first.' : 'Map the authorization column and include at least one valid row.'}
              onClick={() => void run(true)}
            >
              Preview
            </Button>
            <Button
              type="button"
              loading={busy}
              disabled={!preview?.dry_run || (preview.created + preview.updated === 0)}
              disabledReason="Run a preview with at least one change first."
              onClick={() => void run(false)}
            >
              <Upload size={14} aria-hidden="true" /> Import
            </Button>
          </div>
        </>
      )}
    </section>
  );
}

export function PayerClaimsPage() {
  const { isOwner, permissions } = useAuth();
  const { toast } = useToast();
  const allowed = canManagePayerClaims(isOwner, permissions);
  const [payers, setPayers] = useState<Payer[] | null>(null);
  const [claims, setClaims] = useState<ClaimListRow[] | null>(null);
  const [filter, setFilter] = useState<ClaimStatus | ''>('');
  const [error, setError] = useState<string | null>(null);
  const [newName, setNewName] = useState('');
  const [adding, setAdding] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [p, c] = await Promise.all([listPayers(), listPayerClaims(filter)]);
      setPayers(p);
      setClaims(c);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load payer claims.');
    }
  }, [filter]);

  useEffect(() => {
    if (allowed) void load();
  }, [allowed, load]);

  async function addPayer() {
    if (!newName.trim()) return;
    setAdding(true);
    try {
      await savePayer(null, newName);
      setNewName('');
      await load();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not add the payer.', 'error');
    } finally {
      setAdding(false);
    }
  }

  async function toggle(p: Payer) {
    try {
      await savePayer(p.id, p.name, !p.is_active);
      await load();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not update.', 'error');
    }
  }

  return (
    <DashboardLayout activeLabel="Payer Claims">
      <div className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6">
        <header>
          <h1 className="text-2xl font-semibold text-text-primary">Payer claims</h1>
          <p className="text-sm text-text-secondary">
            Track home-warranty jobs: payer, authorization number, approved amount and claim status. Entered by hand or imported from a CSV. No payer
            system is connected.
          </p>
        </header>

        {!allowed ? (
          <EmptyState icon={Building2} title="No access" description="Payer claims are visible to the account owner and team members who can view billing." />
        ) : error ? (
          <EmptyStateError icon={Building2} title="Could not load payer claims" description={error} onRetry={() => void load()} />
        ) : payers === null || claims === null ? (
          <p className="flex items-center gap-2 text-sm text-text-secondary" role="status">
            <Loader2 size={16} className="animate-spin" aria-hidden="true" /> Loading…
          </p>
        ) : (
          <>
            <section className="space-y-3 rounded-2xl border border-border p-4 sm:p-6" aria-label="Payers">
              <h2 className="text-lg font-semibold text-text-primary">Payers</h2>
              <div className="flex items-end gap-2">
                <div className="flex-1">
                  <Input label="Add a payer (company name)" value={newName} maxLength={120} onChange={(e) => setNewName(e.target.value)} />
                </div>
                <Button type="button" loading={adding} disabled={!newName.trim()} onClick={() => void addPayer()}>
                  Add
                </Button>
              </div>
              {payers.length === 0 ? (
                <p className="text-sm text-text-secondary">No payers yet. Type the company name exactly as you want it to appear.</p>
              ) : (
                <ul className="divide-y divide-border/70">
                  {payers.map((p) => (
                    <li key={p.id} className="flex items-center gap-3 py-2">
                      <span className="min-w-0 flex-1 break-words text-sm text-text-primary">
                        {p.name} {!p.is_active && <span className="ml-2 rounded-full bg-bg-tertiary px-2 py-0.5 text-xs text-text-secondary">Inactive</span>}
                      </span>
                      <Button type="button" variant="ghost" size="sm" onClick={() => void toggle(p)}>
                        {p.is_active ? 'Deactivate' : 'Activate'}
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {payers.some((p) => p.is_active) && <ImportPanel payers={payers} onDone={() => void load()} />}

            <section className="space-y-3" aria-label="Claims">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-lg font-semibold text-text-primary">Claims</h2>
                <label className="text-xs text-text-secondary">
                  <span className="sr-only">Filter by status</span>
                  <select className={selectClass} value={filter} onChange={(e) => setFilter(e.target.value as ClaimStatus | '')}>
                    <option value="">All statuses</option>
                    {CLAIM_STATUSES.map((s) => (
                      <option key={s} value={s}>{CLAIM_STATUS_LABEL[s]}</option>
                    ))}
                  </select>
                </label>
              </div>
              {claims.length === 0 ? (
                <EmptyState icon={Building2} title="No claims yet" description="Add a payer to a job from the job’s details, or import a CSV." />
              ) : (
                <div className="overflow-x-auto rounded-2xl border border-border">
                  <table className="w-full min-w-[640px] text-left text-sm">
                    <caption className="sr-only">Payer claims</caption>
                    <thead className="bg-bg-tertiary text-xs text-text-secondary">
                      <tr>
                        <th scope="col" className="p-3">Customer</th>
                        <th scope="col" className="p-3">Payer</th>
                        <th scope="col" className="p-3">Authorization</th>
                        <th scope="col" className="p-3 text-right">Approved</th>
                        <th scope="col" className="p-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/70">
                      {claims.map((c) => (
                        <tr key={c.id}>
                          <td className="p-3 text-text-primary">
                            <a className="text-accent underline" href={`/dashboard/jobs?job=${c.job_id}`}>{c.jobs?.customer_name ?? 'Job'}</a>
                          </td>
                          <td className="p-3 text-text-secondary">{c.payers?.name ?? '—'}</td>
                          <td className="p-3 text-text-secondary">{c.authorization_number ?? '—'}</td>
                          <td className="p-3 text-right text-text-primary">{formatCents(c.approved_amount_cents)}</td>
                          <td className="p-3 text-text-secondary">{CLAIM_STATUS_LABEL[c.claim_status]}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </DashboardLayout>
  );
}
