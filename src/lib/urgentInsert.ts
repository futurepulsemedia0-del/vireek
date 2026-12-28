import type { Job, TeamMember } from '@/lib/supabase';
import { localIsoDate } from '@/lib/timeOff';
import { travelMinutes } from '@/lib/dispatchConstraints';
import { evaluateMove, type MovePatch } from '@/lib/scheduleDnd';

export interface PlannedMove { jobId: string; patch: MovePatch; previous: MovePatch }
export interface UrgentOption {
  technician: TeamMember;
  startsAt: string;
  delayed: { job: Job; minutes: number }[];
  /** Safe execution order: latest shifted job first, urgent job last. */
  moves: PlannedMove[];
}

const DAY_START = 8 * 60;
const minutesOf = (d: Date) => d.getHours() * 60 + d.getMinutes();
const isoAt = (day: string, min: number) =>
  new Date(`${day}T${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`).toISOString();

export function planUrgentInsert(
  urgent: Job, day: string, jobs: Job[], technicians: TeamMember[], now = new Date(),
): UrgentOption[] {
  const today = localIsoDate(now);
  if (day < today || urgent.job_status !== 'scheduled') return [];
  const earliest = day === today ? Math.ceil(minutesOf(now) / 15) * 15 : DAY_START;
  const options: UrgentOption[] = [];

  for (const technician of technicians) {
    const mine = jobs
      .filter((j) => j.id !== urgent.id && j.assigned_technician_id === technician.id && j.scheduled_datetime && localIsoDate(new Date(j.scheduled_datetime)) === day)
      .map((job) => ({ job, start: minutesOf(new Date(job.scheduled_datetime!)), length: job.duration_minutes ?? 60 }))
      .sort((a, b) => a.start - b.start);

    // Work already under way cannot be pushed.
    const start = mine
      .filter((m) => m.job.job_status !== 'scheduled')
      .reduce((s, m) => Math.max(s, m.start + m.length + travelMinutes(m.job, urgent)), earliest);
    const length = urgent.duration_minutes ?? 60;
    let cursor = start + length;
    let previous = urgent;
    const shifted: { job: Job; to: number; minutes: number }[] = [];
    for (const m of mine) {
      if (m.job.job_status !== 'scheduled' || m.start + m.length <= start) continue;
      const to = Math.max(m.start, cursor + travelMinutes(previous, m.job));
      if (to > m.start) shifted.push({ job: m.job, to, minutes: to - m.start });
      cursor = to + m.length;
      previous = m.job;
    }
    if (start + length > 1440 || shifted.some((s) => s.to + (s.job.duration_minutes ?? 60) > 1440)) continue;

    const moves: PlannedMove[] = [
      ...[...shifted].reverse().map((s) => ({
        jobId: s.job.id,
        patch: { scheduled_datetime: isoAt(day, s.to) },
        previous: { scheduled_datetime: s.job.scheduled_datetime },
      })),
      {
        jobId: urgent.id,
        patch: { scheduled_datetime: isoAt(day, start), assigned_technician_id: technician.id },
        previous: { scheduled_datetime: urgent.scheduled_datetime, assigned_technician_id: urgent.assigned_technician_id },
      },
    ];

    // Validate every move against the final state, with the project's own rules.
    const after = jobs.map((j) => ({ ...j, ...moves.find((m) => m.jobId === j.id)?.patch }));
    const valid = moves.every((m) => {
      const job = jobs.find((j) => j.id === m.jobId)!;
      return evaluateMove(job, m.patch, { jobs: after, technicians, canManage: true, now }).ok;
    });
    if (valid) options.push({ technician, startsAt: isoAt(day, start), delayed: shifted.map(({ job, minutes }) => ({ job, minutes })), moves });
  }

  const total = (o: UrgentOption) => o.delayed.reduce((sum, d) => sum + d.minutes, 0);
  return options.sort((a, b) => a.startsAt.localeCompare(b.startsAt) || total(a) - total(b));
}
