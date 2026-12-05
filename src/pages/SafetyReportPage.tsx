import { useCallback, useMemo, useState } from 'react';
import { DashboardLayout } from '@/components/DashboardNav';
import { useToast } from '@/contexts/ToastContext';
import { listIncidents, type IncidentRow } from '@/lib/siteSafety';
import {
  closeMeeting, createMeeting, downloadCsv, fetchOsha300, fetchStaffReport, listAttendance, listJhas, listMeetings, listOshaRecords, reviewJha, setOshaRecord,
  type JhaRow, type MeetingAttendee, type MeetingType, type OshaRecordRow, type SafetyMeeting,
} from '@/lib/safetyManagement/api';
import {
  OSHA_INJURY_TYPES, OSHA_OUTCOMES, buildOsha300Csv, downloadName, incidentRate, jhaCoverage, meetingAttendance, osha300Totals, validateOshaRecord,
  type OshaInjuryType, type OshaOutcome, type StaffReport,
} from '@/lib/safetyManagement/core';
import { ErrorLine, card, field, fmtDate, ghost, lab, primary, useAct, useLoad } from '@/components/safety/mgmt/ui';

type TabId = 'overview' | 'meetings' | 'jha' | 'osha';
const TABS: { id: TabId; label: string }[] = [
  { id: 'overview', label: 'Overview' }, { id: 'meetings', label: 'Meetings' }, { id: 'jha', label: 'Hazard analyses' }, { id: 'osha', label: 'OSHA 300' },
];
const OUTCOME_LABEL: Record<OshaOutcome, string> = { death: 'Death', days_away: 'Days away from work', job_transfer_restriction: 'Job transfer or restriction', other_recordable: 'Other recordable' };
const TYPE_LABEL: Record<OshaInjuryType, string> = { injury: 'Injury', skin_disorder: 'Skin disorder', respiratory: 'Respiratory condition', poisoning: 'Poisoning', hearing_loss: 'Hearing loss', other_illness: 'All other illnesses' };
const MEETING_LABEL: Record<MeetingType, string> = { toolbox_talk: 'Toolbox talk', safety_meeting: 'Safety meeting', training: 'Training', stand_down: 'Safety stand-down' };

const iso = (d: Date) => d.toISOString().slice(0, 10);
const today = () => new Date();

/** Staff page: safety report, meetings, hazard-analysis review queue and OSHA 300 export. Route: /dashboard/safety-report */
export function SafetyReportPage() {
  const [tab, setTab] = useState<TabId>('overview');
  return (
    <DashboardLayout activeLabel="Safety Report">
      <div className="mb-4">
        <h1 className="text-2xl font-bold text-text-primary">Safety report</h1>
        <p className="mt-1 text-sm text-text-secondary">Meetings, job hazard analyses and incident recordkeeping. This is a record-keeping aid, not legal advice. Check with your advisor which rules apply to your business.</p>
      </div>
      <div role="tablist" aria-label="Safety report sections" className="mb-4 flex flex-wrap gap-1 border-b border-border">
        {TABS.map((t) => (
          <button key={t.id} id={`sr-tab-${t.id}`} role="tab" type="button" aria-selected={tab === t.id} aria-controls={`sr-panel-${t.id}`} onClick={() => setTab(t.id)}
            className={`focus-ring min-h-[44px] rounded-t-lg px-4 text-sm font-semibold ${tab === t.id ? 'border-b-2 border-accent text-accent' : 'text-text-secondary hover:text-text-primary'}`}>{t.label}</button>
        ))}
      </div>
      <div role="tabpanel" id={`sr-panel-${tab}`} aria-labelledby={`sr-tab-${tab}`}>
        {tab === 'overview' && <OverviewTab />}
        {tab === 'meetings' && <MeetingsTab />}
        {tab === 'jha' && <JhaTab />}
        {tab === 'osha' && <OshaTab />}
      </div>
    </DashboardLayout>
  );
}

/* ------------------------------- overview ------------------------------- */

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-xl border border-border bg-bg-primary p-3">
      <p className="text-xs font-semibold text-text-secondary">{label}</p>
      <p className="mt-1 text-2xl font-bold text-text-primary">{value}</p>
      {note && <p className="mt-1 text-xs text-text-secondary">{note}</p>}
    </div>
  );
}

