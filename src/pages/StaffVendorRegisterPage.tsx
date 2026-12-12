// /staff/vendor-register — Vireek's own vendor review register (Vireek employees only).
// Data: vendor_review_status_v (read) and vendor_reviews (record a review), see 20290307000000_vendor_review_register.sql.
// Row-level security there requires is_vireek_staff(); route guards are convenience only.
// A recorded review needs a date, an outcome and at least one evidence link (https URL or a docs/ path); the database enforces it.
// English-only like the other internal staff consoles.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ClipboardCheck, RefreshCw } from 'lucide-react';
import { Header } from '@/components/Header';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/contexts/ToastContext';
import { supabase } from '@/lib/supabase';
import { useSEO } from '@/lib/seo';

function SEO() {
  useSEO({
    title: 'Vendor register — Staff',
    description: 'Internal: vendor review register and review due dates.',
    canonical: 'https://vireek.com/staff/vendor-register',
  });
  return null;
}

type ReviewState = 'retired' | 'never_reviewed' | 'overdue' | 'due_soon' | 'current';
type Outcome = 'satisfactory' | 'satisfactory_with_conditions' | 'unsatisfactory';

interface VendorRow {
  id: string;
  vendor_key: string;
  vendor_name: string;
  vendor_kind: string;
  criticality: string;
  is_subprocessor: boolean;
  owner_role: string | null;
  status: string;
  review_interval_months: number;
  last_reviewed_on: string | null;
  last_review_outcome: Outcome | null;
  evidence_count: number;
  next_due_on: string | null;
  review_state: ReviewState;
  days_until_due: number | null;
}

const STATE_LABEL: Record<ReviewState, string> = {
  overdue: 'Overdue',
  never_reviewed: 'Never reviewed',
  due_soon: 'Due soon',
  current: 'Current',
  retired: 'Retired',
};
const STATE_ORDER: Record<ReviewState, number> = { overdue: 0, never_reviewed: 1, due_soon: 2, current: 3, retired: 4 };
const STATE_TONE: Record<ReviewState, string> = {
  overdue: 'text-danger',
  never_reviewed: 'text-warning',
  due_soon: 'text-warning',
  current: 'text-text-secondary',
  retired: 'text-text-secondary',
};
const OUTCOME_LABEL: Record<Outcome, string> = {
  satisfactory: 'Satisfactory',
  satisfactory_with_conditions: 'Satisfactory with conditions',
  unsatisfactory: 'Unsatisfactory',
};
const FILTERS: Array<'all' | ReviewState> = ['all', 'overdue', 'never_reviewed', 'due_soon', 'current', 'retired'];

const inputCls = 'mt-1 w-full rounded-lg border border-border bg-bg-primary px-3 py-2 text-text-primary';
const EVIDENCE_URL = /^(https:\/\/[^\s]{1,500}|docs\/[A-Za-z0-9_./-]{1,300})$/;
const errMsg = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong.');
const today = () => new Date().toISOString().slice(0, 10);

