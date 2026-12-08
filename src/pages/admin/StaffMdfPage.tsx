// /staff/mdf — partner MDF / co-op requests: set the quarter budget, approve or reject requests, review proof of
// performance, record reimbursement (Vireek employees only). Policy: docs/partners/mdf-coop.md.
// Data + writes: src/lib/mdfApi.ts (staff_mdf_* RPCs, each re-checks is_vireek_staff()). English-only internal console.
// Vireek moves no money here: "Mark reimbursed" only records a payment made elsewhere.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, HandCoins, RefreshCw, WifiOff } from 'lucide-react';
import { Header } from '@/components/Header';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { EmptyState, EmptyStateError } from '@/components/EmptyState';
import { SkeletonCardList } from '@/components/Skeleton';
import { useToast } from '@/contexts/ToastContext';
import { useSEO } from '@/lib/seo';
import { formatUsdCents } from '@/lib/partnerCommissionStaff';
import {
  MDF_STATUSES,
  MDF_STATUS_LABEL,
  MDF_TYPE_LABEL,
  checkBudget,
  committedCents,
  maxVerifiable,
  mdfErrorMessage,
  parseUsdToCents,
  quarterLabel,
  quarterStart,
  shiftQuarter,
  staffActionsFor,
  summarize,
  type MdfRequest,
  type MdfStatus,
  type StaffAction,
} from '@/lib/mdf';
import {
  approveRequest,
  cancelRequest,
  fetchBudget,
  fetchEvents,
  fetchReport,
  fetchRequests,
  markReimbursed,
  rejectProof,
  rejectRequest,
  setBudget,
  verifyProof,
  type MdfBudget,
  type MdfEvent,
  type MdfReport,
} from '@/lib/mdfApi';

function SEO() {
  useSEO({ title: 'Partner MDF — Staff', description: 'Internal: partner MDF and co-op requests.', canonical: 'https://vireek.com/staff/mdf' });
  return null;
}

const STATUS_STYLE: Record<MdfStatus, string> = {
  submitted: 'bg-accent/10 text-accent',
  approved: 'bg-bg-tertiary text-text-primary',
  rejected: 'bg-danger/10 text-danger',
  withdrawn: 'bg-bg-tertiary text-text-secondary',
  proof_submitted: 'bg-warning-subtle text-warning',
  proof_rejected: 'bg-danger/10 text-danger',
  verified: 'bg-warning-subtle text-warning',
  reimbursed: 'bg-success/10 text-success',
  cancelled: 'bg-bg-tertiary text-text-secondary',
};

const ACTION_LABEL: Record<StaffAction, string> = {
  approve: 'Approve', reject: 'Reject', verify: 'Verify proof', reject_proof: 'Reject proof', reimburse: 'Mark reimbursed', cancel: 'Cancel',
};

type Load =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'ready'; rows: MdfRequest[]; budget: MdfBudget | null; report: MdfReport | null };
type Active = { id: string; action: StaffAction } | null;

