/**
 * Staff — /staff/pricing-governance
 * Every change to plans, prices and limits: who asked, old -> new, why, who approved. Append-only on the server.
 * A second approver (not the requester) must approve. Nothing on this page touches Stripe: after approval a person
 * changes Stripe by hand and then records the commit with staff_pricing_change_mark_effective (see docs/pricing/change-control.md).
 * Route is wrapped in <StaffRoute>; every RPC re-checks staff on the server. English only (staff tool, like StaffLegalTermsPage).
 */
import { useCallback, useEffect, useState } from 'react';
import { DashboardLayout } from '@/components/DashboardNav';
import { Button } from '@/components/ui/Button';
import { formatCurrency, formatDateTime } from '@/lib/format';
import {
  CHANGE_STATUSES,
  GRANDFATHERING,
  PLAN_IDS,
  SUBJECT_KINDS,
  draftToPayload,
  emptyDraft,
  formatItemValue,
  formatJsonValue,
  governanceErrorMessage,
  isForbidden,
  statusLabel,
  type ChangeStatus,
  type EntitlementLogRow,
  type Grandfathering,
  type ItemDraft,
  type PricingChangeRow,
  type PricingItemRow,
} from '@/lib/pricingGovernance';
import {
  decideChange,
  fetchChangeDetail,
  fetchChanges,
  fetchEntitlementLog,
  fetchGovernanceMe,
  proposeWithItems,
  setCounselReview,
  withdrawChange,
} from '@/lib/pricingGovernanceApi';

type Msg = { kind: 'ok' | 'err'; text: string } | null;
type Tab = 'changes' | 'accounts';

const field = 'focus-ring mt-1 w-full rounded-control border border-border bg-bg-primary px-3 py-2 text-sm text-text-primary';
const label = 'block text-xs font-medium text-text-secondary';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const money = (amount: number, currency: string) => formatCurrency(amount, currency);

function Notice({ msg }: { msg: Msg }) {
  if (!msg) return null;
  return <p role={msg.kind === 'err' ? 'alert' : 'status'} className={`mt-3 text-sm ${msg.kind === 'err' ? 'text-danger' : 'text-success'}`}>{msg.text}</p>;
}

function StatusBadge({ status }: { status: ChangeStatus }) {
  return <span className="rounded-full border border-border bg-bg-tertiary px-2 py-0.5 text-xs font-medium text-text-primary">{statusLabel(status)}</span>;
}