function OverviewTab() {
  const [from, setFrom] = useState(() => iso(new Date(today().getFullYear(), 0, 1)));
  const [to, setTo] = useState(() => iso(today()));
  const [hours, setHours] = useState('');
  const { data, error, reload } = useLoad<StaffReport>(() => fetchStaffReport(from, to), [from, to]);
  const hoursNum = hours.trim() === '' ? null : Number(hours);
  const rate = data ? incidentRate(data.osha.recordable, hoursNum) : null;
  const fmtPct = (v: number | null) => (v === null ? 'No data' : `${v}%`);
  return (
    <div className={`${card} space-y-4`}>
      <div className="grid gap-3 sm:grid-cols-3">
        <div><label className={lab} htmlFor="sr-from">From</label><input id="sr-from" type="date" className={field} value={from} max={to} onChange={(e) => e.target.value && setFrom(e.target.value)} /></div>
        <div><label className={lab} htmlFor="sr-to">To</label><input id="sr-to" type="date" className={field} value={to} min={from} onChange={(e) => e.target.value && setTo(e.target.value)} /></div>
        <div><label className={lab} htmlFor="sr-hours">Total hours worked (optional)</label><input id="sr-hours" inputMode="numeric" className={field} value={hours} onChange={(e) => setHours(e.target.value.replace(/[^0-9.]/g, ''))} /></div>
      </div>
      <ErrorLine message={error} onRetry={() => void reload()} />
      {!data && !error && <p role="status" className="text-sm text-text-secondary">Loading…</p>}
      {data && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Incidents reported" value={String(data.incidents.total)} note={`${data.incidents.open} still open`} />
            <Stat label="Recordable cases" value={String(data.osha.recordable)} note={data.injury_incidents_without_osha_decision ? `${data.injury_incidents_without_osha_decision} injury report(s) without a decision` : undefined} />
            <Stat label="Hazard analysis coverage" value={fmtPct(jhaCoverage(data))} note={`${data.jobs.completed_with_signed_jha} of ${data.jobs.completed} completed jobs`} />
            <Stat label="Meeting attendance" value={fmtPct(meetingAttendance(data))} note={`${data.meetings.total} meetings, ${data.meetings.closed} closed`} />
            <Stat label="Analyses awaiting review" value={String(data.jha.needs_review)} />
            <Stat label="Days away (recordable)" value={String(data.osha.days_away)} />
            <Stat label="Days restricted (recordable)" value={String(data.osha.days_restricted)} />
            <Stat label="Recordable rate per 200,000 hours" value={rate === null ? 'Enter hours' : String(rate)} note="Calculated only from the hours you enter." />
          </div>
          <p className="text-xs text-text-secondary">Attendance counts people on a meeting roster or who signed in. Coverage counts completed jobs in the period that have at least one signed hazard analysis.</p>
        </>
      )}
    </div>
  );
}

/* ------------------------------- meetings ------------------------------- */

