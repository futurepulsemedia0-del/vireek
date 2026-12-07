// /staff/partner-tiers — partner tier definitions, tier change requests (staff approval), and staff-proposed changes (Vireek employees only).
// Data + writes: staff_partner_tier_* RPCs (20290315000000_partner_tiers.sql). Each re-checks is_vireek_staff(); the database also refuses
// to let the person who made a request decide it, and refuses any tier change that did not go through an approved request.
// English-only like its siblings /staff/partner-commissions and /staff/partner-payouts (internal console).
// TODO(owner): requirement values, default revenue shares and tier labels are entered here by the owner; nothing is pre-filled.
import { useCallback, useEffect, useState } from 'react';
import { Layers, RefreshCw } from 'lucide-react';
import { Header } from '@/components/Header';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/contexts/ToastContext';
import { useSEO } from '@/lib/seo';
import {
  REQUEST_STATUS_LABEL,
  TIER_REASON_MAX,
  canDecide,
  describeCheck,
  reasonProblem,
  type StaffTierRequest,
  type TierDefinition,
  type TierRequestStatus,
} from '@/lib/partnerTiers';
import {
  decideTierRequest,
  fetchTierDefinitions,
  fetchTierRequests,
  proposeTierChange,
  saveTierDefinition,
  type TierDefinitionInput,
} from '@/lib/partnerTiersApi';

function SEO() {
  useSEO({
    title: 'Partner tiers — Staff',
    description: 'Internal: partner tier definitions and tier change approvals.',
    canonical: 'https://vireek.com/staff/partner-tiers',
  });
  return null;
}

const errMsg = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong.');
const inputCls = 'mt-1 w-full rounded-lg border border-border bg-bg-primary px-3 py-2 text-text-primary';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATUS_FILTERS: TierRequestStatus[] = ['pending', 'approved', 'rejected', 'cancelled'];

const EMPTY_DEF: TierDefinitionInput = {
  slug: '', label: '', sortOrder: 0, active: true, configStatus: 'todo_owner',
  minActiveReferrals: null, minActiveMrrCents: null, minTenureDays: null,
  requiresCertification: false, requiresActiveAgreement: false, defaultRevenueSharePct: null, notes: '',
};

const toInput = (d: TierDefinition): TierDefinitionInput => ({
  slug: d.slug, label: d.label, sortOrder: d.sortOrder, active: d.active, configStatus: d.configStatus,
  minActiveReferrals: d.minActiveReferrals, minActiveMrrCents: d.minActiveMrrCents, minTenureDays: d.minTenureDays,
  requiresCertification: d.requiresCertification, requiresActiveAgreement: d.requiresActiveAgreement,
  defaultRevenueSharePct: d.defaultRevenueSharePct, notes: d.notes ?? '',
});

const intOrNull = (v: string): number | null => (v.trim() === '' ? null : Number(v));

