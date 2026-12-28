import type { ReactNode } from 'react';
import type { Job, TeamMember } from '@/lib/supabase';

interface Props {
  technicians: TeamMember[];
  /** Jobs on the shown day, plus jobs with no time yet. */
  jobs: Job[];
  renderJob: (job: Job) => ReactNode;
}

const time = (j: Job) => (j.scheduled_datetime ? new Date(j.scheduled_datetime).getTime() : Number.MAX_SAFE_INTEGER);

/** Phone layout: one list per technician instead of the wide timeline. Tap a job to move it. */
export function MobileAgenda({ technicians, jobs, renderJob }: Props) {
  const groups = [
    { id: null as string | null, name: 'Unassigned' },
    ...technicians.map((t) => ({ id: t.id as string | null, name: t.member_name ?? t.member_email })),
  ];

  return (
    <div className="space-y-3 md:hidden">
      {groups.map((group) => {
        const mine = jobs.filter((j) => j.assigned_technician_id === group.id).sort((a, b) => time(a) - time(b));
        return (
          <section key={group.id ?? 'none'} aria-label={group.name}>
            <h3 className="mb-1 text-sm font-semibold text-text-primary">
              {group.name} ({mine.length})
            </h3>
            {mine.length === 0 ? (
              <p className="text-xs text-text-secondary">No jobs.</p>
            ) : (
              <ul className="space-y-1">
                {mine.map((j) => (
                  <li key={j.id} className="h-14">{renderJob(j)}</li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