function MeetingsTab() {
  const load = useCallback(async () => {
    const meetings = await listMeetings({ limit: 50 });
    return { meetings, rows: await listAttendance(meetings.map((m) => m.id)) };
  }, []);
  const { data, error, reload } = useLoad<{ meetings: SafetyMeeting[]; rows: MeetingAttendee[] }>(load);
  const { busy, act } = useAct(reload);
  const [title, setTitle] = useState('');
  const [type, setType] = useState<MeetingType>('toolbox_talk');
  const [notes, setNotes] = useState('');
  const create = () => act('create', async () => { await createMeeting({ title: title.trim(), meetingType: type, notes: notes.trim() || undefined }); setTitle(''); setNotes(''); }, 'Meeting created. Technicians can sign in from their phones.');
  return (
    <div className="space-y-4">
      <div className={`${card} space-y-3`}>
        <h2 className="text-base font-semibold text-text-primary">New meeting</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label className={lab} htmlFor="mt-title">Title</label><input id="mt-title" className={field} maxLength={140} value={title} onChange={(e) => setTitle(e.target.value)} /></div>
          <div><label className={lab} htmlFor="mt-type">Type</label>
            <select id="mt-type" className={field} value={type} onChange={(e) => setType(e.target.value as MeetingType)}>{(Object.keys(MEETING_LABEL) as MeetingType[]).map((k) => <option key={k} value={k}>{MEETING_LABEL[k]}</option>)}</select></div>
        </div>
        <div><label className={lab} htmlFor="mt-notes">Topics covered (optional)</label><textarea id="mt-notes" className={`${field} min-h-[80px] py-2`} maxLength={4000} value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
        <button type="button" className={primary} disabled={busy !== null || title.trim().length < 3} onClick={() => void create()}>Create meeting</button>
      </div>
      <ErrorLine message={error} onRetry={() => void reload()} />
      {!data && !error && <p role="status" className="text-sm text-text-secondary">Loading…</p>}
      {data && data.meetings.length === 0 && <p className="rounded-xl border border-dashed border-border p-4 text-center text-sm text-text-secondary">No meetings yet.</p>}
      {data?.meetings.map((m) => {
        const rows = data.rows.filter((r) => r.meeting_id === m.id);
        const signed = rows.filter((r) => r.signed_at);
        return (
          <section key={m.id} className={card} aria-labelledby={`sm-${m.id}`}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="text-xs text-text-secondary">{MEETING_LABEL[m.meeting_type]} · {fmtDate(m.held_at)}{m.led_by_name ? ` · ${m.led_by_name}` : ''}</p>
                <h3 id={`sm-${m.id}`} className="text-base font-semibold text-text-primary">{m.title}</h3>
              </div>
              <span className="text-xs font-semibold text-text-secondary">{m.status === 'open' ? 'Open' : `Closed ${fmtDate(m.closed_at)}`}</span>
            </div>
            <p className="mt-2 text-sm text-text-primary">{signed.length} signed in{rows.length > signed.length ? `, ${rows.length - signed.length} on the roster not yet signed` : ''}.</p>
            {signed.length > 0 && <p className="mt-1 text-xs text-text-secondary">{signed.map((r) => r.member_name).join(', ')}</p>}
            {m.status === 'open' && <button type="button" className={`${ghost} mt-3`} disabled={busy !== null} onClick={() => void act(m.id, () => closeMeeting(m.id), 'Meeting closed. The attendance list is now final.')}>Close the meeting</button>}
          </section>
        );
      })}
    </div>
  );
}

/* --------------------------- hazard analyses --------------------------- */

function JhaTab() {
  const { data, error, reload } = useLoad<JhaRow[]>(() => listJhas({ limit: 100 }));
  const { busy, act } = useAct(reload);
  const [note, setNote] = useState<Record<string, string>>({});
  return (
    <div className="space-y-3">
      <ErrorLine message={error} onRetry={() => void reload()} />
      {!data && !error && <p role="status" className="text-sm text-text-secondary">Loading…</p>}
      {data && data.length === 0 && <p className="rounded-xl border border-dashed border-border p-4 text-center text-sm text-text-secondary">No hazard analyses yet. Technicians fill them in from the job screen.</p>}
      {data?.map((j) => {
        const pending = j.status === 'signed' && j.needs_review && !j.reviewed_at;
        return (
          <section key={j.id} className={`${card} ${pending ? 'border-accent' : ''}`} aria-labelledby={`jha-${j.id}`}>
            <p className="text-xs text-text-secondary">Revision {j.revision} · {j.status}{j.signed_at ? ` · signed ${fmtDate(j.signed_at)}` : ''}{j.site_address ? ` · ${j.site_address}` : ''}</p>
            <h3 id={`jha-${j.id}`} className="mt-1 text-sm font-semibold text-text-primary">{j.task_description}</h3>
            {pending && (
              <div className="mt-3 space-y-2">
                <p className="text-sm text-text-primary">A high residual risk was recorded. Review it, then mark it reviewed.</p>
                <label className={lab} htmlFor={`jn-${j.id}`}>Review note (optional)</label>
                <input id={`jn-${j.id}`} className={field} maxLength={1000} value={note[j.id] ?? ''} onChange={(e) => setNote((p) => ({ ...p, [j.id]: e.target.value }))} />
                <button type="button" className={primary} disabled={busy !== null} onClick={() => void act(j.id, () => reviewJha(j.id, note[j.id]), 'Marked as reviewed.')}>Mark as reviewed</button>
              </div>
            )}
            {j.reviewed_at && <p className="mt-2 text-xs text-text-secondary">Reviewed {fmtDate(j.reviewed_at)}</p>}
          </section>
        );
      })}
    </div>
  );
}

/* --------------------------------- OSHA --------------------------------- */