export function StaffPartnerTiersPage() {
  const { toast } = useToast();
  const [status, setStatus] = useState<TierRequestStatus>('pending');
  const [requests, setRequests] = useState<StaffTierRequest[] | null>(null);
  const [defs, setDefs] = useState<TierDefinition[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [deciding, setDeciding] = useState<{ id: string; approve: boolean } | null>(null);
  const [decisionReason, setDecisionReason] = useState('');
  const [form, setForm] = useState<TierDefinitionInput | null>(null);
  const [proposal, setProposal] = useState({ partnerId: '', toTier: '', reason: '' });

  const load = useCallback(async () => {
    try {
      setError(null);
      const [r, d] = await Promise.all([fetchTierRequests(status), fetchTierDefinitions()]);
      setRequests(r);
      setDefs(d);
    } catch (e) {
      setError(errMsg(e));
    }
  }, [status]);

  useEffect(() => { void load(); }, [load]);

  const run = async (fn: () => Promise<string>) => {
    setBusy(true);
    try {
      toast(await fn(), 'success');
      await load();
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  const submitDecision = () => {
    if (!deciding) return;
    const problem = reasonProblem(decisionReason);
    if (problem) { toast(problem, 'error'); return; }
    const { id, approve } = deciding;
    void run(async () => {
      const r = await decideTierRequest(id, approve, decisionReason.trim());
      setDeciding(null);
      setDecisionReason('');
      return approve
        ? r.agreementReviewNeeded
          ? 'Approved. The partner agreement may need a new version: the tier change did not change commission terms.'
          : 'Approved.'
        : 'Rejected.';
    });
  };

  const submitProposal = () => {
    if (!UUID.test(proposal.partnerId.trim())) { toast('Enter the partner id (a UUID, shown on /staff/partner-commissions).', 'error'); return; }
    if (!proposal.toTier) { toast('Pick the target tier.', 'error'); return; }
    const problem = reasonProblem(proposal.reason);
    if (problem) { toast(problem, 'error'); return; }
    void run(async () => {
      await proposeTierChange(proposal.partnerId.trim(), proposal.toTier, proposal.reason.trim());
      setProposal({ partnerId: '', toTier: '', reason: '' });
      return 'Proposal created. A different staff member must approve it.';
    });
  };

  const saveDef = () => {
    if (!form) return;
    if (!/^[a-z][a-z0-9_]{1,31}$/.test(form.slug)) { toast('Slug: 2–32 characters, lowercase letters, digits or underscore, starting with a letter.', 'error'); return; }
    if (form.label.trim().length < 2) { toast('Enter a label.', 'error'); return; }
    for (const [n, v] of [['Min active referrals', form.minActiveReferrals], ['Min recurring revenue (cents)', form.minActiveMrrCents], ['Min tenure (days)', form.minTenureDays]] as const) {
      if (v !== null && (!Number.isInteger(v) || v < 0)) { toast(`${n} must be a whole number, zero or more.`, 'error'); return; }
    }
    if (form.defaultRevenueSharePct !== null && !(form.defaultRevenueSharePct >= 0 && form.defaultRevenueSharePct <= 100)) { toast('Default revenue share must be between 0 and 100.', 'error'); return; }
    if (form.configStatus === 'confirmed' && !window.confirm('[COUNSEL] Confirming makes this tier requestable by partners. Have the requirements and any revenue share been approved by the owner?')) return;
    const input = form;
    void run(async () => { await saveTierDefinition({ ...input, label: input.label.trim(), notes: input.notes.trim() }); setForm(null); return 'Tier saved.'; });
  };

  const confirmedTiers = (defs ?? []).filter((d) => d.active && d.configStatus === 'confirmed');

  return (
    <>
      <SEO />
      <Header />
      <main className="min-h-screen bg-bg-primary px-4 pb-20 pt-28 sm:px-6">
        <div className="mx-auto max-w-6xl">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <Layers className="text-accent" size={22} aria-hidden="true" />
                <h1 className="text-2xl font-bold tracking-tight text-text-primary">Partner tiers</h1>
              </div>
              <p className="mt-1 max-w-2xl text-sm text-text-secondary">
                A tier change never changes commission terms. Terms stay in the partner agreement; if a tier has a default revenue share that differs from the agreement, you are told after approval.
              </p>
            </div>
            <Button variant="secondary" size="sm" onClick={() => void load()} disabled={busy}><RefreshCw size={14} aria-hidden="true" /> Refresh</Button>
          </div>

          {error && <p role="alert" className="mt-6 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>}

          <h2 className="mt-8 text-lg font-semibold text-text-primary">Requests</h2>
          <div className="mt-2 flex flex-wrap gap-2" role="tablist" aria-label="Request status">
            {STATUS_FILTERS.map((s) => (
              <button
                key={s}
                type="button"
                role="tab"
                aria-selected={status === s}
                onClick={() => setStatus(s)}
                className={`focus-ring rounded-lg px-3 py-1.5 text-sm font-medium ${status === s ? 'bg-accent/10 text-accent' : 'text-text-secondary hover:bg-bg-tertiary'}`}
              >
                {REQUEST_STATUS_LABEL[s]}
              </button>
            ))}
          </div>

          <div className="mt-3 overflow-x-auto rounded-xl border border-border">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-bg-tertiary/50 text-xs font-semibold uppercase tracking-wide text-text-secondary">
                <tr><th className="px-4 py-3">Partner</th><th className="px-4 py-3">Change</th><th className="px-4 py-3">From</th><th className="px-4 py-3">Requirements</th><th className="px-4 py-3">Reason</th><th className="px-4 py-3">Date</th><th className="px-4 py-3"><span className="sr-only">Actions</span></th></tr>
              </thead>
              <tbody className="divide-y divide-border">
                {requests === null ? (
                  <tr><td colSpan={7} className="px-4 py-6 text-text-secondary">Loading…</td></tr>
                ) : requests.length === 0 ? (
                  <tr><td colSpan={7} className="px-4 py-6 text-text-secondary">Nothing here.</td></tr>
                ) : requests.map((r) => (
                  <tr key={r.id} className="align-top">
                    <td className="px-4 py-3 text-text-primary">{r.companyName}<div className="font-mono text-[11px] text-text-secondary">{r.partnerId}</div></td>
                    <td className="px-4 py-3 text-text-primary">{r.fromTier} → {r.toTier}</td>
                    <td className="px-4 py-3 text-text-secondary">{r.initiatedBy === 'staff' ? (r.requestedByMe ? 'You (staff)' : 'Staff') : 'Partner'}</td>
                    <td className="px-4 py-3 text-text-secondary">
                      {r.overrideRequirements && <p className="font-medium text-warning">Override: requirements not met</p>}
                      {r.evaluation?.checks.map((c) => <p key={c.key}>{c.met ? '✓' : '✗'} {describeCheck(c)}</p>)}
                      {!r.overrideRequirements && (r.evaluation?.checks.length ?? 0) === 0 && <p>No requirements</p>}
                    </td>
                    <td className="max-w-xs px-4 py-3 text-text-secondary">{r.reason}{r.decisionReason && <p className="mt-1 text-text-primary">Decision: {r.decisionReason}</p>}</td>
                    <td className="px-4 py-3 text-text-secondary">{new Date(r.createdAt).toLocaleDateString()}</td>
                    <td className="px-4 py-3">
                      {r.status === 'pending' && (
                        <div className="flex gap-2">
                          <Button size="xs" disabled={!canDecide(r) || busy} disabledReason="A different staff member must decide a request you made." onClick={() => { setDeciding({ id: r.id, approve: true }); setDecisionReason(''); }}>Approve</Button>
                          <Button size="xs" variant="danger" disabled={!canDecide(r) || busy} disabledReason="A different staff member must decide a request you made." onClick={() => { setDeciding({ id: r.id, approve: false }); setDecisionReason(''); }}>Reject</Button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {deciding && (
            <div className="mt-4 rounded-xl border border-border bg-bg-secondary p-4" role="group" aria-label={deciding.approve ? 'Approve request' : 'Reject request'}>
              <label htmlFor="decision-reason" className="text-sm font-medium text-text-primary">{deciding.approve ? 'Why are you approving?' : 'Why are you rejecting?'} (kept in the audit trail)</label>
              <textarea id="decision-reason" value={decisionReason} onChange={(e) => setDecisionReason(e.target.value)} maxLength={TIER_REASON_MAX} rows={3} className={inputCls} />
              <div className="mt-2 flex gap-2">
                <Button size="sm" variant={deciding.approve ? 'primary' : 'danger'} loading={busy} onClick={submitDecision}>{deciding.approve ? 'Approve' : 'Reject'}</Button>
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => setDeciding(null)}>Cancel</Button>
              </div>
            </div>
          )}

          <h2 className="mt-10 text-lg font-semibold text-text-primary">Propose a change for a partner</h2>
          <div className="mt-2 grid gap-3 rounded-xl border border-border bg-bg-secondary p-4 sm:grid-cols-3">
            <div>
              <label htmlFor="p-partner" className="text-xs font-medium text-text-secondary">Partner id</label>
              <input id="p-partner" value={proposal.partnerId} onChange={(e) => setProposal({ ...proposal, partnerId: e.target.value })} className={inputCls} placeholder="00000000-0000-…" />
            </div>
            <div>
              <label htmlFor="p-tier" className="text-xs font-medium text-text-secondary">Target tier (confirmed tiers only)</label>
              <select id="p-tier" value={proposal.toTier} onChange={(e) => setProposal({ ...proposal, toTier: e.target.value })} className={inputCls}>
                <option value="">Select…</option>
                {confirmedTiers.map((d) => <option key={d.slug} value={d.slug}>{d.label}</option>)}
              </select>
            </div>
            <div className="sm:col-span-3">
              <label htmlFor="p-reason" className="text-xs font-medium text-text-secondary">Reason (10–{TIER_REASON_MAX} characters; required, also when requirements are overridden)</label>
              <textarea id="p-reason" rows={2} maxLength={TIER_REASON_MAX} value={proposal.reason} onChange={(e) => setProposal({ ...proposal, reason: e.target.value })} className={inputCls} />
            </div>
            <div className="sm:col-span-3"><Button size="sm" loading={busy} onClick={submitProposal}>Create proposal</Button></div>
          </div>

          <div className="mt-10 flex items-center justify-between">
            <h2 className="text-lg font-semibold text-text-primary">Tier definitions</h2>
            <Button size="sm" variant="secondary" onClick={() => setForm({ ...EMPTY_DEF })}>New tier</Button>
          </div>
          <div className="mt-2 overflow-x-auto rounded-xl border border-border">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-bg-tertiary/50 text-xs font-semibold uppercase tracking-wide text-text-secondary">
                <tr><th className="px-4 py-3">Tier</th><th className="px-4 py-3">State</th><th className="px-4 py-3">Requirements</th><th className="px-4 py-3">Default share</th><th className="px-4 py-3"><span className="sr-only">Actions</span></th></tr>
              </thead>
              <tbody className="divide-y divide-border">
                {(defs ?? []).map((d) => (
                  <tr key={d.slug}>
                    <td className="px-4 py-3 text-text-primary">{d.label}<div className="font-mono text-[11px] text-text-secondary">{d.slug}</div></td>
                    <td className="px-4 py-3 text-text-secondary">{d.active ? 'Active' : 'Inactive'} · {d.configStatus === 'confirmed' ? 'Confirmed' : 'Not confirmed (TODO owner)'}</td>
                    <td className="px-4 py-3 text-text-secondary">
                      {[
                        d.minActiveReferrals !== null && `${d.minActiveReferrals}+ active referrals`,
                        d.minActiveMrrCents !== null && `$${(d.minActiveMrrCents / 100).toLocaleString('en-US')}+ recurring revenue`,
                        d.minTenureDays !== null && `${d.minTenureDays}+ days`,
                        d.requiresCertification && 'certified',
                        d.requiresActiveAgreement && 'active agreement',
                      ].filter(Boolean).join(' · ') || '—'}
                    </td>
                    <td className="px-4 py-3 text-text-secondary">{d.defaultRevenueSharePct === null ? '—' : `${d.defaultRevenueSharePct}%`}</td>
                    <td className="px-4 py-3 text-right"><Button size="xs" variant="secondary" onClick={() => setForm(toInput(d))}>Edit</Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {form && (
            <div className="mt-4 grid gap-3 rounded-xl border border-border bg-bg-secondary p-4 sm:grid-cols-3" role="group" aria-label="Edit tier">
              <div><label htmlFor="d-slug" className="text-xs font-medium text-text-secondary">Slug</label><input id="d-slug" value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value.toLowerCase() })} className={inputCls} /></div>
              <div><label htmlFor="d-label" className="text-xs font-medium text-text-secondary">Label</label><input id="d-label" value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} className={inputCls} /></div>
              <div><label htmlFor="d-sort" className="text-xs font-medium text-text-secondary">Sort order</label><input id="d-sort" type="number" value={form.sortOrder} onChange={(e) => setForm({ ...form, sortOrder: Number(e.target.value) || 0 })} className={inputCls} /></div>
              <div><label htmlFor="d-refs" className="text-xs font-medium text-text-secondary">Min active referrals</label><input id="d-refs" inputMode="numeric" value={form.minActiveReferrals ?? ''} onChange={(e) => setForm({ ...form, minActiveReferrals: intOrNull(e.target.value) })} className={inputCls} /></div>
              <div><label htmlFor="d-mrr" className="text-xs font-medium text-text-secondary">Min recurring revenue (cents)</label><input id="d-mrr" inputMode="numeric" value={form.minActiveMrrCents ?? ''} onChange={(e) => setForm({ ...form, minActiveMrrCents: intOrNull(e.target.value) })} className={inputCls} /></div>
              <div><label htmlFor="d-days" className="text-xs font-medium text-text-secondary">Min days as approved partner</label><input id="d-days" inputMode="numeric" value={form.minTenureDays ?? ''} onChange={(e) => setForm({ ...form, minTenureDays: intOrNull(e.target.value) })} className={inputCls} /></div>
              <div><label htmlFor="d-share" className="text-xs font-medium text-text-secondary">Default revenue share % (informational)</label><input id="d-share" inputMode="decimal" value={form.defaultRevenueSharePct ?? ''} onChange={(e) => setForm({ ...form, defaultRevenueSharePct: intOrNull(e.target.value) })} className={inputCls} /></div>
              <label className="flex items-center gap-2 pt-6 text-sm text-text-primary"><input type="checkbox" checked={form.requiresCertification} onChange={(e) => setForm({ ...form, requiresCertification: e.target.checked })} /> Requires certification</label>
              <label className="flex items-center gap-2 pt-6 text-sm text-text-primary"><input type="checkbox" checked={form.requiresActiveAgreement} onChange={(e) => setForm({ ...form, requiresActiveAgreement: e.target.checked })} /> Requires active agreement</label>
              <label className="flex items-center gap-2 text-sm text-text-primary"><input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} /> Active</label>
              <div>
                <label htmlFor="d-status" className="text-xs font-medium text-text-secondary">State</label>
                <select id="d-status" value={form.configStatus} onChange={(e) => setForm({ ...form, configStatus: e.target.value === 'confirmed' ? 'confirmed' : 'todo_owner' })} className={inputCls}>
                  <option value="todo_owner">Not confirmed (partners cannot request it)</option>
                  <option value="confirmed">Confirmed (partners can request it)</option>
                </select>
              </div>
              <div className="sm:col-span-3"><label htmlFor="d-notes" className="text-xs font-medium text-text-secondary">Internal notes</label><textarea id="d-notes" rows={2} maxLength={1000} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className={inputCls} /></div>
              <div className="flex gap-2 sm:col-span-3"><Button size="sm" loading={busy} onClick={saveDef}>Save tier</Button><Button size="sm" variant="ghost" disabled={busy} onClick={() => setForm(null)}>Close</Button></div>
            </div>
          )}
        </div>
      </main>
    </>
  );
}
