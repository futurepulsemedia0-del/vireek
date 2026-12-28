import { useState } from 'react';
import type { Job, TeamMember } from '@/lib/supabase';
import { planUrgentInsert, type PlannedMove, type UrgentOption } from '@/lib/urgentInsert';
import type { useScheduleBoard } from '@/hooks/useScheduleBoard';
import { useFirstTimeFixGate } from '@/hooks/useFirstTimeFixGate';
import { useToast } from '@/contexts/ToastContext';

interface Props {
  job: Job;
  day: string;
  jobs: Job[];
  technicians: TeamMember[];
  board: ReturnType<typeof useScheduleBoard>;
}

const at = (iso: string) => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

export function UrgentInsertPanel({ job, day, jobs, technicians, board }: Props) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const ftf = useFirstTimeFixGate();
  const { toast } = useToast();
  if (job.job_status !== 'scheduled') return null;
  const options = open ? planUrgentInsert(job, day, jobs, technicians).slice(0, 3) : [];

  const apply = async (option: UrgentOption) => {
    const gate = ftf.gate(job, option.technician.id);
    if (gate.action === 'hold') return toast(gate.message, 'error');
    if (gate.action === 'warn') toast(gate.message, 'info');
    setBusy(true);
    const done: PlannedMove[] = [];
    for (const move of option.moves) {
      if (!(await board.moves.commit(move.jobId, move.patch, { successMessage: 'Schedule updated' }))) {
        let restored = true;
        for (const m of done.reverse()) {
          restored = (await board.moves.commit(m.jobId, m.previous, { successMessage: 'Change reverted' })) && restored;
        }
        toast(restored ? 'Urgent insert failed. The schedule was restored.' : 'Urgent insert partly applied. Check the board.', 'error');
        setBusy(false);
        return;
      }
      done.push(move);
    }
    setBusy(false);
    setOpen(false);
  };

  return (
    <div className="mt-2">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="focus-ring rounded-lg border border-danger px-3 py-1 text-sm font-medium text-danger">
        Insert as urgent
      </button>
      {open && options.length === 0 && (
        <p className="mt-2 text-xs text-text-secondary">No technician can take this job on {day}. Try another day.</p>
      )}
      {options.map((o) => (
        <div key={o.technician.id} className="mt-2 flex items-start justify-between gap-3 rounded-lg border border-border p-2 text-xs">
          <div>
            <p className="font-semibold text-text-primary">{o.technician.member_name ?? o.technician.member_email}, starts {at(o.startsAt)}</p>
            <p className="text-text-secondary">
              {o.delayed.length === 0 ? 'No other job moves.' : o.delayed.map((d) => `${d.job.customer_name} +${d.minutes} min`).join(', ')}
            </p>
          </div>
          <button type="button" disabled={busy} onClick={() => void apply(o)} className="focus-ring shrink-0 rounded-lg border border-accent px-3 py-1 font-medium text-accent disabled:opacity-50">
            Apply
          </button>
        </div>
      ))}
    </div>
  );
}