export function StaffMdfPage() {
  const { toast } = useToast();
  const [period, setPeriod] = useState(() => quarterStart(new Date().toISOString().slice(0, 10)) ?? '2026-01-01');
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [filter, setFilter] = useState<MdfStatus | 'all'>('all');
  const [active, setActive] = useState<Active>(null);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [payRef, setPayRef] = useState('');
  const [busy, setBusy] = useState(false);
  const [bForm, setBForm] = useState({ budget: '', cap: '', note: '' });
  const [history, setHistory] = useState<{ id: string; events: MdfEvent[] | 'loading' | 'error' } | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [rows, budget, report] = await Promise.all([fetchRequests(period), fetchBudget(period), fetchReport(period).catch(() => null)]);
      setLoad({ kind: 'ready', rows, budget, report });
    } catch {
      setLoad({ kind: 'error' });
    }
  }, [period]);

  useEffect(() => { setLoad({ kind: 'loading' }); setActive(null); setHistory(null); void refresh(); }, [refresh]);

  const rows = load.kind === 'ready' ? load.rows : [];
  const budget = load.kind === 'ready' ? load.budget : null;
  const summary = useMemo(() => summarize(rows), [rows]);
  const visible = useMemo(() => rows.filter((r) => filter === 'all' || r.status === filter), [rows, filter]);
  const remaining = budget ? budget.budget_cents - summary.committedCents : null;

  const run = async (okMessage: string, fn: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
      toast(okMessage, 'success');
      setActive(null); setAmount(''); setNote(''); setPayRef('');
      await refresh();
    } catch (e) {
      toast(mdfErrorMessage(e), 'error');
      await refresh(); // another session may have moved the request
    } finally {
      setBusy(false);
    }
  };

  const openAction = (r: MdfRequest, action: StaffAction) => {
    setActive({ id: r.id, action });
    setNote(''); setPayRef('');
    if (action === 'approve') setAmount(String(r.requested_cents / 100));
    else if (action === 'verify') setAmount(String(maxVerifiable(r) / 100));
    else setAmount('');
  };

  const confirm = (r: MdfRequest, action: StaffAction) => {
    const cents = parseUsdToCents(amount);
    const n = note.trim();
    if (action === 'approve') {
      if (cents === null) return toast('Enter the approved amount in dollars.', 'error');
      const check = checkBudget({ budgetCents: budget?.budget_cents ?? null, perRequestCapCents: budget?.per_request_cap_cents ?? null, committedCents: summary.committedCents, approveCents: cents, requestedCents: r.requested_cents });
      if (!check.ok) return toast(mdfErrorMessage(new Error(check.reason === 'invalid_amount' ? 'invalid_approved_amount' : check.reason)), 'error');
      return void run('Request approved.', () => approveRequest(r.id, cents, n || null));
    }
    if (action === 'reject') {
      if (!n) return toast('A note is required to reject.', 'error');
      return void run('Request rejected.', () => rejectRequest(r.id, n));
    }
    if (action === 'verify') {
      if (cents === null || cents <= 0 || cents > maxVerifiable(r)) return toast(`Verified amount must be between $0.01 and ${formatUsdCents(maxVerifiable(r))}.`, 'error');
      return void run('Proof verified.', () => verifyProof(r.id, cents, n || null));
    }
    if (action === 'reject_proof') {
      if (!n) return toast('A note is required to reject the proof.', 'error');
      return void run('Proof rejected. The partner can resubmit.', () => rejectProof(r.id, n));
    }
    if (action === 'reimburse') {
      if (payRef.trim().length < 3) return toast('Enter the payment reference (at least 3 characters).', 'error');
      return void run('Recorded as reimbursed.', () => markReimbursed(r.id, payRef.trim(), n || null));
    }
    if (n.length < 10) return toast('Give a reason of at least 10 characters.', 'error');
    void run('Request cancelled.', () => cancelRequest(r.id, n));
  };

  const saveBudget = () => {
    const b = parseUsdToCents(bForm.budget);
    const cap = bForm.cap.trim() === '' ? null : parseUsdToCents(bForm.cap);
    if (b === null || b <= 0) return toast('Enter the quarter budget in dollars.', 'error');
    if (bForm.cap.trim() !== '' && (cap === null || cap <= 0 || cap > b)) return toast('The per-request cap must be above zero and not above the budget.', 'error');
    void run('Budget saved.', () => setBudget(period, b, cap, bForm.note.trim() || null));
  };

  const toggleHistory = async (id: string) => {
    if (history?.id === id) return setHistory(null);
    setHistory({ id, events: 'loading' });
    try { setHistory({ id, events: await fetchEvents(id) }); } catch { setHistory({ id, events: 'error' }); }
  };

  let body;
  if (load.kind === 'loading') {
    body = <SkeletonCardList count={3} rows={3} />;
  } else if (load.kind === 'error') {
    body = <EmptyStateError icon={WifiOff} title="Could not load MDF requests" description="Check your connection and staff access, then retry." onRetry={() => { setLoad({ kind: 'loading' }); void refresh(); }} />;
  } else if (rows.length === 0) {
    body = <EmptyState icon={HandCoins} title={`No requests in ${quarterLabel(period)}`} description="Approved partners submit requests with partner_submit_mdf_request. They appear here." />;
  } else if (visible.length === 0) {
    body = <EmptyState compact title="No requests with this status." />;
  } else {
    body = (
      <ul className="space-y-3" aria-label={`MDF requests, ${quarterLabel(period)}`}>
        {visible.map((r) => {
          const actions = staffActionsFor(r.status);
          const isActive = active?.id === r.id ? active.action : null;
          return (
            <li key={r.id}>
              <Card padding="sm" interactive={false}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm text-text-secondary">{r.request_ref} · {r.partner_company_name || 'Unknown partner'} · {MDF_TYPE_LABEL[r.activity_type]}</p>
                    <h3 className="text-base font-semibold text-text-primary">{r.title}</h3>
                  </div>
                  <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${STATUS_STYLE[r.status]}`}>{MDF_STATUS_LABEL[r.status]}</span>
                </div>
                <p className="mt-2 whitespace-pre-line text-sm text-text-primary">{r.description}</p>
                <dl className="mt-3 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2 lg:grid-cols-4">
                  <div><dt className="text-text-secondary">Dates</dt><dd>{r.planned_start} to {r.planned_end}</dd></div>
                  <div><dt className="text-text-secondary">Estimated cost</dt><dd>{formatUsdCents(r.estimated_cost_cents)}</dd></div>
                  <div><dt className="text-text-secondary">Requested</dt><dd>{formatUsdCents(r.requested_cents)}</dd></div>
                  <div><dt className="text-text-secondary">Approved / verified</dt><dd>{r.approved_cents === null ? '—' : formatUsdCents(r.approved_cents)} / {r.verified_cents === null ? '—' : formatUsdCents(r.verified_cents)}</dd></div>
                  {r.actual_cost_cents !== null && <div><dt className="text-text-secondary">Actual cost</dt><dd>{formatUsdCents(r.actual_cost_cents)}</dd></div>}
                  {r.payment_reference && <div><dt className="text-text-secondary">Payment reference</dt><dd>{r.payment_reference}</dd></div>}
                </dl>
                {r.proof_summary && (
                  <div className="mt-3 rounded-lg bg-bg-tertiary p-3 text-sm">
                    <p className="font-medium text-text-primary">Proof of performance</p>
                    <p className="mt-1 whitespace-pre-line text-text-primary">{r.proof_summary}</p>
                    <ul className="mt-2 list-disc ps-5">
                      {r.proof_urls.map((u) => <li key={u} className="break-all"><a className="text-accent underline" href={u} target="_blank" rel="noopener noreferrer">{u}</a></li>)}
                    </ul>
                  </div>
                )}
                {(r.decision_note || r.proof_note || r.cancel_reason) && (
                  <p className="mt-2 text-sm text-text-secondary">Note: {r.cancel_reason ?? r.proof_note ?? r.decision_note}</p>
                )}
                <div className="mt-3 flex flex-wrap gap-2">
                  {actions.map((a) => (
                    <Button key={a} size="xs" variant={a === 'reject' || a === 'reject_proof' || a === 'cancel' ? 'secondary' : 'primary'} disabled={busy} onClick={() => openAction(r, a)}>{ACTION_LABEL[a]}</Button>
                  ))}
                  <Button size="xs" variant="ghost" onClick={() => void toggleHistory(r.id)}>{history?.id === r.id ? 'Hide history' : 'History'}</Button>
                </div>
                {isActive && (
                  <div className="mt-3 grid gap-3 rounded-lg border border-border p-3 sm:grid-cols-2" role="group" aria-label={ACTION_LABEL[isActive]}>
                    {(isActive === 'approve' || isActive === 'verify') && (
                      <Input label={isActive === 'approve' ? 'Approved amount (USD)' : 'Verified amount (USD)'} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)}
                        helperText={isActive === 'approve' ? `Up to ${formatUsdCents(r.requested_cents)}` : `Up to ${formatUsdCents(maxVerifiable(r))}`} />
                    )}
                    {isActive === 'reimburse' && <Input label="Payment reference" value={payRef} maxLength={120} onChange={(e) => setPayRef(e.target.value)} helperText="Bank or finance reference of the payment made outside Vireek." />}
                    <Input label={isActive === 'reject' || isActive === 'reject_proof' ? 'Note (required)' : isActive === 'cancel' ? 'Reason (min 10 characters)' : 'Note (optional)'} value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} />
                    <div className="flex items-end gap-2">
                      <Button size="sm" loading={busy} onClick={() => confirm(r, isActive)}>Confirm: {ACTION_LABEL[isActive]}</Button>
                      <Button size="sm" variant="ghost" disabled={busy} onClick={() => setActive(null)}>Close</Button>
                    </div>
                  </div>
                )}
                {history?.id === r.id && (
                  <div className="mt-3 text-sm" aria-live="polite">
                    {history.events === 'loading' && <p className="text-text-secondary">Loading history…</p>}
                    {history.events === 'error' && <p className="text-danger">Could not load history.</p>}
                    {Array.isArray(history.events) && (history.events.length === 0 ? <p className="text-text-secondary">No events.</p> : (
                      <ol className="space-y-1">
                        {history.events.map((e) => <li key={e.id}>{new Date(e.at).toLocaleString()} · {e.action}{e.from_status ? ` (${e.from_status} → ${e.to_status})` : ''}{e.note ? ` — ${e.note}` : ''}</li>)}
                      </ol>
                    ))}
                  </div>
                )}
              </Card>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <>
      <SEO />
      <Header />
      <main className="min-h-screen bg-bg-primary px-4 pb-20 pt-28 sm:px-6">
        <div className="mx-auto max-w-5xl space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-2xl font-semibold text-text-primary">Partner MDF / co-op</h1>
              <p className="text-sm text-text-secondary">Approve requests, review proof, record reimbursement. No money moves in Vireek.</p>
            </div>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="secondary" iconOnly aria-label="Previous quarter" onClick={() => setPeriod((p) => shiftQuarter(p, -1) ?? p)}><ChevronLeft size={16} aria-hidden="true" /></Button>
              <span className="min-w-[5.5rem] text-center text-base font-medium text-text-primary" aria-live="polite">{quarterLabel(period)}</span>
              <Button size="sm" variant="secondary" iconOnly aria-label="Next quarter" onClick={() => setPeriod((p) => shiftQuarter(p, 1) ?? p)}><ChevronRight size={16} aria-hidden="true" /></Button>
              <Button size="sm" variant="ghost" iconOnly aria-label="Refresh" disabled={busy} onClick={() => { setLoad({ kind: 'loading' }); void refresh(); }}><RefreshCw size={16} aria-hidden="true" /></Button>
            </div>
          </div>

          {load.kind === 'ready' && (
            <Card padding="sm" interactive={false}>
              <h2 className="text-base font-semibold text-text-primary">Budget, {quarterLabel(period)}</h2>
              {budget ? (
                <p className="mt-1 text-sm text-text-primary">
                  Budget {formatUsdCents(budget.budget_cents)} · committed {formatUsdCents(summary.committedCents)} · remaining {formatUsdCents(remaining ?? 0)}
                  {budget.per_request_cap_cents !== null && ` · cap per request ${formatUsdCents(budget.per_request_cap_cents)}`}
                </p>
              ) : (
                <p className="mt-1 text-sm text-warning">No budget is set for this quarter, so approvals are blocked. Set one below (TODO(owner): the amount is an owner decision).</p>
              )}
              <div className="mt-3 grid gap-3 sm:grid-cols-4">
                <Input label="Quarter budget (USD)" inputMode="decimal" value={bForm.budget} onChange={(e) => setBForm((f) => ({ ...f, budget: e.target.value }))} />
                <Input label="Per-request cap (optional)" inputMode="decimal" value={bForm.cap} onChange={(e) => setBForm((f) => ({ ...f, cap: e.target.value }))} />
                <Input label="Note (optional)" maxLength={500} value={bForm.note} onChange={(e) => setBForm((f) => ({ ...f, note: e.target.value }))} />
                <div className="flex items-end"><Button size="sm" loading={busy} onClick={saveBudget}>{budget ? 'Update budget' : 'Set budget'}</Button></div>
              </div>
              <p className="mt-3 text-sm text-text-secondary">
                {summary.needsDecision} to decide · {summary.needsProofReview} proofs to review · {summary.toPay} to pay · reimbursed {formatUsdCents(summary.reimbursedCents)}
              </p>
            </Card>
          )}

          {load.kind === 'ready' && load.report && load.report.by_partner.length > 0 && (
            <Card padding="sm" interactive={false}>
              <h2 className="text-base font-semibold text-text-primary">By partner</h2>
              <div className="mt-2 overflow-x-auto">
                <table className="w-full text-sm">
                  <caption className="sr-only">Committed and reimbursed amounts per partner</caption>
                  <thead><tr className="text-start text-text-secondary"><th scope="col" className="py-1 pe-4 text-start font-medium">Partner</th><th scope="col" className="py-1 pe-4 text-end font-medium">Requests</th><th scope="col" className="py-1 pe-4 text-end font-medium">Committed</th><th scope="col" className="py-1 text-end font-medium">Reimbursed</th></tr></thead>
                  <tbody>
                    {load.report.by_partner.map((p) => (
                      <tr key={p.partner_id} className="border-t border-border"><th scope="row" className="py-1 pe-4 text-start font-normal">{p.company || p.partner_id.slice(0, 8)}</th><td className="py-1 pe-4 text-end">{p.requests}</td><td className="py-1 pe-4 text-end">{formatUsdCents(p.committed_cents)}</td><td className="py-1 text-end">{formatUsdCents(p.reimbursed_cents)}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="mdf-filter" className="text-sm text-text-secondary">Status</label>
            <select id="mdf-filter" className="focus-ring min-h-[44px] rounded-xl border border-border bg-bg-primary px-3 text-sm text-text-primary" value={filter} onChange={(e) => setFilter(e.target.value as MdfStatus | 'all')}>
              <option value="all">All ({rows.length})</option>
              {MDF_STATUSES.map((s) => <option key={s} value={s}>{MDF_STATUS_LABEL[s]} ({rows.filter((r) => r.status === s).length})</option>)}
            </select>
            <span className="text-sm text-text-secondary">Committed this quarter: {formatUsdCents(rows.reduce((a, r) => a + committedCents(r), 0))}</span>
          </div>

          {body}
        </div>
      </main>
    </>
  );
}
