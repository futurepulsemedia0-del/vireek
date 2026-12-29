/** Trust Hub — /dashboard/trust-hub. Live data only; access is enforced by RLS/RPC, not by these tabs. */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { DashboardLayout } from '@/components/DashboardNav';
import { Bar, Orb, useHubKeys, useT } from './trustHubKit';
import { MergeDialog } from '@/components/duplicates/MergeDialog';
import { fetchTrustPassports, formatRate } from '@/lib/trustPassport';
import { fetchCustomersByTrust, trustTier } from '@/lib/customerTrustBank';
import { canManageDuplicates, fetchDuplicatePairs, REASON_LABELS, type DuplicatePair } from '@/lib/duplicates';
import { supabase } from '@/lib/supabase';
import { fetchTechnicianChecks, fetchTechnicianSubjects, requestVerification, US_JURISDICTIONS } from '@/lib/verificationNetwork';
import {
  fetchReputationOverview, friendlyReputationError, issueReputationCredential,
  revokeReputationCredential, rowStatus, setReputationConsent, type RepOverview,
} from '@/lib/reputationCredentials/api';
import { REPUTATION_SCOPES, SCOPE_LABEL, type ReputationScope } from '@/lib/reputationCredentials/core';

const BOX = 'rounded-xl border border-border bg-bg-secondary p-4';
const BTN = 'focus-ring min-h-11 rounded-lg border border-border px-3 text-sm font-semibold text-text-primary disabled:opacity-50';
const CHIP = 'inline-block rounded-md px-2 py-0.5 text-xs font-medium';
const MUTED = 'text-xs text-text-secondary';
const day = (v: string | null) => (v ? new Date(v).toLocaleDateString() : '—');

function useLoad<T>(load: () => Promise<T>) {
  const [state, set] = useState<{ data?: T; error?: boolean; loading: boolean }>({ loading: true });
  const seq = useRef(0);
  const reload = useCallback(() => {
    const id = ++seq.current;
    set({ loading: true });
    load().then(
      (data) => id === seq.current && set({ data, loading: false }),
      () => id === seq.current && set({ error: true, loading: false }),
    );
  }, [load]);
  useEffect(() => { reload(); return () => { seq.current++; }; }, [reload]);
  return { ...state, reload };
}

function Load<T>({ q, children }: { q: ReturnType<typeof useLoad<T>>; children: (d: T) => ReactNode }) {
  const { t } = useT();
  if (q.loading) return <div role="status" aria-label="Loading" className="h-44 animate-pulse rounded-xl bg-bg-secondary" />;
  if (q.error || q.data === undefined) {
    return <div role="alert" className={BOX}><p className="mb-2 text-sm">{t('This section could not load.')}</p><button type="button" className={BTN} onClick={q.reload}>{t('Retry')}</button></div>;
  }
  return <>{children(q.data)}</>;
}

