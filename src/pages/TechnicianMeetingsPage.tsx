import { useCallback } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, CheckCircle2 } from 'lucide-react';
import { listAttendance, listMeetings, signInToMeeting, type MeetingAttendee, type SafetyMeeting } from '@/lib/safetyManagement/api';
import { ErrorLine, card, fmtDate, primary, useAct, useLoad } from '@/components/safety/mgmt/ui';

const TYPE_LABEL: Record<SafetyMeeting['meeting_type'], string> = { toolbox_talk: 'Toolbox talk', safety_meeting: 'Safety meeting', training: 'Training', stand_down: 'Safety stand-down' };

/** Technician mobile page: open safety meetings of my company, with a one-tap sign-in. Route: /tech/safety/meetings */
export function TechnicianMeetingsPage() {
  const load = useCallback(async () => {
    const meetings = await listMeetings({ status: 'open', limit: 20 });
    const mine = await listAttendance(meetings.map((m) => m.id));
    return { meetings, mine };
  }, []);
  const { data, error, reload } = useLoad<{ meetings: SafetyMeeting[]; mine: MeetingAttendee[] }>(load);
  const { busy, act } = useAct(reload);
  return (
    <div className="min-h-screen bg-bg-primary pb-24">
      <header className="sticky top-0 z-10 flex items-center gap-3 border-b border-border bg-bg-primary/95 px-4 py-4 backdrop-blur">
        <Link to="/tech/safety" aria-label="Back to safety" className="focus-ring rounded-lg p-1"><ArrowLeft className="h-5 w-5" aria-hidden="true" /></Link>
        <h1 className="font-semibold text-text-primary">Safety meetings</h1>
      </header>
      <main className="mx-auto max-w-xl space-y-3 p-4">
        <ErrorLine message={error} onRetry={() => void reload()} />
        {!data && !error && <p role="status" className="py-6 text-center text-sm text-text-secondary">Loading…</p>}
        {data && data.meetings.length === 0 && <p className="rounded-xl border border-dashed border-border p-4 text-center text-sm text-text-secondary">No open meetings right now.</p>}
        {data?.meetings.map((m) => {
          const signed = data.mine.find((a) => a.meeting_id === m.id && a.signed_at);
          return (
            <section key={m.id} className={card} aria-labelledby={`mt-${m.id}`}>
              <p className="text-xs text-text-secondary">{TYPE_LABEL[m.meeting_type]} · {fmtDate(m.held_at)}{m.led_by_name ? ` · led by ${m.led_by_name}` : ''}</p>
              <h2 id={`mt-${m.id}`} className="mt-1 text-base font-semibold text-text-primary">{m.title}</h2>
              {m.notes && <p className="mt-2 whitespace-pre-wrap text-sm text-text-primary">{m.notes}</p>}
              {signed
                ? <p className="mt-3 flex items-center gap-2 text-sm text-text-primary"><CheckCircle2 className="h-5 w-5" aria-hidden="true" /> You signed in {fmtDate(signed.signed_at)}</p>
                : <button type="button" className={`${primary} mt-3 w-full`} disabled={busy !== null} onClick={() => void act(m.id, () => signInToMeeting(m.id), 'You are signed in.')}>I attended this meeting</button>}
            </section>
          );
        })}
      </main>
    </div>
  );
}
