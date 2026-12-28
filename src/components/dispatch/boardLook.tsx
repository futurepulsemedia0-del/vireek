import type { ReactNode } from 'react';
import type { Job } from '@/lib/supabase';
import { DropZone } from '@/components/schedule/ScheduleDnd';

const LOOKS = [
  ['scheduled', 'Scheduled', 'border-accent/40 bg-accent/10'],
  ['en_route', 'En route', 'border-accent bg-bg-tertiary'],
  ['in_progress', 'In progress', 'border-success bg-success-subtle'],
  ['completed', 'Completed', 'border-border bg-bg-tertiary opacity-60'],
] as const;
const CONFLICT = 'border-2 border-dashed border-danger bg-danger/10';
const WARNING = 'border-warning-500 bg-warning-subtle';

export function statusLook(status: Job['job_status'], conflict: boolean, warned: boolean): string {
  if (conflict) return CONFLICT;
  if (warned) return WARNING;
  return LOOKS.find(([key]) => key === status)?.[2] ?? 'border-border bg-bg-tertiary';
}

export function StatusLegend() {
  return (
    <ul aria-label="Legend" className="mb-2 flex flex-wrap gap-3 text-xs text-text-secondary">
      {[...LOOKS.map(([, label, look]) => [label, look]), ['Check', WARNING], ['Conflict', CONFLICT]].map(([label, look]) => (
        <li key={label} className="flex items-center gap-1.5">
          <span aria-hidden="true" className={`h-3 w-4 rounded border ${look}`} />
          {label}
        </li>
      ))}
    </ul>
  );
}

export function QueueStrip({ jobs, renderJob }: { jobs: Job[]; renderJob: (job: Job) => ReactNode }) {
  return (
    <div className="mb-3">
      <h3 className="mb-1 text-sm font-semibold text-text-primary">Unassigned ({jobs.length})</h3>
      <DropZone target={{ kind: 'lane', technicianId: null }} label="Unassigned">
        <div className="flex min-h-16 gap-2 overflow-x-auto rounded-xl border border-dashed border-border p-2">
          {jobs.length === 0 && <p className="self-center text-xs text-text-secondary">Every job has a technician.</p>}
          {jobs.map((j) => (
            <div key={j.id} className="h-12 w-44 shrink-0">{renderJob(j)}</div>
          ))}
        </div>
      </DropZone>
    </div>
  );
}