function Table({ head, rows, empty }: { head: string[]; rows: { key: string; cells: ReactNode[] }[]; empty: string }) {
  const { t } = useT();
  if (!rows.length) return <p className={`${BOX} text-sm text-text-secondary`}>{t(empty)}</p>;
  return (
    <div className={`${BOX} max-h-[28rem] overflow-auto`}>
      <table className="w-full text-sm text-text-primary">
        <thead><tr>{head.map((h) => <th key={h} scope="col" className={`${MUTED} px-3 py-2 text-start font-medium`}>{h && t(h)}</th>)}</tr></thead>
        <tbody>{rows.map((r) => <tr key={r.key} className="border-t border-border">{r.cells.map((c, i) => <td key={i} className="px-3 py-3 align-top">{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

function More({ to, label }: { to: string; label: string }) {
  const { t } = useT();
  return <Link to={to} className={`${BTN} inline-flex items-center`}>{t(label)}</Link>;
}

function Business() {
  const { t } = useT();
  const q = useLoad(fetchReputationOverview);
  return <Load q={q}>{(d) => <Table head={['Credential', 'Technician', 'Issuer', 'Expires']} empty="No licenses on file yet."
    rows={d.licenses.map((l) => {
      const left = l.expires_at ? Math.ceil((Date.parse(l.expires_at) - Date.now()) / 864e5) : null;
      return { key: l.id, cells: [l.name ?? l.type, d.technicians.find((t) => t.id === l.technician_id)?.name ?? '—', l.issuer ?? '—',
        <span className={`${CHIP} ${left !== null && left <= 45 ? 'bg-accent/10 text-accent' : 'bg-success-subtle text-success'}`}>
          {left !== null && left < 0 ? t('Expired') : day(l.expires_at)}</span>] };
    })} />}</Load>;
}

const loadPassports = () => fetchTrustPassports();
function Passports() {
  const { t } = useT();
  const q = useLoad(loadPassports);
  return <Load q={q}>{(d) => <Table head={['Technician', 'Jobs', 'First-time fix', 'Rating', 'Certifications']} empty="No technicians yet."
    rows={d.map((p) => ({ key: p.technician_id, cells: [p.technician_name, p.jobs_completed, formatRate(p.first_time_fix_rate),
      p.customer_rating_avg === null ? '—' : `${p.customer_rating_avg} (${p.customer_rating_count})`, p.certifications.join(', ') || '—'] }))} />}</Load>;
}

const loadCustomers = () => fetchCustomersByTrust(500);
function Customers() {
  const { t } = useT();
  const q = useLoad(loadCustomers);
  const [text, setText] = useState('');
  const [band, setBand] = useState('All');
  return <Load q={q}>{(d) => {
    const bands = ['High trust', 'Stable', ...new Set(d.map((c) => trustTier(c.trust_score).label))].filter((v, i, a) => a.indexOf(v) === i);
    const list = d.filter((c) => (band === 'All' || trustTier(c.trust_score).label === band) && c.name.toLowerCase().includes(text.toLowerCase()));
    return <div className="space-y-3">
      <Bar parts={bands.map((b) => ({ label: t(b), value: d.filter((c) => trustTier(c.trust_score).label === b).length }))} />
      <p className={MUTED}>{bands.map((b) => `${t(b)}: ${d.filter((c) => trustTier(c.trust_score).label === b).length}`).join(' · ')} (≤ 500). {t('Never use this to refuse emergency service.')}</p>
      <div className="flex flex-wrap gap-2">
        <input type="search" data-hub-search aria-label={t('Search customers')} placeholder={t('Search customers')} value={text} onChange={(e) => setText(e.target.value)} className="focus-ring min-h-11 rounded-lg border border-border bg-bg-secondary px-3 text-sm" />
        {['All', ...bands].map((b) => <button key={b} type="button" aria-pressed={band === b} className={`${BTN} ${band === b ? 'bg-accent/10' : ''}`} onClick={() => setBand(b)}>{t(b)}</button>)}
      </div>
      <Table head={['Customer', 'Score', 'Standing']} empty="No matching customers." rows={list.map((c) => {
        const tier = trustTier(c.trust_score);
        return { key: c.id, cells: [c.name, c.trust_score, <span className={`${CHIP} ${tier.className}`}>{t(tier.label)}</span>] };
      })} />
      <More to="/dashboard/trust-bank" label="Open Trust Bank (history and events)" />
    </div>;
  }}</Load>;
}

const loadPairs = () => fetchDuplicatePairs('customers', 20);
function Merges() {
  const { t } = useT();
  const q = useLoad(loadPairs);
  const [target, setTarget] = useState<DuplicatePair | null>(null);
  return <Load q={q}>{(d) => <div className="space-y-3">
    <p className={MUTED}>{d.total} · {t('A person reviews every merge.')}</p>
    <Table head={['Records', 'Evidence', 'Confidence', '']} empty="No duplicates found." rows={d.pairs.map((p) => ({ key: p.key,
      cells: [`${p.a.name} + ${p.b.name}`, p.reasons.map((r) => t(REASON_LABELS[r])).join(', '), t(p.confidence),
        <button type="button" className={BTN} onClick={() => setTarget(p)}>{t('Review')}</button>] }))} />
    <MergeDialog pair={target} onClose={() => setTarget(null)} onMerged={() => { setTarget(null); q.reload(); }} />
    <More to="/dashboard/duplicates" label="Review and merge" />
  </div>}</Load>;
}

function Checks({ id }: { id: string }) {
  const { t } = useT();
  const load = useCallback(() => fetchTechnicianChecks(id), [id]);
  const q = useLoad(load);
  return <Load q={q}>{(d) => <Table head={['Check', 'Status', 'Checked', 'Expires']} empty="No verification checks yet."
    rows={d.map((c) => ({ key: c.id, cells: [t(c.kind), <>{t(c.status.replace(/_/g, ' '))}<div className={MUTED}>{c.reason}</div></>, day(c.checked_at), day(c.expires_on)] }))} />}</Load>;
}

function RequestChecks({ id, onDone }: { id: string; onDone: () => void }) {
  const { t } = useT();
  const { toast } = useToast();
  const load = useCallback(() => fetchTechnicianSubjects(id), [id]);
  const q = useLoad(load);
  const [state, setState] = useState('');
  const [busy, setBusy] = useState(false);
  const ask = async (input: Parameters<typeof requestVerification>[0]) => {
    setBusy(true);
    try {
      const r = await requestVerification(input);
      toast(r.processing ? t('Verification is already running') : t('Verification requested.'), 'success');
      onDone();
    } catch (e) {
      toast(e instanceof Error ? e.message : t('Request failed.'), 'error');
    } finally { setBusy(false); }
  };
  return <Load q={q}>{(d) => <div className={`${BOX} flex flex-wrap gap-2`}>
    <select aria-label={t('Issuing state')} value={state} onChange={(e) => setState(e.target.value)} className="focus-ring rounded-lg border border-border bg-bg-secondary px-2 text-sm">
      <option value="">{t('Issuing state')}</option>{US_JURISDICTIONS.map((x) => <option key={x}>{x}</option>)}
    </select>
    {d.credentials.map((c) => <button key={c.id} type="button" disabled={busy} className={BTN} onClick={() => void ask({ technicianId: id, kind: 'license', credentialId: c.id, jurisdiction: state || undefined })}>{t('Verify')}: {c.credential_name ?? c.credential_type}</button>)}
    {d.policies.map((p) => <button key={p.id} type="button" disabled={busy} className={BTN} onClick={() => void ask({ technicianId: id, kind: 'insurance', policyId: p.id })}>{t('Verify')}: {p.carrier}</button>)}
    {!d.credentials.length && !d.policies.length && <p className={MUTED}>{t('No license or policy to verify.')}</p>}
  </div>}</Load>;
}

const LOG_LABEL: Record<string, string> = { consent_granted: 'Consent granted', consent_revoked: 'Consent revoked', link_created: 'Link created', link_revoked: 'Link revoked' };
async function loadLog() {
  const { data, error } = await supabase.from('trust_access_log').select('id, action, subject_type, created_at').order('created_at', { ascending: false }).limit(50);
  if (error) throw error;
  return data as { id: string; action: string; subject_type: string; created_at: string }[];
}
function AccessLog() {
  const { t } = useT();
  const q = useLoad(loadLog);
  return <Load q={q}>{(d) => <Table head={['Event', 'Subject', 'Time']} empty="No events yet." rows={d.map((r) => ({ key: r.id,
    cells: [t(LOG_LABEL[r.action] ?? r.action), t(r.subject_type), new Date(r.created_at).toLocaleString()] }))} />}</Load>;
}

function Verification() {
  const { t } = useT();
  const q = useLoad(fetchReputationOverview);
  const [picked, setPicked] = useState('');
  const [version, setVersion] = useState(0);
  return <Load q={q}>{(d) => {
    const id = picked || d.self_technician_id || d.technicians[0]?.id;
    if (!id) return <p className={BOX}>{t('No technicians to verify yet.')}</p>;
    return <div className="space-y-3">
      <select aria-label={t('Technician')} value={id} onChange={(e) => setPicked(e.target.value)} className="focus-ring min-h-11 rounded-lg border border-border bg-bg-secondary px-3 text-sm">
        {d.technicians.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
      </select>
      <Checks key={`${id}-${version}`} id={id} />
      <RequestChecks key={id} id={id} onDone={() => setVersion((v) => v + 1)} />
      <More to="/dashboard/verification-network" label="Background checks and manual review" />
    </div>;
  }}</Load>;
}

function Sharing({ d, reload }: { d: RepOverview; reload: () => void }) {
  const { t } = useT();
  const { toast } = useToast();
  const subject = d.is_manager ? null : d.self_technician_id;
  const granted = d.consents.find((c) => c.technician_id === subject)?.scopes ?? [];
  const [scopes, setScopes] = useState<ReputationScope[]>(granted);
  const [days, setDays] = useState(7);
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [revoking, setRevoking] = useState('');
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try { await fn(); toast(ok, 'success'); setRevoking(''); reload(); }
    catch (e) { toast(friendlyReputationError(e), 'error'); }
    finally { setBusy(false); }
  };
  if (!d.is_manager && !subject) return <p className={BOX}>{t('Your account is not linked to a technician.')}</p>;
  return <div className="space-y-3">
    <fieldset className={BOX} disabled={busy}>
      <legend className="text-sm font-semibold">{t('Fields to share')}</legend>
      {REPUTATION_SCOPES.map((s) => <label key={s} className="flex min-h-11 items-center gap-2 text-sm">
        <input type="checkbox" checked={scopes.includes(s)} onChange={(e) => setScopes(e.target.checked ? [...scopes, s] : scopes.filter((x) => x !== s))} />{t(SCOPE_LABEL[s])}
      </label>)}
      <p className={`${MUTED} mb-2`}>{t('Saving fewer fields can revoke links already issued.')}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={BTN} onClick={() => void run(() => setReputationConsent(subject, scopes), t('Consent saved.'))}>{t('Save consent')}</button>
        <select aria-label="Link expiry" value={days} onChange={(e) => setDays(Number(e.target.value))} className="focus-ring rounded-lg border border-border bg-bg-secondary px-2 text-sm"><option value={7}>{t('7 days')}</option><option value={30}>{t('30 days')}</option></select>
        <button type="button" className={BTN} disabled={!granted.length} onClick={() => void run(async () => setLink((await issueReputationCredential({ technicianId: subject, scopes: granted, validDays: days })).link), t('Link created.'))}>{t('Create link')}</button>
      </div>
      {link && <p dir="ltr" className="mt-2 break-all font-mono text-xs">{link}</p>}
    </fieldset>
    <Table head={['Shared with link', 'Expires', 'Status', '']} empty="No links issued yet." rows={d.credentials.map((c) => ({ key: c.id, cells: [c.subject_name, day(c.expires_at), t(rowStatus(c)),
      rowStatus(c) === 'valid' && <button type="button" disabled={busy} className={BTN} onClick={() => revoking === c.id ? void run(() => revokeReputationCredential(c.id, ''), t('Link revoked.')) : setRevoking(c.id)}>{revoking === c.id ? t('Confirm revoke') : t('Revoke')}</button>] }))} />
  </div>;
}

function Consent() {
  const q = useLoad(fetchReputationOverview);
  const [version, setVersion] = useState(0);
  const reload = () => { q.reload(); setVersion((v) => v + 1); };
  return <div className="space-y-3"><Load q={q}>{(d) => <Sharing d={d} reload={reload} />}</Load><AccessLog key={version} /></div>;
}

const TABS = [
  { id: 'business', label: 'Licenses', title: 'Every check names its source and date', View: Business, manager: false },
  { id: 'passport', label: 'Technician passport', title: 'Numbers come from real job outcomes', View: Passports, manager: true },
  { id: 'customers', label: 'Customer trust', title: 'What customers have earned', View: Customers, manager: true },
  { id: 'merges', label: 'Identity merges', title: 'Possible duplicates to review', View: Merges, manager: true },
  { id: 'network', label: 'Verification', title: 'Ask the source, not the person', View: Verification, manager: false },
  { id: 'consent', label: 'Consent & sharing', title: 'Who can see what', View: Consent, manager: false },
];

export function TrustHubPage() {
  const { isOwner, permissions } = useAuth();
  const [params, setParams] = useSearchParams();
  const manager = canManageDuplicates(isOwner, permissions);
  const tabs = TABS.filter((t) => manager || !t.manager);
  const active = tabs.find((x) => x.id === params.get('tab')) ?? tabs[0];
  const { t, fa } = useT();
  const ids = tabs.map((x) => x.id).join();
  const list = useMemo(() => ids.split(','), [ids]);
  const go = useCallback((id: string) => setParams({ tab: id }), [setParams]);
  useHubKeys(list, go);
  return (
    <DashboardLayout activeLabel="Trust Hub">
      <div dir={fa ? 'rtl' : 'ltr'} lang={fa ? 'fa' : 'en'}>
        <nav aria-label="Trust sections" className="mb-6 flex gap-1 overflow-x-auto border-b border-border">
          {tabs.map((x) => <button key={x.id} type="button" aria-current={x === active ? 'page' : undefined} onClick={() => go(x.id)}
            className={`focus-ring min-h-11 whitespace-nowrap border-b-2 px-4 text-sm ${x === active ? 'border-accent font-semibold text-accent' : 'border-transparent text-text-secondary'}`}>{t(x.label)}</button>)}
        </nav>
        <header className="mb-4 flex items-center gap-3"><Orb /><h1 className="text-3xl font-semibold text-text-primary">{t(active.title)}</h1></header>
        <active.View key={active.id} />
        <p className={`${MUTED} mt-6`}>{t('Keys: G then 1–6, / to search')}</p>
      </div>
    </DashboardLayout>
  );
}