interface Draft {
  determination: OshaRecordRow['determination']; employee_name: string; job_title: string; event_location: string; injury_description: string;
  outcome: OshaOutcome | ''; injury_type: OshaInjuryType | ''; days_away: string; days_restricted: string; privacy_case: boolean;
}
const blankDraft = (r?: OshaRecordRow): Draft => ({
  determination: r?.determination ?? 'pending', employee_name: r?.employee_name ?? '', job_title: r?.job_title ?? '', event_location: r?.event_location ?? '',
  injury_description: r?.injury_description ?? '', outcome: r?.outcome ?? '', injury_type: r?.injury_type ?? '', days_away: String(r?.days_away ?? 0),
  days_restricted: String(r?.days_restricted ?? 0), privacy_case: r?.privacy_case ?? false,
});
const PROBLEM: Record<string, string> = {
  recordable_incomplete: 'A recordable case needs an employee name, an outcome and an injury type.', days_away_needed: 'Days away needs at least 1 day.',
  days_restricted_needed: 'Job transfer or restriction needs at least 1 day.', days_invalid: 'Day counts must be whole numbers, 0 or more.',
};

function OshaTab() {
  const { toast } = useToast();
  const load = useCallback(async () => {
    const incidents = (await listIncidents(200)).filter((i) => i.category === 'injury' || i.category === 'threat');
    return { incidents, records: await listOshaRecords(incidents.map((i) => i.id)) };
  }, []);
  const { data, error, reload } = useLoad<{ incidents: IncidentRow[]; records: OshaRecordRow[] }>(load);
  const { busy, act } = useAct(reload);
  const [openId, setOpenId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>(blankDraft());
  const [year, setYear] = useState(today().getFullYear());
  const [problem, setProblem] = useState('');
  const recById = useMemo(() => new Map((data?.records ?? []).map((r) => [r.incident_id, r])), [data]);

  const edit = (i: IncidentRow) => { setOpenId(i.id); setDraft(blankDraft(recById.get(i.id))); setProblem(''); };
  const save = () => {
    if (!openId) return Promise.resolve();
    const p = validateOshaRecord({
      determination: draft.determination, outcome: draft.outcome || null, injury_type: draft.injury_type || null,
      employee_name: draft.employee_name, days_away: Number(draft.days_away || 0), days_restricted: Number(draft.days_restricted || 0),
    });
    if (p) { setProblem(PROBLEM[p] ?? 'Please check the form.'); return Promise.resolve(); }
    setProblem('');
    return act('save', async () => {
      await setOshaRecord({
        incident_id: openId, determination: draft.determination, employee_name: draft.employee_name.trim() || null, job_title: draft.job_title.trim() || null,
        event_location: draft.event_location.trim() || null, injury_description: draft.injury_description.trim() || null,
        outcome: draft.outcome || null, injury_type: draft.injury_type || null, days_away: Number(draft.days_away || 0), days_restricted: Number(draft.days_restricted || 0),
        privacy_case: draft.privacy_case,
      });
      setOpenId(null);
    }, 'Saved.');
  };
  const exportCsv = () => act('export', async () => {
    const res = await fetchOsha300(year);
    downloadCsv(downloadName('osha300', year), buildOsha300Csv(res.rows));
    const t = osha300Totals(res.rows);
    toast(`${t.cases} case(s) exported. This file contains employee names: share it only as the rules you follow allow.`, 'success');
  });
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));

  return (
    <div className="space-y-4">
      <div className={`${card} flex flex-wrap items-end gap-3`}>
        <div><label className={lab} htmlFor="osha-year">Calendar year</label><input id="osha-year" type="number" className={`${field} w-32`} min={2000} max={2100} value={year} onChange={(e) => setYear(Number(e.target.value) || year)} /></div>
        <button type="button" className={primary} disabled={busy !== null} onClick={() => void exportCsv()}>Export OSHA 300 log (CSV)</button>
        <p className="basis-full text-xs text-text-secondary">Only cases you mark as recordable are included. Whether OSHA recordkeeping applies to your business, and what counts as recordable, is for you and your advisor to decide. Every export is logged.</p>
      </div>
      <ErrorLine message={error} onRetry={() => void reload()} />
      {!data && !error && <p role="status" className="text-sm text-text-secondary">Loading…</p>}
      {data && data.incidents.length === 0 && <p className="rounded-xl border border-dashed border-border p-4 text-center text-sm text-text-secondary">No injury or threat incidents have been reported.</p>}
      {data?.incidents.map((i) => {
        const r = recById.get(i.id);
        return (
          <section key={i.id} className={card} aria-labelledby={`oi-${i.id}`}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="text-xs text-text-secondary">Case {i.case_number} · {i.category} · {fmtDate(i.occurred_at)}</p>
                <h3 id={`oi-${i.id}`} className="text-sm font-semibold text-text-primary">{i.description.slice(0, 140)}{i.description.length > 140 ? '…' : ''}</h3>
              </div>
              <span className="text-xs font-semibold text-text-secondary">{r ? (r.determination === 'recordable' ? 'Recordable' : r.determination === 'not_recordable' ? 'Not recordable' : 'Pending') : 'No decision yet'}</span>
            </div>
            {openId !== i.id && <button type="button" className={`${ghost} mt-3`} onClick={() => edit(i)}>{r ? 'Edit OSHA details' : 'Decide'}</button>}
            {openId === i.id && (
              <div className="mt-3 space-y-3">
                {problem && <p role="alert" className="rounded-lg border border-danger/30 bg-danger/5 p-2 text-sm text-danger">{problem}</p>}
                <div><label className={lab} htmlFor="o-det">Decision</label>
                  <select id="o-det" className={field} value={draft.determination} onChange={(e) => set({ determination: e.target.value as Draft['determination'] })}>
                    <option value="pending">Pending</option><option value="recordable">Recordable</option><option value="not_recordable">Not recordable</option></select></div>
                {draft.determination === 'recordable' && (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div><label className={lab} htmlFor="o-name">Employee name</label><input id="o-name" className={field} maxLength={120} value={draft.employee_name} onChange={(e) => set({ employee_name: e.target.value })} /></div>
                    <div><label className={lab} htmlFor="o-title">Job title</label><input id="o-title" className={field} maxLength={120} value={draft.job_title} onChange={(e) => set({ job_title: e.target.value })} /></div>
                    <div><label className={lab} htmlFor="o-loc">Where the event occurred</label><input id="o-loc" className={field} maxLength={200} value={draft.event_location} onChange={(e) => set({ event_location: e.target.value })} /></div>
                    <div><label className={lab} htmlFor="o-type">Injury or illness type</label>
                      <select id="o-type" className={field} value={draft.injury_type} onChange={(e) => set({ injury_type: e.target.value as OshaInjuryType })}><option value="">Choose…</option>{OSHA_INJURY_TYPES.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}</select></div>
                    <div className="sm:col-span-2"><label className={lab} htmlFor="o-desc">Describe the injury or illness, body part and what caused it</label><textarea id="o-desc" className={`${field} min-h-[72px] py-2`} maxLength={1000} value={draft.injury_description} onChange={(e) => set({ injury_description: e.target.value })} /></div>
                    <div><label className={lab} htmlFor="o-out">Most serious outcome</label>
                      <select id="o-out" className={field} value={draft.outcome} onChange={(e) => set({ outcome: e.target.value as OshaOutcome })}><option value="">Choose…</option>{OSHA_OUTCOMES.map((o) => <option key={o} value={o}>{OUTCOME_LABEL[o]}</option>)}</select></div>
                    <div className="grid grid-cols-2 gap-2">
                      <div><label className={lab} htmlFor="o-away">Days away</label><input id="o-away" inputMode="numeric" className={field} value={draft.days_away} onChange={(e) => set({ days_away: e.target.value.replace(/\D/g, '') })} /></div>
                      <div><label className={lab} htmlFor="o-rest">Days restricted</label><input id="o-rest" inputMode="numeric" className={field} value={draft.days_restricted} onChange={(e) => set({ days_restricted: e.target.value.replace(/\D/g, '') })} /></div>
                    </div>
                    <label className="flex items-start gap-2 text-sm text-text-primary sm:col-span-2"><input type="checkbox" className="mt-1" checked={draft.privacy_case} onChange={(e) => set({ privacy_case: e.target.checked })} /><span>Privacy case: the export shows “Privacy Case” instead of the name and hides the job title and description.</span></label>
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  <button type="button" className={primary} disabled={busy !== null} onClick={() => void save()}>Save</button>
                  <button type="button" className={ghost} onClick={() => setOpenId(null)}>Cancel</button>
                </div>
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
