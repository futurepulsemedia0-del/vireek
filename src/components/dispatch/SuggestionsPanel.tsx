import type { Job, TeamMember } from '@/lib/supabase';
import { suggestTechnicians } from '@/lib/dispatch';
import { findOverlap, type MovePatch } from '@/lib/scheduleDnd';
import type { AvailabilityData } from '@/lib/timeOff';
import type { StockFitRow } from '@/lib/truckStock';
import type { PassportFitRow } from '@/lib/dispatchPassportFit';

export interface FitMaps {
  stock: Record<string, Record<string, StockFitRow>>;
  passport: Record<string, Record<string, PassportFitRow>>;
}

interface Props {
  job: Job;
  jobs: Job[];
  technicians: TeamMember[];
  availability: AvailabilityData | null;
  fit: FitMaps;
  onApply: (jobId: string, patch: MovePatch, successMessage: string) => Promise<boolean>;
}

export function SuggestionsPanel({ job, jobs, technicians, availability, fit, onApply }: Props) {
  const byTechnician: Record<string, Job[]> = {};
  jobs.forEach((j) => {
    if (j.assigned_technician_id && j.id !== job.id) (byTechnician[j.assigned_technician_id] ??= []).push(j);
  });

  // The project's own ranking, then anyone with a time clash moves to the bottom.
  const suggestions = suggestTechnicians(job, technicians, byTechnician, fit.stock[job.id], fit.passport[job.id], availability)
    .filter((s) => s.technician.id !== job.assigned_technician_id)
    .map((s) => ({
      ...s,
      clash: job.scheduled_datetime ? findOverlap(jobs, job, s.technician.id, job.scheduled_datetime) : null,
    }))
    .sort((a, b) => Number(!!a.clash) - Number(!!b.clash) || b.score - a.score)
    .slice(0, 3);

  if (suggestions.length === 0) return <p className="mt-2 text-xs text-text-secondary">No technician to suggest for this job.</p>;

  return (
    <ul aria-label="Suggested technicians" className="mt-2 space-y-2">
      {suggestions.map((s) => (
        <li key={s.technician.id} className="flex items-start justify-between gap-3 rounded-lg border border-border p-2 text-xs">
          <div>
            <p className="font-semibold text-text-primary">{s.technician.member_name ?? s.technician.member_email}</p>
            <p className="text-text-secondary">{s.reasons.join(', ')}</p>
            {s.clash && <p className="text-danger">Overlaps {s.clash.customer_name}</p>}
          </div>
          <button
            type="button"
            disabled={!!s.clash}
            onClick={() => void onApply(job.id, { assigned_technician_id: s.technician.id }, 'Job assigned')}
            className="focus-ring shrink-0 rounded-lg border border-accent px-3 py-1 font-medium text-accent disabled:opacity-50"
          >
            Assign
          </button>
        </li>
      ))}
    </ul>
  );
}
