/**
 * Staff — /staff/mfa-policy
 * MFA enforcement policy (roles, grace, schedule) and audited break-glass for staff.
 * Route is wrapped in <StaffRoute>; every RPC re-checks staff AND AAL2 on the server. English only (staff tool).
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { DashboardLayout } from '@/components/DashboardNav';
import { Button } from '@/components/ui/Button';
import { useAuth } from '@/contexts/AuthContext';
import {
  activeGrants,
  buildPolicyPatch,
  LOCKED_MFA_ROLES,
  OPTIONAL_MFA_ROLES,
  validateGrant,
  type EnforcementMode,
  type MfaAuditEvent,
  type MfaPolicy,
  type PolicyForm,
} from '@/lib/mfaPolicy';
import { fetchMfaAuditEvents, fetchMfaPolicy, grantBreakGlass, MfaPolicyError, revokeBreakGlass, updateMfaPolicy } from '@/lib/mfaPolicyApi';

type Load = { status: 'loading' } | { status: 'forbidden' } | { status: 'error' } | { status: 'ready'; policy: MfaPolicy; events: MfaAuditEvent[] };
type Msg = { kind: 'ok' | 'err'; text: string } | null;

const field = 'focus-ring mt-1 w-full rounded-control border border-border bg-bg-primary px-3 py-2 text-sm text-text-primary';
const label = 'block text-xs font-medium text-text-secondary';
const card = 'rounded-2xl border border-border bg-bg-secondary p-6';

const toForm = (p: MfaPolicy): PolicyForm => ({
  mode: 'keep',
  scheduledAt: '',
  graceDays: String(p.graceDays),
  staffGraceDays: String(p.staffGraceDays),
  roles: p.requiredRoles,
  breakGlassMaxMinutes: String(p.breakGlassMaxMinutes),
});

function enforcementLabel(p: MfaPolicy, now: Date): string {
  if (!p.enforceFrom) return 'Off (dark launch). Nobody is blocked.';
  const t = new Date(p.enforceFrom);
  return t.getTime() <= now.getTime() ? `Active since ${t.toLocaleString()}` : `Scheduled for ${t.toLocaleString()}`;
}

export function StaffMfaPolicyPage() {
  const { user } = useAuth();
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [form, setForm] = useState<PolicyForm | null>(null);
  const [policyReason, setPolicyReason] = useState('');
  const [policyErrors, setPolicyErrors] = useState<Record<string, string>>({});
  const [policyMsg, setPolicyMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const [subject, setSubject] = useState('');
  const [minutes, setMinutes] = useState('60');
  const [grantReason, setGrantReason] = useState('');
  const [grantErrors, setGrantErrors] = useState<Record<string, string>>({});
  const [grantMsg, setGrantMsg] = useState<Msg>(null);
  const [revokeReasons, setRevokeReasons] = useState<Record<string, string>>({});

  const refresh = useCallback(async () => {
    try {
      const [policy, events] = await Promise.all([fetchMfaPolicy(), fetchMfaAuditEvents(100)]);
      setForm(toForm(policy));
      setLoad({ status: 'ready', policy, events });
    } catch (e) {
      setLoad({ status: (e as { code?: string } | null)?.code === '42501' ? 'forbidden' : 'error' });
    }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);

  const now = useMemo(() => new Date(), [load]); // eslint-disable-line react-hooks/exhaustive-deps
  const grants = useMemo(() => (load.status === 'ready' ? activeGrants(load.events, now) : []), [load, now]);

  const onSavePolicy = async () => {
    if (busy || load.status !== 'ready' || !form) return;
    setPolicyMsg(null);
    const res = buildPolicyPatch(form, load.policy, new Date());
    if (!res.ok) return setPolicyErrors(res.errors as Record<string, string>);
    setPolicyErrors({});
    if (Object.keys(res.patch).length === 0) return setPolicyMsg({ kind: 'err', text: 'Nothing changed.' });
    if (policyReason.trim().length < 15) return setPolicyErrors({ reason: 'Write a reason of at least 15 characters.' });
    setBusy('policy');
    try {
      await updateMfaPolicy(res.patch, policyReason);
      setPolicyReason('');
      setPolicyMsg({ kind: 'ok', text: 'Saved and audit-logged.' });
      await refresh();
    } catch (e) {
      setPolicyMsg({ kind: 'err', text: e instanceof MfaPolicyError ? e.message : 'Could not save. Try again.' });
    } finally {
      setBusy(null);
    }
  };

  const onGrant = async () => {
    if (busy || load.status !== 'ready') return;
    setGrantMsg(null);
    const errs = validateGrant({ subjectId: subject, actorId: user?.id ?? null, minutes, reason: grantReason, maxMinutes: load.policy.breakGlassMaxMinutes });
    setGrantErrors(errs);
    if (Object.keys(errs).length > 0) return;
    setBusy('grant');
    try {
      await grantBreakGlass(subject, grantReason, Number(minutes));
      setGrantReason('');
      setGrantMsg({ kind: 'ok', text: 'Emergency access granted. It expires automatically.' });
      await refresh();
    } catch (e) {
      setGrantMsg({ kind: 'err', text: e instanceof MfaPolicyError ? e.message : 'Could not grant. Try again.' });
    } finally {
      setBusy(null);
    }
  };

  const onRevoke = async (grantId: string) => {
    if (busy) return;
    const reason = revokeReasons[grantId] ?? '';
    if (reason.trim().length < 15) return setGrantMsg({ kind: 'err', text: 'Write a revoke reason of at least 15 characters.' });
    setBusy(grantId);
    try {
      await revokeBreakGlass(grantId, reason);
      setGrantMsg({ kind: 'ok', text: 'Emergency access revoked.' });
      await refresh();
    } catch (e) {
      setGrantMsg({ kind: 'err', text: e instanceof MfaPolicyError ? e.message : 'Could not revoke. Try again.' });
    } finally {
      setBusy(null);
    }
  };

  const setRole = (role: string, on: boolean) =>
    setForm((f) => (f ? { ...f, roles: on ? [...new Set([...f.roles, role])] : f.roles.filter((r) => r !== role) } : f));

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6">
        <header>
          <h1 className="text-xl font-semibold text-text-primary">MFA policy</h1>
          <p className="text-sm text-text-secondary">Who must use two-factor authentication, how long they have, and audited emergency access for staff. Every change needs a reason and is written to an append-only log. Saving and granting require you to be signed in with two-factor.</p>
        </header>

        {load.status === 'loading' && <div className="h-40 animate-pulse rounded-2xl bg-bg-tertiary" role="status" aria-label="Loading" />}
        {load.status === 'forbidden' && <p role="alert" className="rounded-2xl border border-border bg-bg-secondary p-6 text-sm text-text-secondary">Staff access is required.</p>}
        {load.status === 'error' && (
          <p role="alert" className="rounded-2xl border border-border bg-bg-secondary p-6 text-sm text-text-secondary">
            Could not load. <button type="button" onClick={() => void refresh()} className="focus-ring rounded font-medium text-accent hover:underline">Retry</button>
          </p>
        )}

        {load.status === 'ready' && form && (
          <>
            <section className={card} aria-labelledby="pol-h">
              <h2 id="pol-h" className="text-sm font-semibold text-text-primary">Enforcement</h2>
              <p className="mt-1 text-xs text-text-secondary">Current: {enforcementLabel(load.policy, now)}. Roles that are not listed stay opt-in. Owner, admin and staff can never be removed.</p>

              <fieldset className="mt-4">
                <legend className={label}>Roles that must use MFA</legend>
                <div className="mt-2 flex flex-wrap gap-4">
                  {[...LOCKED_MFA_ROLES, ...OPTIONAL_MFA_ROLES].map((r) => {
                    const locked = (LOCKED_MFA_ROLES as readonly string[]).includes(r);
                    return (
                      <label key={r} className="flex items-center gap-2 text-sm text-text-primary">
                        <input type="checkbox" checked={form.roles.includes(r)} disabled={locked} onChange={(e) => setRole(r, e.target.checked)} />
                        <span>{r}{locked ? ' (always)' : ''}</span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              <div className="mt-4 grid gap-3 sm:grid-cols-4">
                <div className="sm:col-span-2">
                  <label htmlFor="mfa-mode" className={label}>Enforcement</label>
                  <select id="mfa-mode" className={field} value={form.mode} onChange={(e) => setForm({ ...form, mode: e.target.value as EnforcementMode })}>
                    <option value="keep">Keep as is</option>
                    <option value="now">Enforce now</option>
                    <option value="scheduled">Schedule</option>
                    <option value="off">Turn off</option>
                  </select>
                </div>
                {form.mode === 'scheduled' && (
                  <div className="sm:col-span-2">
                    <label htmlFor="mfa-sched" className={label}>Start (your local time)</label>
                    <input id="mfa-sched" type="datetime-local" className={field} value={form.scheduledAt} onChange={(e) => setForm({ ...form, scheduledAt: e.target.value })} aria-invalid={Boolean(policyErrors.scheduledAt)} />
                    {policyErrors.scheduledAt && <p role="alert" className="mt-1 text-xs text-danger">{policyErrors.scheduledAt}</p>}
                  </div>
                )}
                <div>
                  <label htmlFor="mfa-grace" className={label}>Grace days (0–90)</label>
                  <input id="mfa-grace" inputMode="numeric" dir="ltr" className={field} value={form.graceDays} onChange={(e) => setForm({ ...form, graceDays: e.target.value })} aria-invalid={Boolean(policyErrors.graceDays)} />
                  {policyErrors.graceDays && <p role="alert" className="mt-1 text-xs text-danger">{policyErrors.graceDays}</p>}
                </div>
                <div>
                  <label htmlFor="mfa-sgrace" className={label}>Staff grace days (0–30)</label>
                  <input id="mfa-sgrace" inputMode="numeric" dir="ltr" className={field} value={form.staffGraceDays} onChange={(e) => setForm({ ...form, staffGraceDays: e.target.value })} aria-invalid={Boolean(policyErrors.staffGraceDays)} />
                  {policyErrors.staffGraceDays && <p role="alert" className="mt-1 text-xs text-danger">{policyErrors.staffGraceDays}</p>}
                </div>
                <div>
                  <label htmlFor="mfa-bgmax" className={label}>Max emergency minutes</label>
                  <input id="mfa-bgmax" inputMode="numeric" dir="ltr" className={field} value={form.breakGlassMaxMinutes} onChange={(e) => setForm({ ...form, breakGlassMaxMinutes: e.target.value })} aria-invalid={Boolean(policyErrors.breakGlassMaxMinutes)} />
                  {policyErrors.breakGlassMaxMinutes && <p role="alert" className="mt-1 text-xs text-danger">{policyErrors.breakGlassMaxMinutes}</p>}
                </div>
              </div>

              <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
                <div>
                  <label htmlFor="mfa-reason" className={label}>Reason (audit-logged)</label>
                  <input id="mfa-reason" maxLength={500} className={field} value={policyReason} onChange={(e) => setPolicyReason(e.target.value)} aria-invalid={Boolean(policyErrors.reason)} />
                  {policyErrors.reason && <p role="alert" className="mt-1 text-xs text-danger">{policyErrors.reason}</p>}
                </div>
                <Button onClick={() => void onSavePolicy()} loading={busy === 'policy'} loadingLabel="Saving…">Save policy</Button>
              </div>
              {policyMsg && <p role={policyMsg.kind === 'err' ? 'alert' : 'status'} className={`mt-3 text-sm ${policyMsg.kind === 'err' ? 'text-danger' : 'text-success'}`}>{policyMsg.text}</p>}
            </section>

            <section className={card} aria-labelledby="bg-h">
              <h2 id="bg-h" className="text-sm font-semibold text-text-primary">Emergency access (break-glass)</h2>
              <p className="mt-1 text-xs text-text-secondary">The only way a staff member can skip the two-factor enrolment block. Another staff member grants it, it expires on its own, and it never weakens the two-factor checks on sensitive actions.</p>

              <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_8rem]">
                <div>
                  <label htmlFor="bg-subject" className={label}>Staff member</label>
                  <select id="bg-subject" className={field} value={subject} onChange={(e) => setSubject(e.target.value)} aria-invalid={Boolean(grantErrors.subjectId)}>
                    <option value="">Choose…</option>
                    {load.policy.staff.filter((s) => s.id !== user?.id).map((s) => <option key={s.id} value={s.id}>{s.email}</option>)}
                  </select>
                  {grantErrors.subjectId && <p role="alert" className="mt-1 text-xs text-danger">{grantErrors.subjectId}</p>}
                </div>
                <div>
                  <label htmlFor="bg-min" className={label}>Minutes</label>
                  <input id="bg-min" inputMode="numeric" dir="ltr" className={field} value={minutes} onChange={(e) => setMinutes(e.target.value)} aria-invalid={Boolean(grantErrors.minutes)} />
                  {grantErrors.minutes && <p role="alert" className="mt-1 text-xs text-danger">{grantErrors.minutes}</p>}
                </div>
              </div>
              <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
                <div>
                  <label htmlFor="bg-reason" className={label}>Reason (audit-logged)</label>
                  <input id="bg-reason" maxLength={500} className={field} value={grantReason} onChange={(e) => setGrantReason(e.target.value)} aria-invalid={Boolean(grantErrors.reason)} />
                  {grantErrors.reason && <p role="alert" className="mt-1 text-xs text-danger">{grantErrors.reason}</p>}
                </div>
                <Button onClick={() => void onGrant()} loading={busy === 'grant'} loadingLabel="Granting…">Grant access</Button>
              </div>
              {grantMsg && <p role={grantMsg.kind === 'err' ? 'alert' : 'status'} className={`mt-3 text-sm ${grantMsg.kind === 'err' ? 'text-danger' : 'text-success'}`}>{grantMsg.text}</p>}

              <h3 className="mt-6 text-xs font-semibold text-text-secondary">Active grants</h3>
              {grants.length === 0 ? (
                <p className="mt-2 text-sm text-text-secondary">None.</p>
              ) : (
                <ul className="mt-2 space-y-3">
                  {grants.map((g) => (
                    <li key={g.id} className="rounded-control border border-border bg-bg-primary p-3">
                      <p className="text-sm text-text-primary">{g.subjectEmail ?? g.subjectUserId} <span className="text-text-secondary">until {new Date(g.expiresAt as string).toLocaleString()}</span></p>
                      <p className="mt-1 text-xs text-text-secondary">Granted by {g.actorEmail ?? 'operator'}: {g.reason}</p>
                      <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_auto] sm:items-end">
                        <div>
                          <label htmlFor={`rv-${g.id}`} className={label}>Revoke reason</label>
                          <input id={`rv-${g.id}`} maxLength={500} className={field} value={revokeReasons[g.id] ?? ''} onChange={(e) => setRevokeReasons((r) => ({ ...r, [g.id]: e.target.value }))} />
                        </div>
                        <Button variant="danger" size="sm" onClick={() => void onRevoke(g.id)} loading={busy === g.id} loadingLabel="Revoking…">Revoke</Button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="overflow-x-auto rounded-2xl border border-border bg-bg-secondary">
              <table className="w-full min-w-[720px] text-sm">
                <caption className="px-4 pt-4 text-start text-sm font-semibold text-text-primary">History (latest 100)</caption>
                <thead>
                  <tr className="border-b border-border text-xs text-text-secondary">
                    {['When', 'Event', 'By', 'About', 'Reason'].map((h) => <th key={h} scope="col" className="px-4 py-3 text-start font-medium">{h}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {load.events.map((e) => (
                    <tr key={e.id} className="border-b border-border last:border-0">
                      <td className="px-4 py-3 text-text-primary">{new Date(e.createdAt).toLocaleString()}</td>
                      <td className="px-4 py-3 text-text-primary">{e.event.replace(/_/g, ' ')}</td>
                      <td className="px-4 py-3 text-text-primary">{e.actorEmail ?? 'operator'}</td>
                      <td className="px-4 py-3 text-text-primary">{e.subjectEmail ?? '—'}</td>
                      <td className="px-4 py-3 text-text-secondary">{e.reason}</td>
                    </tr>
                  ))}
                  {load.events.length === 0 && <tr><td colSpan={5} className="px-4 py-6 text-center text-text-secondary">No events yet.</td></tr>}
                </tbody>
              </table>
            </section>
          </>
        )}
      </div>
    </DashboardLayout>
  );
}
