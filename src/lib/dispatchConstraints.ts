import type { Job } from '@/lib/supabase';
import { unavailability, type AvailabilityData } from '@/lib/timeOff';
import { haversineMiles, isValidPoint } from '@/lib/dispatchIntelligence';

/** Estimates, not routing: adjust to the business. */
export const WORK_START = 8 * 60;
export const WORK_END = 17 * 60;
const ROAD_FACTOR = 1.3;
const MPH = 25;

type Sited = Job & { latitude?: number | null; longitude?: number | null };

/** Estimated drive between two job sites, rounded up to 5 min. 0 when a site has no coordinates. */
export function travelMinutes(a: Job, b: Job): number {
  const point = (j: Sited) => (j.latitude == null || j.longitude == null ? null : { lat: j.latitude, lng: j.longitude });
  const from = point(a);
  const to = point(b);
  if (!isValidPoint(from) || !isValidPoint(to)) return 0;
  return Math.ceil(((haversineMiles(from, to) * ROAD_FACTOR) / MPH) * 12) * 5;
}

const startMin = (j: Job) => {
  const d = new Date(j.scheduled_datetime!);
  return d.getHours() * 60 + d.getMinutes();
};

export function buildWarnings(dayJobs: Job[], availability: AvailabilityData | null, day: string): Record<string, string[]> {
  const result: Record<string, string[]> = {};
  const add = (id: string, text: string) => (result[id] ??= []).push(text);
  const sorted = [...dayJobs].sort((a, b) => startMin(a) - startMin(b));
  const last = new Map<string, Job>();

  for (const job of sorted) {
    const start = startMin(job);
    if (start < WORK_START || start + (job.duration_minutes ?? 60) > WORK_END) add(job.id, 'Outside working hours (08:00 to 17:00)');
    const tech = job.assigned_technician_id;
    if (!tech) continue;
    const off = availability && unavailability(tech, day, availability);
    if (off) add(job.id, off.reason);
    const previous = last.get(tech);
    if (previous) {
      const gap = start - (startMin(previous) + (previous.duration_minutes ?? 60));
      const need = travelMinutes(previous, job);
      // Negative gaps are overlaps, which the board already marks.
      if (gap >= 0 && gap < need) add(job.id, `About ${need} min drive from ${previous.customer_name}, only ${gap} min free`);
    }
    last.set(tech, job);
  }
  return result;
}