export function StaffVendorRegisterPage() {
  const { toast } = useToast();
  const [rows, setRows] = useState<VendorRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | ReviewState>('all');
  const [busy, setBusy] = useState(false);
  const [reviewing, setReviewing] = useState<VendorRow | null>(null);
  const [form, setForm] = useState({ date: today(), outcome: 'satisfactory' as Outcome, label: '', url: '' });

  const load = useCallback(async () => {
    try {
      setError(null);
      const { data, error: e } = await supabase.from('vendor_review_status_v').select('*').order('vendor_name');
      if (e) throw new Error(e.message);
      setRows((data ?? []) as VendorRow[]);
    } catch (e) {
      setError(errMsg(e));
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const visible = useMemo(() => {
    const list = (rows ?? []).filter((r) => filter === 'all' || r.review_state === filter);
    return [...list].sort((a, b) => STATE_ORDER[a.review_state] - STATE_ORDER[b.review_state] || a.vendor_name.localeCompare(b.vendor_name));
  }, [rows, filter]);

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const r of rows ?? []) c[r.review_state] = (c[r.review_state] ?? 0) + 1;
    return c;
  }, [rows]);

  const startReview = (r: VendorRow) => {
    setReviewing(r);
    setForm({ date: today(), outcome: 'satisfactory', label: '', url: '' });
  };

  const saveReview = async () => {
    if (!reviewing) return;
    if (!form.date) { toast('Pick the review date.', 'error'); return; }
    if (form.label.trim().length < 1 || form.label.trim().length > 120) { toast('Enter an evidence label (1–120 characters).', 'error'); return; }
    if (!EVIDENCE_URL.test(form.url.trim()) || form.url.includes('..') || /^https:\/\/[^/]*@/.test(form.url.trim())) {
      toast('Evidence must be an https link (no credentials) or a path under docs/.', 'error');
      return;
    }
    setBusy(true);
    try {
      // Keep the evidence already on file; the new link is added to it (the table allows at most 20).
      const { data: current, error: readErr } = await supabase.from('vendor_reviews').select('evidence_links').eq('id', reviewing.id).single();
      if (readErr) throw new Error(readErr.message);
      const existing = Array.isArray(current?.evidence_links) ? (current.evidence_links as Array<{ label: string; url: string }>) : [];
      if (existing.length >= 20) throw new Error('This vendor already has 20 evidence links. Ask an admin to tidy them first.');
      const evidence = [...existing, { label: form.label.trim(), url: form.url.trim() }];
      const { error: upErr } = await supabase
        .from('vendor_reviews')
        .update({ last_reviewed_on: form.date, last_review_outcome: form.outcome, evidence_links: evidence })
        .eq('id', reviewing.id);
      if (upErr) throw new Error(upErr.message);
      toast('Review recorded.', 'success');
      setReviewing(null);
      await load();
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <SEO />
      <Header />
      <main className="min-h-screen bg-bg-primary px-4 pb-20 pt-28 sm:px-6">
        <div className="mx-auto max-w-6xl">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <ClipboardCheck className="text-accent" size={22} aria-hidden="true" />
                <h1 className="text-2xl font-bold tracking-tight text-text-primary">Vendor register</h1>
              </div>
              <p className="mt-1 max-w-2xl text-sm text-text-secondary">
                Vireek&rsquo;s own vendors and when each was last reviewed. A review needs a date, an outcome and an evidence link. The register itself proves nothing about a vendor.
              </p>
            </div>
            <Button variant="secondary" size="sm" onClick={() => void load()} disabled={busy}>
              <RefreshCw size={14} aria-hidden="true" /> Refresh
            </Button>
          </div>

          {error && <p role="alert" className="mt-6 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>}

          <div className="mt-6 flex flex-wrap gap-2" role="tablist" aria-label="Review state">
            {FILTERS.map((f) => (
              <button
                key={f}
                type="button"
                role="tab"
                aria-selected={filter === f}
                onClick={() => setFilter(f)}
                className={`focus-ring rounded-lg px-3 py-1.5 text-sm font-medium ${filter === f ? 'bg-accent/10 text-accent' : 'text-text-secondary hover:bg-bg-tertiary'}`}
              >
                {f === 'all' ? `All (${rows?.length ?? 0})` : `${STATE_LABEL[f]} (${counts[f] ?? 0})`}
              </button>
            ))}
          </div>

          <div className="mt-3 overflow-x-auto rounded-xl border border-border">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-bg-tertiary/50 text-xs font-semibold uppercase tracking-wide text-text-secondary">
                <tr>
                  <th className="px-4 py-3">Vendor</th>
                  <th className="px-4 py-3">Criticality</th>
                  <th className="px-4 py-3">State</th>
                  <th className="px-4 py-3">Last review</th>
                  <th className="px-4 py-3">Next due</th>
                  <th className="px-4 py-3">Evidence</th>
                  <th className="px-4 py-3"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows === null && !error ? (
                  <tr><td colSpan={7} className="px-4 py-6 text-text-secondary">Loading…</td></tr>
                ) : visible.length === 0 ? (
                  <tr><td colSpan={7} className="px-4 py-6 text-text-secondary">Nothing here.</td></tr>
                ) : visible.map((r) => (
                  <tr key={r.id} className="align-top">
                    <td className="px-4 py-3 text-text-primary">
                      {r.vendor_name}
                      <div className="font-mono text-[11px] text-text-secondary">{r.vendor_key} · {r.vendor_kind}{r.is_subprocessor ? ' · sub-processor' : ''}</div>
                      {r.owner_role && <div className="text-xs text-text-secondary">Owner: {r.owner_role}</div>}
                    </td>
                    <td className="px-4 py-3 capitalize text-text-secondary">{r.criticality}</td>
                    <td className={`px-4 py-3 font-medium ${STATE_TONE[r.review_state]}`}>{STATE_LABEL[r.review_state]}</td>
                    <td className="px-4 py-3 text-text-secondary">
                      {r.last_reviewed_on ?? '—'}
                      {r.last_review_outcome && <div className="text-xs">{OUTCOME_LABEL[r.last_review_outcome]}</div>}
                    </td>
                    <td className="px-4 py-3 text-text-secondary">
                      {r.next_due_on ?? '—'}
                      {r.days_until_due !== null && r.status === 'active' && (
                        <div className="text-xs">{r.days_until_due < 0 ? `${-r.days_until_due} days late` : `in ${r.days_until_due} days`}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-text-secondary">{r.evidence_count}</td>
                    <td className="px-4 py-3">
                      {r.status === 'active' && (
                        <Button size="xs" variant="secondary" disabled={busy} onClick={() => startReview(r)}>Record review</Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {reviewing && (
            <div className="mt-6 rounded-xl border border-border bg-bg-secondary p-4" role="group" aria-label={`Record review for ${reviewing.vendor_name}`}>
              <h2 className="text-lg font-semibold text-text-primary">Record review: {reviewing.vendor_name}</h2>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="vr-date" className="text-xs font-medium text-text-secondary">Review date</label>
                  <input id="vr-date" type="date" max={today()} value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className={inputCls} />
                </div>
                <div>
                  <label htmlFor="vr-outcome" className="text-xs font-medium text-text-secondary">Outcome</label>
                  <select id="vr-outcome" value={form.outcome} onChange={(e) => setForm({ ...form, outcome: e.target.value as Outcome })} className={inputCls}>
                    {(Object.keys(OUTCOME_LABEL) as Outcome[]).map((o) => <option key={o} value={o}>{OUTCOME_LABEL[o]}</option>)}
                  </select>
                </div>
                <div>
                  <label htmlFor="vr-label" className="text-xs font-medium text-text-secondary">Evidence label</label>
                  <input id="vr-label" maxLength={120} value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} className={inputCls} placeholder="e.g. SOC 2 report 2026" />
                </div>
                <div>
                  <label htmlFor="vr-url" className="text-xs font-medium text-text-secondary">Evidence link (https or docs/ path)</label>
                  <input id="vr-url" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} className={inputCls} placeholder="https://… or docs/…" />
                </div>
              </div>
              <p className="mt-2 text-xs text-text-secondary">Link to the evidence, never paste it. No secrets, contract text or personal data.</p>
              <div className="mt-3 flex gap-2">
                <Button size="sm" loading={busy} onClick={() => void saveReview()}>Save review</Button>
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => setReviewing(null)}>Cancel</Button>
              </div>
            </div>
          )}
        </div>
      </main>
    </>
  );
}
