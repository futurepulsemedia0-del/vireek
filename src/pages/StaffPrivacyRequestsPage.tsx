/**
 * Staff — /staff/privacy-requests
 * One queue for data-subject (DSAR) and legal requests: verification, deadlines, SLA alerts, owner, notes, outcome,
 * and links to the erasure / export executions. Route is wrapped in <StaffRoute>; every RPC re-checks staff on the
 * server. English only (staff tool). Deadlines come from privacy_response_rules, never from constants in this file.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { DashboardLayout } from '@/components/DashboardNav';
import { Button } from '@/components/ui/Button';
import { fetchMfaPolicy } from '@/lib/mfaPolicyApi';
import {
  addNote, assignRequest, closeRequest, createLegalRequest, extendRequest, fetchEvents, fetchQueue, fetchRules,
  PrivacyApiError, saveRule, verifyRequest,
} from '@/lib/privacyRequestsApi';
import {
  DSAR_CLOSE_OPTIONS, LEGAL_CLOSE_OUTCOMES, LEGAL_TYPES, slaOf, sortByUrgency, summarizeSla, validateClose, validateLegalForm,
  type LegalForm, type PrivacyEvent, type PrivacyQueueRow, type ResponseRule, type SlaState,
} from '@/lib/privacyRequests';

type Load = { status: 'loading' } | { status: 'forbidden' } | { status: 'error' } | { status: 'ready'; rows: PrivacyQueueRow[]; rules: ResponseRule[]; staff: Array<{ id: string; email: string }> };
type Msg = { kind: 'ok' | 'err'; text: string } | null;

const field = 'focus-ring mt-1 w-full rounded-control border border-border bg-bg-primary px-3 py-2 text-sm text-text-primary';
const label = 'block text-xs font-medium text-text-secondary';
const card = 'rounded-2xl border border-border bg-bg-secondary p-6';
const SLA_TEXT: Record<SlaState, string> = { overdue: 'Overdue', due_soon: 'Due soon', on_track: 'On track', no_deadline: 'No deadline', closed: 'Closed' };
const SLA_TONE: Record<SlaState, string> = { overdue: 'text-danger', due_soon: 'text-warning', on_track: 'text-text-primary', no_deadline: 'text-text-secondary', closed: 'text-text-secondary' };
const EMPTY_LEGAL: LegalForm = { requestType: 'subpoena', country: '', region: '', authority: '', receivedOn: '', dueOn: '', scopeSummary: '', reference: '', nondisclosure: false };
const human = (s: string) => s.replace(/_/g, ' ');
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString() : '—');
const errText = (e: unknown) => (e instanceof PrivacyApiError ? e.message : 'Could not complete that. Try again.');

export function StaffPrivacyRequestsPage() {
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [includeClosed, setIncludeClosed] = useState(false);
  const [kindFilter, setKindFilter] = useState<'all' | 'dsar' | 'legal'>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [events, setEvents] = useState<PrivacyEvent[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<Msg>(null);

  const [note, setNote] = useState('');
  const [verifyMethod, setVerifyMethod] = useState('');
  const [extDays, setExtDays] = useState('');
  const [extReason, setExtReason] = useState('');
  const [closeStatus, setCloseStatus] = useState('completed');
  const [closeOutcome, setCloseOutcome] = useState('');
  const [closeNote, setCloseNote] = useState('');
  const [counselOn, setCounselOn] = useState('');
  const [closeErrors, setCloseErrors] = useState<Record<string, string>>({});
  const [showLegal, setShowLegal] = useState(false);
  const [legal, setLegal] = useState<LegalForm>(EMPTY_LEGAL);
  const [legalErrors, setLegalErrors] = useState<Record<string, string>>({});
  const [ruleEdit, setRuleEdit] = useState<{ rule: ResponseRule; days: string; ext: string; soon: string; reason: string } | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [rows, rules, policy] = await Promise.all([fetchQueue(includeClosed), fetchRules(), fetchMfaPolicy().catch(() => null)]);
      setLoad({ status: 'ready', rows, rules, staff: policy?.staff ?? [] }); // staff directory comes from mfa_policy_get (staff-only)
    } catch (e) {
      setLoad({ status: (e as { code?: string } | null)?.code === '42501' ? 'forbidden' : 'error' });
    }
  }, [includeClosed]);
  useEffect(() => { void refresh(); }, [refresh]);

  const now = useMemo(() => new Date(), [load]); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = useMemo(() => (load.status === 'ready' ? sortByUrgency(load.rows.filter((r) => kindFilter === 'all' || r.kind === kindFilter), now) : []), [load, kindFilter, now]);
  const summary = useMemo(() => (load.status === 'ready' ? summarizeSla(load.rows, now) : null), [load, now]);
  const selected = load.status === 'ready' ? load.rows.find((r) => r.id === selectedId) ?? null : null;
  const isOpen = selected ? ['pending_verification', 'in_progress', 'open'].includes(selected.status) : false;

  useEffect(() => {
    if (!selected) return setEvents([]);
    let cancelled = false;
    fetchEvents(selected.kind, selected.id).then((e) => { if (!cancelled) setEvents(e); }).catch(() => { if (!cancelled) setEvents([]); });
    return () => { cancelled = true; };
  }, [selected?.id, selected?.kind, load]); // eslint-disable-line react-hooks/exhaustive-deps

  const act = async (key: string, fn: () => Promise<void>, okText: string, after?: () => void) => {
    if (busy) return;
    setBusy(key);
    setMsg(null);
    try {
      await fn();
      setMsg({ kind: 'ok', text: okText });
      after?.();
      await refresh();
    } catch (e) {
      setMsg({ kind: 'err', text: errText(e) });
    } finally {
      setBusy(null);
    }
  };

  const select = (id: string) => {
    setSelectedId(id); setMsg(null); setNote(''); setVerifyMethod(''); setExtDays(''); setExtReason('');
    setCloseStatus('completed'); setCloseOutcome(''); setCloseNote(''); setCounselOn(''); setCloseErrors({});
  };

  const onClose = () => {
    if (!selected) return;
    const input = { kind: selected.kind, status: selected.kind === 'legal' ? 'closed' : closeStatus, outcome: closeOutcome, note: closeNote, counselReviewedOn: counselOn, requestType: selected.requestType };
    const errs = validateClose(input);
    setCloseErrors(errs);
    if (Object.keys(errs).length > 0) return;
    void act('close', () => closeRequest(selected.kind, selected.id, input.status, closeOutcome, closeNote, counselOn), 'Closed.', () => setSelectedId(null));
  };

  const onCreateLegal = () => {
    const errs = validateLegalForm(legal, new Date());
    setLegalErrors(errs);
    if (Object.keys(errs).length > 0) return;
    void act('legal', () => createLegalRequest(legal), 'Legal request added.', () => { setLegal(EMPTY_LEGAL); setShowLegal(false); });
  };

  const onSaveRule = () => {
    if (!ruleEdit) return;
    const days = ruleEdit.days.trim() === '' ? null : Number(ruleEdit.days);
    const ext = Number(ruleEdit.ext);
    const soon = Number(ruleEdit.soon);
    const bad = (days !== null && (!Number.isInteger(days) || days < 1 || days > 365)) || !Number.isInteger(ext) || ext < 0 || ext > 365 || !Number.isInteger(soon) || soon < 1 || soon > 60;
    if (bad) return setMsg({ kind: 'err', text: 'Days 1–365 (or empty), extension 0–365, alert threshold 1–60.' });
    if (ruleEdit.reason.trim().length < 15) return setMsg({ kind: 'err', text: 'Write a reason of at least 15 characters.' });
    void act('rule', () => saveRule({ ...ruleEdit.rule, responseDays: days, maxExtensionDays: ext, dueSoonDays: soon, confirmed: true }, ruleEdit.reason),
      'Rule saved and marked confirmed.', () => setRuleEdit(null));
  };

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold text-text-primary">Privacy &amp; legal requests</h1>
            <p className="text-sm text-text-secondary">Data-subject and legal requests in one queue. Deadlines come from the jurisdiction rules below; rules not yet confirmed by counsel are flagged.</p>
          </div>
          <Button variant="secondary" size="sm" onClick={() => setShowLegal((v) => !v)}>{showLegal ? 'Cancel' : 'Add legal request'}</Button>
        </header>

        {load.status === 'loading' && <div className="h-40 animate-pulse rounded-2xl bg-bg-tertiary" role="status" aria-label="Loading" />}
        {load.status === 'forbidden' && <p role="alert" className="rounded-2xl border border-border bg-bg-secondary p-6 text-sm text-text-secondary">Staff access is required.</p>}
        {load.status === 'error' && (
          <p role="alert" className="rounded-2xl border border-border bg-bg-secondary p-6 text-sm text-text-secondary">
            Could not load. <button type="button" onClick={() => void refresh()} className="focus-ring rounded font-medium text-accent hover:underline">Retry</button>
          </p>
        )}
        {msg && <p role={msg.kind === 'err' ? 'alert' : 'status'} className={`text-sm ${msg.kind === 'err' ? 'text-danger' : 'text-success'}`}>{msg.text}</p>}

        {load.status === 'ready' && summary && (
          <>
            <section aria-label="SLA alerts" className={`${card} grid gap-3 sm:grid-cols-4`}>
              <div role={summary.overdue > 0 ? 'alert' : undefined}><p className="text-xs text-text-secondary">Overdue</p><p className={`text-2xl font-semibold ${summary.overdue > 0 ? 'text-danger' : 'text-text-primary'}`}>{summary.overdue}</p></div>
              <div><p className="text-xs text-text-secondary">Due soon</p><p className={`text-2xl font-semibold ${summary.dueSoon > 0 ? 'text-warning' : 'text-text-primary'}`}>{summary.dueSoon}</p></div>
              <div><p className="text-xs text-text-secondary">On track</p><p className="text-2xl font-semibold text-text-primary">{summary.onTrack}</p></div>
              <div><p className="text-xs text-text-secondary">No deadline yet</p><p className="text-2xl font-semibold text-text-primary">{summary.noDeadline}</p></div>
              {summary.unconfirmedRules > 0 && <p className="text-xs text-warning sm:col-span-4">{summary.unconfirmedRules} open request(s) use a deadline rule that counsel has not confirmed. See “Jurisdiction rules”.</p>}
            </section>

            {showLegal && (
              <section className={card} aria-labelledby="lg-h">
                <h2 id="lg-h" className="text-sm font-semibold text-text-primary">New legal request</h2>
                <p className="mt-1 text-xs text-text-secondary">Describe the kind of data requested, never the data. Keep the documents in the counsel-controlled repository.</p>
                <div className="mt-4 grid gap-3 sm:grid-cols-4">
                  <div><label htmlFor="lg-type" className={label}>Type</label>
                    <select id="lg-type" className={field} value={legal.requestType} onChange={(e) => setLegal({ ...legal, requestType: e.target.value })}>{LEGAL_TYPES.map((t) => <option key={t} value={t}>{human(t)}</option>)}</select></div>
                  <div><label htmlFor="lg-cc" className={label}>Country (2 letters)</label>
                    <input id="lg-cc" maxLength={2} className={field} value={legal.country} onChange={(e) => setLegal({ ...legal, country: e.target.value })} aria-invalid={Boolean(legalErrors.country)} />
                    {legalErrors.country && <p role="alert" className="mt-1 text-xs text-danger">{legalErrors.country}</p>}</div>
                  <div><label htmlFor="lg-rg" className={label}>Region (optional)</label>
                    <input id="lg-rg" maxLength={80} className={field} value={legal.region} onChange={(e) => setLegal({ ...legal, region: e.target.value })} /></div>
                  <div><label htmlFor="lg-ref" className={label}>Reference (optional)</label>
                    <input id="lg-ref" maxLength={80} className={field} value={legal.reference} onChange={(e) => setLegal({ ...legal, reference: e.target.value })} aria-invalid={Boolean(legalErrors.reference)} /></div>
                  <div className="sm:col-span-2"><label htmlFor="lg-auth" className={label}>Court or agency</label>
                    <input id="lg-auth" maxLength={200} className={field} value={legal.authority} onChange={(e) => setLegal({ ...legal, authority: e.target.value })} aria-invalid={Boolean(legalErrors.authority)} />
                    {legalErrors.authority && <p role="alert" className="mt-1 text-xs text-danger">{legalErrors.authority}</p>}</div>
                  <div><label htmlFor="lg-rec" className={label}>Received on</label>
                    <input id="lg-rec" type="date" className={field} value={legal.receivedOn} onChange={(e) => setLegal({ ...legal, receivedOn: e.target.value })} aria-invalid={Boolean(legalErrors.receivedOn)} />
                    {legalErrors.receivedOn && <p role="alert" className="mt-1 text-xs text-danger">{legalErrors.receivedOn}</p>}</div>
                  <div><label htmlFor="lg-due" className={label}>Due on (from the document)</label>
                    <input id="lg-due" type="date" className={field} value={legal.dueOn} onChange={(e) => setLegal({ ...legal, dueOn: e.target.value })} aria-invalid={Boolean(legalErrors.dueOn)} />
                    {legalErrors.dueOn && <p role="alert" className="mt-1 text-xs text-danger">{legalErrors.dueOn}</p>}</div>
                  <div className="sm:col-span-4"><label htmlFor="lg-scope" className={label}>Scope (kind of data requested)</label>
                    <textarea id="lg-scope" rows={3} maxLength={2000} className={field} value={legal.scopeSummary} onChange={(e) => setLegal({ ...legal, scopeSummary: e.target.value })} aria-invalid={Boolean(legalErrors.scopeSummary)} />
                    {legalErrors.scopeSummary && <p role="alert" className="mt-1 text-xs text-danger">{legalErrors.scopeSummary}</p>}</div>
                  <label className="flex items-center gap-2 text-sm text-text-primary sm:col-span-3"><input type="checkbox" checked={legal.nondisclosure} onChange={(e) => setLegal({ ...legal, nondisclosure: e.target.checked })} />Comes with a non-disclosure order</label>
                  <Button onClick={onCreateLegal} loading={busy === 'legal'} loadingLabel="Saving…">Add request</Button>
                </div>
              </section>
            )}

            <section className="rounded-2xl border border-border bg-bg-secondary">
              <div className="flex flex-wrap items-center gap-4 border-b border-border px-4 py-3">
                <label className="text-xs text-text-secondary" htmlFor="pq-kind">Show</label>
                <select id="pq-kind" className="focus-ring rounded-control border border-border bg-bg-primary px-2 py-1 text-sm text-text-primary" value={kindFilter} onChange={(e) => setKindFilter(e.target.value as 'all' | 'dsar' | 'legal')}>
                  <option value="all">All</option><option value="dsar">Data-subject</option><option value="legal">Legal</option>
                </select>
                <label className="flex items-center gap-2 text-sm text-text-primary"><input type="checkbox" checked={includeClosed} onChange={(e) => setIncludeClosed(e.target.checked)} />Include closed</label>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[900px] text-sm">
                  <caption className="sr-only">Privacy and legal requests</caption>
                  <thead><tr className="border-b border-border text-xs text-text-secondary">
                    {['Reference', 'Type', 'Requester', 'Verification', 'Received', 'Due', 'SLA', 'Status', 'Owner'].map((h) => <th key={h} scope="col" className="px-4 py-3 text-start font-medium">{h}</th>)}
                  </tr></thead>
                  <tbody>
                    {rows.map((r) => {
                      const sla = slaOf(r, now);
                      return (
                        <tr key={r.id} className={`border-b border-border last:border-0 ${r.id === selectedId ? 'bg-bg-tertiary' : ''}`}>
                          <td className="px-4 py-3"><button type="button" onClick={() => select(r.id)} className="focus-ring rounded font-medium text-accent hover:underline" dir="ltr">{r.reference}</button></td>
                          <td className="px-4 py-3 text-text-primary">{r.kind === 'dsar' ? 'Data-subject' : 'Legal'}<span className="block text-[11px] text-text-secondary">{human(r.requestType)}</span></td>
                          <td className="px-4 py-3 text-text-primary" dir="ltr">{r.requester}<span className="block text-[11px] text-text-secondary">{r.requesterDetail}</span></td>
                          <td className="px-4 py-3 text-text-primary">{human(r.verification)}</td>
                          <td className="px-4 py-3 text-text-primary">{when(r.receivedAt)}</td>
                          <td className="px-4 py-3 text-text-primary">{when(r.dueAt)}{!r.ruleConfirmed && r.kind === 'dsar' && <span className="block text-[11px] text-warning">rule unconfirmed</span>}</td>
                          <td className={`px-4 py-3 ${SLA_TONE[sla.state]}`}>{SLA_TEXT[sla.state]}{sla.days !== null && sla.state !== 'closed' ? ` · ${sla.days}d` : ''}</td>
                          <td className="px-4 py-3 text-text-primary">{human(r.status)}{r.outcome ? <span className="block text-[11px] text-text-secondary">{human(r.outcome)}</span> : null}</td>
                          <td className="px-4 py-3 text-text-primary" dir="ltr">{r.assigneeEmail ?? '—'}</td>
                        </tr>
                      );
                    })}
                    {rows.length === 0 && <tr><td colSpan={9} className="px-4 py-8 text-center text-text-secondary">Nothing in the queue.</td></tr>}
                  </tbody>
                </table>
              </div>
            </section>

            {selected && (
              <section className={card} aria-labelledby="dt-h">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <h2 id="dt-h" className="text-sm font-semibold text-text-primary" dir="ltr">{selected.reference}</h2>
                  <button type="button" className="focus-ring rounded text-sm text-accent hover:underline" onClick={() => setSelectedId(null)}>Close panel</button>
                </div>

                <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-3">
                  <div><dt className="text-xs text-text-secondary">Jurisdiction</dt><dd className="text-text-primary">{selected.jurisdiction}</dd></div>
                  <div><dt className="text-xs text-text-secondary">Extension used</dt><dd className="text-text-primary">{selected.extensionDays} day(s)</dd></div>
                  <div><dt className="text-xs text-text-secondary">Execution</dt>
                    <dd className="text-text-primary">
                      {selected.erasure ? <span className="block">Erasure: {human(selected.erasure.status)}{selected.erasure.at ? ` (${when(selected.erasure.at)})` : ''}</span> : null}
                      {selected.exportJob ? <span className="block">Export: {human(selected.exportJob.status)}{selected.exportJob.at ? ` (${when(selected.exportJob.at)})` : ''}</span> : null}
                      {!selected.erasure && !selected.exportJob ? '—' : null}
                    </dd></div>
                </dl>

                {isOpen && (
                  <div className="mt-4 grid gap-4 lg:grid-cols-2">
                    <div>
                      <label htmlFor="ow" className={label}>Owner</label>
                      <select id="ow" className={field} value={selected.assigneeId ?? ''} disabled={busy !== null}
                        onChange={(e) => void act('assign', () => assignRequest(selected.kind, selected.id, e.target.value || null), 'Owner updated.')}>
                        <option value="">Unassigned</option>
                        {load.staff.map((s) => <option key={s.id} value={s.id}>{s.email}</option>)}
                      </select>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-[1fr_auto] sm:items-end">
                      <div><label htmlFor="vm" className={label}>Identity check: how was it done?</label>
                        <input id="vm" maxLength={200} className={field} value={verifyMethod} onChange={(e) => setVerifyMethod(e.target.value)} /></div>
                      <div className="flex gap-2">
                        <Button size="sm" variant="secondary" loading={busy === 'vc'} loadingLabel="…" onClick={() => void act('vc', () => verifyRequest(selected.kind, selected.id, 'confirmed', verifyMethod), 'Marked confirmed.', () => setVerifyMethod(''))}>Confirm</Button>
                        <Button size="sm" variant="danger" loading={busy === 'vf'} loadingLabel="…" onClick={() => void act('vf', () => verifyRequest(selected.kind, selected.id, 'failed', verifyMethod), 'Marked failed.', () => setVerifyMethod(''))}>Failed</Button>
                      </div>
                    </div>
                  </div>
                )}

                {selected.kind === 'dsar' && selected.status === 'in_progress' && (
                  <div className="mt-4 grid gap-2 sm:grid-cols-[8rem_1fr_auto] sm:items-end">
                    <div><label htmlFor="xd" className={label}>Extend by (days)</label><input id="xd" inputMode="numeric" dir="ltr" className={field} value={extDays} onChange={(e) => setExtDays(e.target.value)} /></div>
                    <div><label htmlFor="xr" className={label}>Reason (shown in the log)</label><input id="xr" maxLength={500} className={field} value={extReason} onChange={(e) => setExtReason(e.target.value)} /></div>
                    <Button size="sm" variant="secondary" loading={busy === 'ext'} loadingLabel="Saving…" onClick={() => void act('ext', () => extendRequest(selected.id, Number(extDays), extReason), 'Deadline extended.', () => { setExtDays(''); setExtReason(''); })}>Extend</Button>
                  </div>
                )}

                <div className="mt-4 grid gap-2 sm:grid-cols-[1fr_auto] sm:items-end">
                  <div><label htmlFor="nt" className={label}>Add a note (facts only, no more personal data than needed)</label>
                    <textarea id="nt" rows={2} maxLength={2000} className={field} value={note} onChange={(e) => setNote(e.target.value)} /></div>
                  <Button size="sm" variant="secondary" loading={busy === 'note'} loadingLabel="Saving…" onClick={() => void act('note', () => addNote(selected.kind, selected.id, note), 'Note added.', () => setNote(''))}>Add note</Button>
                </div>

                {isOpen && (
                  <fieldset className="mt-6 rounded-control border border-border p-4">
                    <legend className="px-1 text-xs font-semibold text-text-secondary">Close this request</legend>
                    <div className="grid gap-3 sm:grid-cols-3">
                      {selected.kind === 'dsar' && (
                        <div><label htmlFor="cs" className={label}>Ends as</label>
                          <select id="cs" className={field} value={closeStatus} onChange={(e) => { setCloseStatus(e.target.value); setCloseOutcome(''); }}>
                            {Object.keys(DSAR_CLOSE_OPTIONS).map((s) => <option key={s} value={s}>{s}</option>)}
                          </select>
                          {closeErrors.status && <p role="alert" className="mt-1 text-xs text-danger">{closeErrors.status}</p>}</div>
                      )}
                      <div><label htmlFor="co" className={label}>Outcome</label>
                        <select id="co" className={field} value={closeOutcome} onChange={(e) => setCloseOutcome(e.target.value)} aria-invalid={Boolean(closeErrors.outcome)}>
                          <option value="">Choose…</option>
                          {(selected.kind === 'dsar' ? DSAR_CLOSE_OPTIONS[closeStatus as keyof typeof DSAR_CLOSE_OPTIONS] : LEGAL_CLOSE_OUTCOMES).map((o) => <option key={o} value={o}>{human(o)}</option>)}
                        </select>
                        {closeErrors.outcome && <p role="alert" className="mt-1 text-xs text-danger">{closeErrors.outcome}</p>}</div>
                      {selected.kind === 'legal' && (
                        <div><label htmlFor="cr" className={label}>Counsel reviewed on</label>
                          <input id="cr" type="date" className={field} value={counselOn} onChange={(e) => setCounselOn(e.target.value)} aria-invalid={Boolean(closeErrors.counselReviewedOn)} />
                          {closeErrors.counselReviewedOn && <p role="alert" className="mt-1 text-xs text-danger">{closeErrors.counselReviewedOn}</p>}</div>
                      )}
                      <div className="sm:col-span-3"><label htmlFor="cn" className={label}>Closing note</label>
                        <textarea id="cn" rows={2} maxLength={1000} className={field} value={closeNote} onChange={(e) => setCloseNote(e.target.value)} aria-invalid={Boolean(closeErrors.note)} />
                        {closeErrors.note && <p role="alert" className="mt-1 text-xs text-danger">{closeErrors.note}</p>}</div>
                    </div>
                    <div className="mt-3"><Button onClick={onClose} loading={busy === 'close'} loadingLabel="Closing…">Close request</Button></div>
                  </fieldset>
                )}

                <h3 className="mt-6 text-xs font-semibold text-text-secondary">Timeline</h3>
                {events.length === 0 ? <p className="mt-2 text-sm text-text-secondary">No events yet.</p> : (
                  <ul className="mt-2 space-y-2">
                    {events.map((ev) => (
                      <li key={ev.id} className="rounded-control border border-border bg-bg-primary p-3 text-sm">
                        <p className="text-text-primary">{human(ev.eventType)} <span className="text-text-secondary">· {ev.actorEmail ?? 'system'} · {new Date(ev.createdAt).toLocaleString()}</span></p>
                        {ev.body && <p className="mt-1 whitespace-pre-wrap text-text-secondary">{ev.body}</p>}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}

            <section className={card} aria-labelledby="rl-h">
              <h2 id="rl-h" className="text-sm font-semibold text-text-primary">Jurisdiction rules</h2>
              <p className="mt-1 text-xs text-text-secondary">Parameters that drive every deadline above. They are not legal advice. Saving a rule marks it as confirmed, so only do that after counsel has signed off. Saving requires two-factor sign-in.</p>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[700px] text-sm">
                  <caption className="sr-only">Jurisdiction rules</caption>
                  <thead><tr className="border-b border-border text-xs text-text-secondary">
                    {['Scope', 'Jurisdiction', 'Days', 'Max extension', 'Clock starts', 'Alert (days)', 'Confirmed', ''].map((h) => <th key={h} scope="col" className="px-3 py-2 text-start font-medium">{h}</th>)}
                  </tr></thead>
                  <tbody>
                    {load.rules.map((r) => (
                      <tr key={`${r.scope}-${r.jurisdiction}`} className="border-b border-border last:border-0">
                        <td className="px-3 py-2 text-text-primary">{r.scope}</td>
                        <td className="px-3 py-2 text-text-primary" dir="ltr">{r.jurisdiction}</td>
                        <td className="px-3 py-2 text-text-primary" dir="ltr">{r.responseDays ?? 'none'}</td>
                        <td className="px-3 py-2 text-text-primary" dir="ltr">{r.maxExtensionDays}</td>
                        <td className="px-3 py-2 text-text-primary">{r.clockStartsOn}</td>
                        <td className="px-3 py-2 text-text-primary" dir="ltr">{r.dueSoonDays}</td>
                        <td className={`px-3 py-2 ${r.confirmed ? 'text-success' : 'text-warning'}`}>{r.confirmed ? 'Yes' : 'No'}</td>
                        <td className="px-3 py-2"><button type="button" className="focus-ring rounded text-accent hover:underline" onClick={() => setRuleEdit({ rule: r, days: r.responseDays === null ? '' : String(r.responseDays), ext: String(r.maxExtensionDays), soon: String(r.dueSoonDays), reason: '' })}>Edit</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {ruleEdit && (
                <div className="mt-4 grid gap-3 rounded-control border border-border p-4 sm:grid-cols-5 sm:items-end">
                  <p className="text-sm font-medium text-text-primary sm:col-span-5" dir="ltr">{ruleEdit.rule.scope} / {ruleEdit.rule.jurisdiction}</p>
                  <div><label htmlFor="re-d" className={label}>Days (empty = none)</label><input id="re-d" inputMode="numeric" dir="ltr" className={field} value={ruleEdit.days} onChange={(e) => setRuleEdit({ ...ruleEdit, days: e.target.value })} /></div>
                  <div><label htmlFor="re-e" className={label}>Max extension</label><input id="re-e" inputMode="numeric" dir="ltr" className={field} value={ruleEdit.ext} onChange={(e) => setRuleEdit({ ...ruleEdit, ext: e.target.value })} /></div>
                  <div><label htmlFor="re-s" className={label}>Alert (days)</label><input id="re-s" inputMode="numeric" dir="ltr" className={field} value={ruleEdit.soon} onChange={(e) => setRuleEdit({ ...ruleEdit, soon: e.target.value })} /></div>
                  <div className="sm:col-span-2"><label htmlFor="re-r" className={label}>Reason (audit-logged)</label><input id="re-r" maxLength={500} className={field} value={ruleEdit.reason} onChange={(e) => setRuleEdit({ ...ruleEdit, reason: e.target.value })} /></div>
                  <div className="flex gap-2 sm:col-span-5"><Button size="sm" onClick={onSaveRule} loading={busy === 'rule'} loadingLabel="Saving…">Save &amp; confirm</Button><Button size="sm" variant="ghost" onClick={() => setRuleEdit(null)}>Cancel</Button></div>
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </DashboardLayout>
  );
}