// ------------------------------------------------------------------------------------------------
// Propose
// ------------------------------------------------------------------------------------------------
function ProposeForm({ onDone }: { onDone: (ref: string) => void }) {
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [date, setDate] = useState('');
  const [grand, setGrand] = useState<Grandfathering>('grandfathered');
  const [plans, setPlans] = useState<string[]>([]);
  const [notice, setNotice] = useState('');
  const [drafts, setDrafts] = useState<ItemDraft[]>([emptyDraft()]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);

  const setDraft = (i: number, patch: Partial<ItemDraft>) => setDrafts((d) => d.map((x, k) => (k === i ? { ...x, ...patch } : x)));

  const submit = async () => {
    if (busy) return;
    if (title.trim().length < 3) return setMsg({ kind: 'err', text: 'Give the change a title (at least 3 characters).' });
    if (summary.trim().length < 10) return setMsg({ kind: 'err', text: 'Write a summary of at least 10 characters.' });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return setMsg({ kind: 'err', text: 'Pick an effective date.' });
    const noticeDays = notice.trim() === '' ? null : Number(notice);
    if (noticeDays !== null && (!Number.isInteger(noticeDays) || noticeDays < 0 || noticeDays > 365)) return setMsg({ kind: 'err', text: 'Notice days: a whole number from 0 to 365, or leave empty.' });
    const items: Record<string, unknown>[] = [];
    for (let i = 0; i < drafts.length; i++) {
      const r = draftToPayload(drafts[i]);
      if (!r.ok) return setMsg({ kind: 'err', text: `Line ${i + 1}: ${r.error}` });
      items.push(r.payload);
    }
    setBusy(true);
    setMsg(null);
    try {
      const { changeRef } = await proposeWithItems({ title: title.trim(), summary: summary.trim(), effectiveDate: date, grandfathering: grand, affectedPlans: plans, noticeDays, items });
      onDone(changeRef);
    } catch (e) {
      setMsg({ kind: 'err', text: governanceErrorMessage(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-2xl border border-border bg-bg-secondary p-6">
      <h2 className="text-sm font-semibold text-text-primary">Propose a change</h2>
      <p className="mt-1 text-xs text-text-secondary">A second approver must approve before anything is applied. Prices are typed in major units (109 or 109.50) and stored in minor units. Notice period, grandfathering and customer wording are decisions for the owner and counsel [COUNSEL]; nothing here states a legal minimum.</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div><label htmlFor="pg-title" className={label}>Title</label><input id="pg-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} className={field} /></div>
        <div><label htmlFor="pg-date" className={label}>Effective date</label><input id="pg-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} className={field} dir="ltr" /></div>
        <div className="sm:col-span-2"><label htmlFor="pg-summary" className={label}>Summary</label><textarea id="pg-summary" value={summary} onChange={(e) => setSummary(e.target.value)} maxLength={4000} rows={3} className={field} /></div>
        <div>
          <label htmlFor="pg-grand" className={label}>Existing customers</label>
          <select id="pg-grand" value={grand} onChange={(e) => setGrand(e.target.value as Grandfathering)} className={field}>
            {GRANDFATHERING.map((g) => <option key={g} value={g}>{g.replace(/_/g, ' ')}</option>)}
          </select>
        </div>
        <div><label htmlFor="pg-notice" className={label}>Notice days (empty = no notice)</label><input id="pg-notice" inputMode="numeric" value={notice} onChange={(e) => setNotice(e.target.value)} className={field} dir="ltr" /></div>
        <fieldset className="sm:col-span-2">
          <legend className={label}>Affected plans</legend>
          <div className="mt-1 flex flex-wrap gap-3">
            {PLAN_IDS.map((p) => (
              <label key={p} className="flex items-center gap-2 text-sm text-text-primary">
                <input type="checkbox" checked={plans.includes(p)} onChange={(e) => setPlans((cur) => (e.target.checked ? [...cur, p] : cur.filter((x) => x !== p)))} />
                {p}
              </label>
            ))}
          </div>
        </fieldset>
      </div>

      <h3 className="mt-6 text-sm font-semibold text-text-primary">What changes (old → new)</h3>
      <div className="mt-2 space-y-4">
        {drafts.map((d, i) => (
          <div key={i} className="rounded-xl border border-border bg-bg-primary p-4">
            <div className="grid gap-3 sm:grid-cols-4">
              <div>
                <label htmlFor={`pg-kind-${i}`} className={label}>Kind</label>
                <select id={`pg-kind-${i}`} value={d.subjectKind} onChange={(e) => setDraft(i, { subjectKind: e.target.value as ItemDraft['subjectKind'] })} className={field}>
                  {SUBJECT_KINDS.map((k) => <option key={k} value={k}>{k.replace(/_/g, ' ')}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor={`pg-plan-${i}`} className={label}>Plan</label>
                <select id={`pg-plan-${i}`} value={d.planId} onChange={(e) => setDraft(i, { planId: e.target.value as ItemDraft['planId'] })} className={field}>
                  <option value="">—</option>
                  {PLAN_IDS.map((p) => <option key={p} value={p}>{p}</option>)}
                </select>
              </div>
              <div><label htmlFor={`pg-field-${i}`} className={label}>Field (e.g. monthly, seats)</label><input id={`pg-field-${i}`} value={d.fieldKey} onChange={(e) => setDraft(i, { fieldKey: e.target.value })} maxLength={64} className={field} dir="ltr" /></div>
              <div><label htmlFor={`pg-cur-${i}`} className={label}>Currency (prices)</label><input id={`pg-cur-${i}`} value={d.currency} onChange={(e) => setDraft(i, { currency: e.target.value })} maxLength={3} className={field} dir="ltr" /></div>
              <div><label htmlFor={`pg-old-${i}`} className={label}>Old value</label><input id={`pg-old-${i}`} value={d.oldText} onChange={(e) => setDraft(i, { oldText: e.target.value })} className={field} dir="ltr" /></div>
              <div><label htmlFor={`pg-new-${i}`} className={label}>New value (unlimited = none)</label><input id={`pg-new-${i}`} value={d.newText} onChange={(e) => setDraft(i, { newText: e.target.value })} className={field} dir="ltr" /></div>
              <div className="sm:col-span-2"><label htmlFor={`pg-stripe-${i}`} className={label}>Stripe price id to change by hand (optional note)</label><input id={`pg-stripe-${i}`} value={d.stripePriceId} onChange={(e) => setDraft(i, { stripePriceId: e.target.value })} className={field} dir="ltr" /></div>
              <div className="sm:col-span-4"><label htmlFor={`pg-reason-${i}`} className={label}>Reason for this line</label><input id={`pg-reason-${i}`} value={d.reason} onChange={(e) => setDraft(i, { reason: e.target.value })} maxLength={1000} className={field} /></div>
            </div>
            {drafts.length > 1 && <div className="mt-3"><Button variant="ghost" size="sm" onClick={() => setDrafts((x) => x.filter((_, k) => k !== i))}>Remove line</Button></div>}
          </div>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Button variant="secondary" size="sm" disabled={drafts.length >= 50} onClick={() => setDrafts((x) => [...x, emptyDraft()])}>Add line</Button>
        <Button onClick={() => void submit()} loading={busy} loadingLabel="Submitting…">Submit for approval</Button>
      </div>
      <Notice msg={msg} />
    </section>
  );
}

// ------------------------------------------------------------------------------------------------
// One change, expanded
// ------------------------------------------------------------------------------------------------
function ChangeDetail({ id, isApprover, onChanged }: { id: string; isApprover: boolean; onChanged: () => void }) {
  const [state, setState] = useState<{ status: 'loading' } | { status: 'error'; text: string } | { status: 'ready'; change: PricingChangeRow; items: PricingItemRow[] }>({ status: 'loading' });
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);

  const load = useCallback(async () => {
    try {
      const d = await fetchChangeDetail(id);
      setState({ status: 'ready', ...d });
    } catch (e) {
      setState({ status: 'error', text: governanceErrorMessage(e) });
    }
  }, [id]);
  useEffect(() => { void load(); }, [load]);

  const run = async (fn: () => Promise<void>, okText: string) => {
    if (busy) return;
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      setNote('');
      setMsg({ kind: 'ok', text: okText });
      await load();
      onChanged();
    } catch (e) {
      setMsg({ kind: 'err', text: governanceErrorMessage(e) });
    } finally {
      setBusy(false);
    }
  };

  if (state.status === 'loading') return <div className="h-24 animate-pulse rounded-xl bg-bg-tertiary" role="status" aria-label="Loading" />;
  if (state.status === 'error') return <p role="alert" className="text-sm text-danger">{state.text}</p>;
  const { change: c, items } = state;
  const open = c.status === 'proposed';

  return (
    <div className="space-y-4">
      <p className="whitespace-pre-line text-sm text-text-secondary">{c.summary}</p>
      <dl className="grid gap-2 text-sm sm:grid-cols-3">
        <div><dt className={label}>Requested by</dt><dd className="text-text-primary">{c.requestedByEmail ?? '—'} · {formatDateTime(c.requestedAt)}</dd></div>
        <div><dt className={label}>Approved by</dt><dd className="text-text-primary">{c.approvedByEmail ? `${c.approvedByEmail} · ${formatDateTime(c.approvedAt)}` : '—'}</dd></div>
        <div><dt className={label}>Effective</dt><dd className="text-text-primary">{c.effectiveDate} · existing customers: {c.grandfathering.replace(/_/g, ' ')}{c.noticeRequired ? ` · notice ${c.noticeDays} days` : ''}</dd></div>
        {c.noticeRequired && <div><dt className={label}>Counsel review</dt><dd className="text-text-primary">{c.counselReview.replace(/_/g, ' ')}</dd></div>}
        {c.decisionNote && <div className="sm:col-span-2"><dt className={label}>Decision note</dt><dd className="text-text-primary">{c.decisionNote}</dd></div>}
        {c.gitCommit && <div><dt className={label}>Deployed in commit</dt><dd className="font-mono text-text-primary" dir="ltr">{c.gitCommit}</dd></div>}
      </dl>

      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full min-w-[640px] text-sm">
          <caption className="sr-only">Lines of change {c.changeRef}</caption>
          <thead>
            <tr className="border-b border-border text-xs text-text-secondary">
              {['Plan', 'Field', 'Old', 'New', 'Reason'].map((h) => <th key={h} scope="col" className="px-3 py-2 text-start font-medium">{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {items.length === 0 && <tr><td colSpan={5} className="px-3 py-3 text-text-secondary">No structured lines were recorded for this change (proposed before structured lines existed, or a baseline record).</td></tr>}
            {items.map((it) => (
              <tr key={it.id} className="border-b border-border last:border-0 align-top">
                <td className="px-3 py-2 text-text-primary">{it.planId ?? '—'}</td>
                <td className="px-3 py-2 font-mono text-text-primary" dir="ltr">{it.fieldKey}</td>
                <td className="px-3 py-2 text-text-primary">{formatItemValue(it.oldValue, it, money)}</td>
                <td className="px-3 py-2 text-text-primary">{formatItemValue(it.newValue, it, money)}</td>
                <td className="px-3 py-2 text-text-secondary">{it.reason}{it.stripePriceId ? ` · Stripe ${it.stripePriceId}` : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {open && (
        <div className="rounded-xl border border-border bg-bg-primary p-4">
          <label htmlFor={`note-${id}`} className={label}>Note (required to reject or withdraw)</label>
          <input id={`note-${id}`} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} className={field} />
          <div className="mt-3 flex flex-wrap gap-2">
            {c.noticeRequired && c.counselReview !== 'completed' && (
              <Button variant="secondary" size="sm" disabled={!isApprover} disabledReason="Only approvers can record counsel review as completed." onClick={() => void run(() => setCounselReview(id, 'completed'), 'Counsel review recorded as completed.')}>Record counsel review completed</Button>
            )}
            <Button size="sm" disabled={!isApprover} disabledReason="You are not on the approver list." loading={busy} onClick={() => void run(() => decideChange(id, 'approve', note), 'Approved.')}>Approve</Button>
            <Button variant="danger" size="sm" disabled={!isApprover} disabledReason="You are not on the approver list." onClick={() => void run(() => decideChange(id, 'reject', note), 'Rejected.')}>Reject</Button>
            <Button variant="ghost" size="sm" onClick={() => void run(() => withdrawChange(id, note), 'Withdrawn.')}>Withdraw</Button>
          </div>
          <p className="mt-2 text-xs text-text-secondary">The database refuses approval by the person who requested the change, and approval of a change that lists no lines.</p>
        </div>
      )}
      {c.status === 'approved' && <p className="text-xs text-text-secondary">Approved. Change Stripe by hand if needed, deploy the matching code, then record the commit with staff_pricing_change_mark_effective (docs/pricing/change-control.md, step 7).</p>}
      <Notice msg={msg} />
    </div>
  );
}

// ------------------------------------------------------------------------------------------------
// Per-account limit history
// ------------------------------------------------------------------------------------------------
function AccountHistory() {
  const [accountId, setAccountId] = useState('');
  const [rows, setRows] = useState<EntitlementLogRow[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);

  const load = async () => {
    const id = accountId.trim();
    if (id !== '' && !UUID.test(id)) return setMsg({ kind: 'err', text: 'Account id must be a UUID (leave empty for the latest changes across all accounts).' });
    setBusy(true);
    setMsg(null);
    try {
      setRows(await fetchEntitlementLog(id === '' ? null : id, 200));
    } catch (e) {
      setMsg({ kind: 'err', text: governanceErrorMessage(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-2xl border border-border bg-bg-secondary p-6">
      <h2 className="text-sm font-semibold text-text-primary">Account plan and limit changes</h2>
      <p className="mt-1 text-xs text-text-secondary">Written by a database trigger whenever an account&apos;s plan, tier override, custom limits, extra seats/locations/numbers/concurrency or included minutes change. Who made the change is shown as staff, service (webhooks and edge functions) or database (SQL editor).</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
        <div><label htmlFor="acct-id" className={label}>Account id (optional)</label><input id="acct-id" value={accountId} onChange={(e) => setAccountId(e.target.value)} className={field} dir="ltr" /></div>
        <Button onClick={() => void load()} loading={busy} loadingLabel="Loading…">Show history</Button>
      </div>
      <Notice msg={msg} />
      {rows && (
        <div className="mt-4 overflow-x-auto rounded-xl border border-border">
          <table className="w-full min-w-[860px] text-sm">
            <caption className="sr-only">Entitlement change log</caption>
            <thead><tr className="border-b border-border text-xs text-text-secondary">{['When', 'Account', 'Field', 'Old', 'New', 'By', 'Reason'].map((h) => <th key={h} scope="col" className="px-3 py-2 text-start font-medium">{h}</th>)}</tr></thead>
            <tbody>
              {rows.length === 0 && <tr><td colSpan={7} className="px-3 py-3 text-text-secondary">No changes recorded.</td></tr>}
              {rows.map((r) => (
                <tr key={r.id} className="border-b border-border last:border-0 align-top">
                  <td className="px-3 py-2 text-text-primary">{formatDateTime(r.createdAt)}</td>
                  <td className="px-3 py-2 font-mono text-xs text-text-primary" dir="ltr">{r.accountId}</td>
                  <td className="px-3 py-2 font-mono text-text-primary" dir="ltr">{r.fieldKey}</td>
                  <td className="px-3 py-2 text-text-primary">{formatJsonValue(r.oldValue)}</td>
                  <td className="px-3 py-2 text-text-primary">{formatJsonValue(r.newValue)}</td>
                  <td className="px-3 py-2 text-text-secondary">{r.actorKind}{r.actorEmail ? ` · ${r.actorEmail}` : ''}</td>
                  <td className="px-3 py-2 text-text-secondary">{r.reason ?? '—'}{r.pricingChangeRef ? ` · ${r.pricingChangeRef}` : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

// ------------------------------------------------------------------------------------------------
// Page
// ------------------------------------------------------------------------------------------------
type Load = { status: 'loading' } | { status: 'forbidden' } | { status: 'error' } | { status: 'ready'; rows: PricingChangeRow[]; isApprover: boolean };

export function StaffPricingGovernancePage() {
  const [tab, setTab] = useState<Tab>('changes');
  const [filter, setFilter] = useState<ChangeStatus | ''>('');
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [openId, setOpenId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    // Keep the list (and any open detail) on screen while it reloads after an action.
    setLoad((prev) => (prev.status === 'ready' ? prev : { status: 'loading' }));
    try {
      const [rows, me] = await Promise.all([fetchChanges(filter === '' ? null : filter), fetchGovernanceMe()]);
      setLoad({ status: 'ready', rows, isApprover: me.isApprover });
    } catch (e) {
      setLoad({ status: isForbidden(e) ? 'forbidden' : 'error' });
    }
  }, [filter]);
  useEffect(() => { void refresh(); }, [refresh]);

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
        <header>
          <h1 className="text-xl font-semibold text-text-primary">Pricing governance</h1>
          <p className="text-sm text-text-secondary">Append-only history of changes to plans, prices and limits, with a second approver. Stripe objects are never changed from here.</p>
        </header>

        <div role="tablist" aria-label="Pricing governance views" className="flex gap-2">
          {([['changes', 'Changes'], ['accounts', 'Account limit history']] as const).map(([key, text]) => (
            <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)} className={`focus-ring rounded-control border px-3 py-1.5 text-sm ${tab === key ? 'border-accent bg-bg-secondary font-medium text-text-primary' : 'border-border text-text-secondary'}`}>{text}</button>
          ))}
        </div>

        {tab === 'accounts' && <AccountHistory />}

        {tab === 'changes' && (
          <>
            {load.status === 'loading' && <div className="h-40 animate-pulse rounded-2xl bg-bg-tertiary" role="status" aria-label="Loading" />}
            {load.status === 'forbidden' && <p role="alert" className="rounded-2xl border border-border bg-bg-secondary p-6 text-sm text-text-secondary">Staff access is required.</p>}
            {load.status === 'error' && (
              <p role="alert" className="rounded-2xl border border-border bg-bg-secondary p-6 text-sm text-text-secondary">
                Could not load. <button type="button" onClick={() => void refresh()} className="focus-ring rounded font-medium text-accent hover:underline">Retry</button>
              </p>
            )}

            {load.status === 'ready' && (
              <>
                <div className="flex flex-wrap items-end gap-3">
                  <div>
                    <label htmlFor="pg-filter" className={label}>Status</label>
                    <select id="pg-filter" value={filter} onChange={(e) => setFilter(e.target.value as ChangeStatus | '')} className={field}>
                      <option value="">All</option>
                      {CHANGE_STATUSES.map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}
                    </select>
                  </div>
                  <Button variant="secondary" onClick={() => setShowForm((v) => !v)}>{showForm ? 'Close form' : 'Propose a change'}</Button>
                  {!load.isApprover && <p className="text-xs text-text-secondary">You are not on the approver list: you can propose and withdraw your own changes, not approve.</p>}
                </div>
                {flash && <p role="status" className="text-sm text-success">{flash}</p>}

                {showForm && <ProposeForm onDone={(ref) => { setShowForm(false); setFlash(`Submitted ${ref}. A second approver must approve it.`); void refresh(); }} />}

                <ul className="space-y-3">
                  {load.rows.length === 0 && <li className="rounded-2xl border border-border bg-bg-secondary p-6 text-sm text-text-secondary">No changes recorded yet.</li>}
                  {load.rows.map((c) => (
                    <li key={c.id} className="rounded-2xl border border-border bg-bg-secondary p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-semibold text-text-primary"><span className="font-mono" dir="ltr">{c.changeRef}</span> · {c.title}</p>
                          <p className="text-xs text-text-secondary">{c.kind === 'baseline' ? 'Baseline · ' : ''}effective {c.effectiveDate} · {c.affectedPlans.length ? c.affectedPlans.join(', ') : 'no plans listed'}</p>
                        </div>
                        <div className="flex items-center gap-2">
                          <StatusBadge status={c.status} />
                          <Button variant="ghost" size="sm" aria-expanded={openId === c.id} onClick={() => setOpenId(openId === c.id ? null : c.id)}>{openId === c.id ? 'Hide' : 'Details'}</Button>
                        </div>
                      </div>
                      {openId === c.id && <div className="mt-4 border-t border-border pt-4"><ChangeDetail id={c.id} isApprover={load.isApprover} onChanged={() => void refresh()} /></div>}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </>
        )}
      </div>
    </DashboardLayout>
  );
}
