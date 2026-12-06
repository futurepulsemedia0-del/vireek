/**
 * 1099 reporting — /dashboard/tax-1099
 * Yearly totals paid to contractors / vendors / partners, W-9 details, encrypted TIN collection and an IRS-oriented CSV export.
 * Preparation only: Vireek never files anything with the IRS or sends forms to recipients.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, FileSpreadsheet, Lock, Plus, RefreshCw, ShieldAlert, X } from 'lucide-react';
import { DashboardLayout } from '@/components/DashboardNav';
import { Button } from '@/components/ui/Button';
import { EmptyState, EmptyStateError } from '@/components/EmptyState';
import { SkeletonStatGrid } from '@/components/Skeleton';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { useFocusTrap, useEscapeToClose } from '@/lib/a11y/focusTrap';
import { downloadCsv } from '@/lib/taxCenter';
import { TONE_CLASS, formatMoney } from '@/lib/paymentPlans';
import {
  CLASSIFICATION_LABEL, FLAG_LABEL, addManualPayment, clearTaxPayeeTin, createTaxPayee, exportFiling, fetchTaxPayees, fetchTaxReport, maskTin, normalizeThresholdInput,
  saveTin, setThreshold, summarizeReport, syncTaxPayees, updateTaxPayee, type TaxClassification, type TaxPayeeRow, type TaxReport,
} from '@/lib/tax1099';

const input = 'focus-ring min-h-11 w-full rounded-lg border border-border bg-bg-primary px-3 text-sm text-text-primary';

function Kpi({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: 'danger' | 'warning' }) {
  const c = tone === 'danger' ? 'text-danger' : tone === 'warning' ? 'text-warning' : 'text-text-primary';
  return (
    <div className="rounded-2xl border border-border bg-bg-secondary p-4">
      <p className="text-[10px] font-medium uppercase tracking-wide text-text-secondary">{label}</p>
      <p className={`mt-1 text-xl font-semibold ${c}`}>{value}</p>
      {hint && <p className="mt-0.5 text-[11px] text-text-secondary">{hint}</p>}
    </div>
  );
}

function Field({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return <div><label htmlFor={id} className="mb-1 block text-xs font-medium text-text-primary">{label}</label>{children}</div>;
}

function PayeeDialog({ payee, onClose, onSaved }: { payee: TaxPayeeRow | null; onClose: () => void; onSaved: () => void }) {
  const { toast } = useToast();
  const ref = useFocusTrap(true);
  useEscapeToClose(true, onClose);
  const [f, setF] = useState({
    legal_name: payee?.legal_name ?? '', business_name: payee?.business_name ?? '', tax_classification: (payee?.tax_classification ?? 'unknown') as TaxClassification,
    report_1099: payee?.report_1099 ?? 'auto', address_line1: payee?.address_line1 ?? '', address_line2: payee?.address_line2 ?? '', city: payee?.city ?? '',
    state: payee?.state ?? '', postal_code: payee?.postal_code ?? '', email: payee?.email ?? '', w9_received_on: payee?.w9_received_on ?? '', backup_withholding: payee?.backup_withholding ?? false,
  });
  const [tinType, setTinType] = useState<'ssn' | 'ein'>(payee?.tin_type ?? 'ssn');
  const [tin, setTin] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((p) => ({ ...p, [k]: e.target.type === 'checkbox' ? (e.target as HTMLInputElement).checked : e.target.value }));

  const save = async () => {
    setBusy(true);
    try {
      const patch = { ...f, state: f.state.toUpperCase(), w9_received_on: f.w9_received_on || '' };
      const id = payee ? (await updateTaxPayee(payee.id, patch), payee.id) : await createTaxPayee(patch);
      if (tin.trim()) await saveTin(id, tin, tinType);
      setTin('');
      toast('Payee saved', 'success'); onSaved(); onClose();
    } catch (e) { toast(e instanceof Error ? e.message : 'Could not save.', 'error'); } finally { setBusy(false); }
  };
  const removeTin = async () => {
    if (!payee) return;
    setBusy(true);
    try { await clearTaxPayeeTin(payee.id); toast('TIN removed', 'success'); onSaved(); onClose(); } catch (e) { toast(e instanceof Error ? e.message : 'Could not remove the TIN.', 'error'); } finally { setBusy(false); }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-overlay/50 p-4 backdrop-blur-sm" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label={payee ? `W-9 details for ${payee.legal_name}` : 'New payee'} className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-border bg-bg-primary p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-lg font-semibold text-text-primary">{payee ? 'W-9 details' : 'New payee'}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="focus-ring rounded-lg p-2 text-text-secondary hover:bg-bg-tertiary"><X className="h-5 w-5" /></button>
        </div>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field id="tx-name" label="Legal name (as on W-9)"><input id="tx-name" className={input} value={f.legal_name} maxLength={200} onChange={set('legal_name')} /></Field>
          <Field id="tx-biz" label="Business name / DBA"><input id="tx-biz" className={input} value={f.business_name} maxLength={200} onChange={set('business_name')} /></Field>
          <Field id="tx-class" label="Tax classification">
            <select id="tx-class" className={input} value={f.tax_classification} onChange={set('tax_classification')}>{Object.entries(CLASSIFICATION_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          </Field>
          <Field id="tx-rep" label="1099 reporting">
            <select id="tx-rep" className={input} value={f.report_1099} onChange={set('report_1099')}>
              <option value="auto">Automatic (corporations are exempt)</option><option value="always">Always report</option><option value="never">Never report</option>
            </select>
          </Field>
          <Field id="tx-a1" label="Address line 1"><input id="tx-a1" className={input} value={f.address_line1} maxLength={200} autoComplete="off" onChange={set('address_line1')} /></Field>
          <Field id="tx-a2" label="Address line 2"><input id="tx-a2" className={input} value={f.address_line2} maxLength={200} autoComplete="off" onChange={set('address_line2')} /></Field>
          <Field id="tx-city" label="City"><input id="tx-city" className={input} value={f.city} maxLength={100} onChange={set('city')} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field id="tx-state" label="State"><input id="tx-state" className={input} value={f.state} maxLength={2} onChange={set('state')} /></Field>
            <Field id="tx-zip" label="ZIP"><input id="tx-zip" className={input} value={f.postal_code} maxLength={10} inputMode="numeric" onChange={set('postal_code')} /></Field>
          </div>
          <Field id="tx-email" label="Email (for sending their copy)"><input id="tx-email" type="email" className={input} value={f.email} maxLength={320} onChange={set('email')} /></Field>
          <Field id="tx-w9" label="W-9 received on"><input id="tx-w9" type="date" className={input} value={f.w9_received_on} onChange={set('w9_received_on')} /></Field>
        </div>
        <label className="mt-3 flex min-h-11 items-center gap-2 text-sm text-text-primary"><input type="checkbox" className="h-5 w-5" checked={f.backup_withholding} onChange={set('backup_withholding')} /> Backup withholding applies (IRS notice received)</label>

        <fieldset className="mt-4 rounded-xl border border-border p-3">
          <legend className="px-1 text-xs font-semibold text-text-primary">Taxpayer ID (stored encrypted)</legend>
          <p className="mb-2 text-xs text-text-secondary">On file: {maskTin(payee?.tin_type ?? null, payee?.tin_last4 ?? null)}. The full number is never shown again.</p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[8rem_1fr]">
            <Field id="tx-tt" label="Type"><select id="tx-tt" className={input} value={tinType} onChange={(e) => setTinType(e.target.value as 'ssn' | 'ein')}><option value="ssn">SSN</option><option value="ein">EIN</option></select></Field>
            <Field id="tx-tin" label={payee?.tin_last4 ? 'Replace TIN (leave blank to keep)' : 'TIN'}>
              <input id="tx-tin" className={input} value={tin} onChange={(e) => setTin(e.target.value)} inputMode="numeric" autoComplete="off" spellCheck={false} maxLength={11} placeholder="9 digits" />
            </Field>
          </div>
        </fieldset>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
          <div>{payee?.tin_last4 && <Button size="sm" variant="ghost" className="text-danger" disabled={busy} onClick={() => void removeTin()}>Remove TIN</Button>}</div>
          <div className="flex gap-2"><Button size="sm" variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button><Button size="sm" onClick={() => void save()} disabled={busy || !f.legal_name.trim()}>{busy ? 'Saving…' : 'Save'}</Button></div>
        </div>
      </div>
    </div>
  );
}

function ManualPaymentDialog({ payees, year, onClose, onSaved }: { payees: TaxPayeeRow[]; year: number; onClose: () => void; onSaved: () => void }) {
  const { toast } = useToast();
  const ref = useFocusTrap(true);
  useEscapeToClose(true, onClose);
  const [payeeId, setPayeeId] = useState(payees[0]?.id ?? '');
  const [paidOn, setPaidOn] = useState(() => (new Date().getFullYear() === year ? new Date().toISOString().slice(0, 10) : `${year}-12-31`));
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('nonemployee_compensation');
  const [method, setMethod] = useState('check');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const cents = normalizeThresholdInput(amount);
  const valid = !!payeeId && !!cents && cents > 0 && !!paidOn;
  const submit = async () => {
    if (!valid || !cents) return;
    setBusy(true);
    try { await addManualPayment({ payeeId, paidOn, cents, category, method, note }); toast('Payment added', 'success'); onSaved(); onClose(); }
    catch (e) { toast(e instanceof Error ? e.message : 'Could not add the payment.', 'error'); } finally { setBusy(false); }
  };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-overlay/50 p-4 backdrop-blur-sm" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label="Add a payment" className="w-full max-w-md rounded-2xl border border-border bg-bg-primary p-5 shadow-2xl">
        <h2 className="text-lg font-semibold text-text-primary">Add a payment made outside Vireek</h2>
        <p className="mt-1 text-xs text-text-secondary">For partners, outside checks or cash. Payments by card are excluded from 1099-NEC/MISC (the card processor reports those).</p>
        <div className="mt-4 space-y-3">
          <Field id="mp-payee" label="Payee"><select id="mp-payee" className={input} value={payeeId} onChange={(e) => setPayeeId(e.target.value)}>{payees.map((p) => <option key={p.id} value={p.id}>{p.legal_name}</option>)}</select></Field>
          <Field id="mp-date" label="Date paid"><input id="mp-date" type="date" className={input} value={paidOn} onChange={(e) => setPaidOn(e.target.value)} /></Field>
          <Field id="mp-amt" label="Amount (USD)"><input id="mp-amt" className={input} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
          <Field id="mp-cat" label="Type"><select id="mp-cat" className={input} value={category} onChange={(e) => setCategory(e.target.value)}><option value="nonemployee_compensation">Nonemployee compensation</option><option value="rents">Rents</option><option value="other_income">Other income</option></select></Field>
          <Field id="mp-method" label="Paid by"><select id="mp-method" className={input} value={method} onChange={(e) => setMethod(e.target.value)}><option value="check">Check</option><option value="ach">ACH / bank transfer</option><option value="cash">Cash</option><option value="card">Card</option><option value="other">Other</option></select></Field>
          <Field id="mp-note" label="Note (optional)"><input id="mp-note" className={input} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        </div>
        <div className="mt-5 flex justify-end gap-2"><Button size="sm" variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button><Button size="sm" onClick={() => void submit()} disabled={!valid || busy}>Add payment</Button></div>
      </div>
    </div>
  );
}

export function Tax1099Page() {
  const { toast } = useToast();
  const { user, isOwner, teamMember, permissions } = useAuth();
  const canAccess = isOwner || permissions.can_view_billing;
  const ownerId = isOwner ? user?.id : teamMember?.account_owner_id; // accountOwnerId scoping

  const thisYear = new Date().getFullYear();
  const [year, setYear] = useState(thisYear);
  const [report, setReport] = useState<TaxReport | null>(null);
  const [payees, setPayees] = useState<TaxPayeeRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [editing, setEditing] = useState<TaxPayeeRow | 'new' | null>(null);
  const [addingPayment, setAddingPayment] = useState(false);
  const [thresholdInput, setThresholdInput] = useState('');

  const load = useCallback(async () => {
    if (!ownerId || !canAccess) return;
    setLoading(true); setFailed(false);
    try {
      const [r, p] = await Promise.all([fetchTaxReport(year), fetchTaxPayees(ownerId)]);
      setReport(r); setPayees(p); setThresholdInput((r.threshold_cents / 100).toFixed(2));
    } catch { setFailed(true); } finally { setLoading(false); }
  }, [ownerId, canAccess, year]);
  useEffect(() => { void load(); }, [load]);

  const summary = useMemo(() => summarizeReport(report), [report]);
  const byId = useMemo(() => new Map(payees.map((p) => [p.id, p])), [payees]);
  const years = useMemo(() => Array.from({ length: 6 }, (_, i) => thisYear - i), [thisYear]);

  const run = async (key: string, fn: () => Promise<string | void>, ok: string) => {
    setBusy(key);
    try { const m = await fn(); toast(typeof m === 'string' && m ? m : ok, 'success'); await load(); } catch (e) { toast(e instanceof Error ? e.message : 'Something went wrong.', 'error'); } finally { setBusy(null); }
  };

  const doExport = async (full: boolean) => {
    setBusy(full ? 'full' : 'masked');
    try {
      const r = await exportFiling(year, full);
      downloadCsv(r.csv, r.filename);
      toast(r.skipped.length ? `Exported ${r.exported} recipient${r.exported === 1 ? '' : 's'}. ${r.skipped.length} skipped: fix their TIN or address and export again.` : `Exported ${r.exported} recipient${r.exported === 1 ? '' : 's'}.`, r.skipped.length ? 'error' : 'success');
    } catch (e) { toast(e instanceof Error ? e.message : 'Could not build the export.', 'error'); } finally { setBusy(null); }
  };

  const saveThreshold = () => {
    const cents = normalizeThresholdInput(thresholdInput);
    if (cents === null) { toast('Enter a dollar amount, for example 2000.', 'error'); return; }
    void run('thr', () => setThreshold(year, cents), 'Threshold saved');
  };

  return (
    <DashboardLayout activeLabel="1099 Reporting">
      <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-semibold text-text-primary"><FileSpreadsheet className="h-6 w-6 text-accent" /> 1099 reporting</h1>
            <p className="mt-1 max-w-2xl text-sm text-text-secondary">Totals you paid to contractors, vendors and partners, with W-9 details and encrypted TINs, ready to export. Vireek prepares the data only; it does not file with the IRS or send forms to recipients.</p>
          </div>
          {canAccess && (
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="tx-year" className="sr-only">Tax year</label>
              <select id="tx-year" className={`${input} w-auto`} value={year} onChange={(e) => setYear(Number(e.target.value))}>{years.map((y) => <option key={y} value={y}>{y}</option>)}</select>
              <Button variant="secondary" size="sm" onClick={() => void load()} disabled={loading} aria-label="Refresh"><RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /></Button>
            </div>
          )}
        </header>

        {!canAccess ? (
          <EmptyState icon={Lock} title="You don't have access" description="Ask the account owner for billing access to view 1099 reporting." />
        ) : failed ? (
          <EmptyStateError title="Could not load 1099 data" onRetry={load} />
        ) : loading || !report ? (
          <SkeletonStatGrid count={4} />
        ) : (
          <>
            <section aria-label="Summary" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Kpi label={`Recipients to report (${year})`} value={String(summary.needsFiling)} hint={`At or above ${formatMoney(report.threshold_cents)}`} />
              <Kpi label="Reportable total" value={formatMoney(summary.reportableCents)} />
              <Kpi label="Missing TIN or address" value={String(summary.blocked)} tone={summary.blocked ? 'danger' : undefined} hint="These are skipped in the export" />
              <Kpi label="Paid by card (excluded)" value={formatMoney(summary.cardExcludedCents)} hint="Reported by the card processor" />
            </section>

            <section aria-label="Actions" className="flex flex-wrap items-end gap-3 rounded-2xl border border-border bg-bg-secondary p-4">
              <Button size="sm" variant="secondary" disabled={busy !== null} onClick={() => void run('sync', async () => { const n = await syncTaxPayees(); return n ? `Added ${n} payee${n === 1 ? '' : 's'} from vendors and 1099 contractors` : 'Payees are up to date'; }, '')}>Sync payees</Button>
              <Button size="sm" variant="secondary" disabled={busy !== null} onClick={() => setEditing('new')}><Plus className="h-4 w-4" /> New payee</Button>
              <Button size="sm" variant="secondary" disabled={busy !== null || payees.length === 0} onClick={() => setAddingPayment(true)}>Add outside payment</Button>
              <div className="ml-auto flex flex-wrap items-end gap-2">
                <div>
                  <label htmlFor="tx-thr" className="mb-1 block text-[11px] text-text-secondary">Reporting threshold ({year})</label>
                  <div className="flex gap-2"><input id="tx-thr" className={`${input} w-28`} inputMode="decimal" value={thresholdInput} onChange={(e) => setThresholdInput(e.target.value)} /><Button size="sm" variant="ghost" disabled={busy !== null} onClick={saveThreshold}>Save</Button></div>
                </div>
                <Button size="sm" variant="secondary" disabled={busy !== null} onClick={() => void doExport(false)}><Download className="h-4 w-4" /> Export (masked TINs)</Button>
                {isOwner && <Button size="sm" disabled={busy !== null} onClick={() => void doExport(true)}><Download className="h-4 w-4" /> Export with full TINs</Button>}
              </div>
              <p className="w-full text-[11px] text-text-secondary">The threshold is a default you can change; confirm the correct amount for {year} with your tax advisor. Full-TIN exports are limited to the account owner and logged.</p>
            </section>

            {report.payees.length === 0 ? (
              <EmptyState icon={ShieldAlert} title={`No payments to payees in ${year}`} description="Pay vendor bills, run a pay run for 1099 contractors, or add an outside payment. Then sync payees to link them." />
            ) : (
              <section aria-label="Payees" className="overflow-x-auto rounded-2xl border border-border">
                <table className="w-full min-w-[720px] text-left text-sm">
                  <caption className="sr-only">Payments by payee for {year}</caption>
                  <thead className="bg-bg-secondary text-xs text-text-secondary"><tr><th scope="col" className="px-3 py-2">Payee</th><th scope="col" className="px-3 py-2">Reportable</th><th scope="col" className="px-3 py-2">TIN</th><th scope="col" className="px-3 py-2">Status</th><th scope="col" className="px-3 py-2"><span className="sr-only">Actions</span></th></tr></thead>
                  <tbody>
                    {report.payees.map((p) => (
                      <tr key={p.id} className="border-t border-border align-top">
                        <th scope="row" className="px-3 py-2 font-medium text-text-primary">{p.legal_name}<span className="block text-[11px] font-normal text-text-secondary">{CLASSIFICATION_LABEL[p.tax_classification]} · {p.payment_count} payment{p.payment_count === 1 ? '' : 's'}</span></th>
                        <td className="px-3 py-2 text-text-primary">{formatMoney(p.reportable_cents)}{p.card_cents > 0 && <span className="block text-[11px] text-text-secondary">+ {formatMoney(p.card_cents)} by card</span>}</td>
                        <td className="px-3 py-2 text-text-secondary">{maskTin(p.tin_type, p.tin_last4)}</td>
                        <td className="px-3 py-2"><div className="flex flex-wrap gap-1">{p.needs_filing && <span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${TONE_CLASS.success}`}>Report</span>}{p.flags.filter((f) => f !== 'card_payments_excluded').map((f) => <span key={f} className="rounded-full border border-border bg-bg-tertiary px-2 py-0.5 text-[11px] text-text-secondary">{FLAG_LABEL[f] ?? f}</span>)}</div></td>
                        <td className="px-3 py-2 text-right"><Button size="sm" variant="ghost" onClick={() => setEditing(byId.get(p.id) ?? null)}>Edit</Button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            )}

            <section aria-label="Processing summary" className="rounded-2xl border border-border bg-bg-secondary p-4">
              <h2 className="text-sm font-semibold text-text-primary">Payments you collected through Vireek in {year}</h2>
              <p className="mt-1 text-xs text-text-secondary">For reconciling with the 1099-K your payment processor may send you. Gross amounts, before refunds and fees. Informational only.</p>
              <p className="mt-2 text-sm text-text-primary">Card: {formatMoney(report.processing.card_cents ?? 0)} · Bank (ACH): {formatMoney(report.processing.bank_cents ?? 0)} · {report.processing.count ?? 0} payments</p>
            </section>
          </>
        )}
      </div>
      {editing && <PayeeDialog payee={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={() => void load()} />}
      {addingPayment && <ManualPaymentDialog payees={payees} year={year} onClose={() => setAddingPayment(false)} onSaved={() => void load()} />}
    </DashboardLayout>
  );
}
