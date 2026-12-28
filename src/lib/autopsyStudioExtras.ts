/** Real job timestamps for the timeline, contradictions and signals. Read only, RLS applies. */
import { supabase } from '@/lib/supabase';

export interface StudioJob {
  id: string; call_id: string | null; service_type: string | null; created_at: string; scheduled_datetime: string | null;
  arrival_confirmed_at: string | null; completed_at: string | null; invoice_status: string; is_rework: boolean; called_at: string | null;
}

export async function fetchStudioJobs(): Promise<StudioJob[]> {
  const { data, error } = await supabase.from('jobs')
    .select('id, call_id, service_type, created_at, scheduled_datetime, arrival_confirmed_at, completed_at, invoice_status, is_rework')
    .order('created_at', { ascending: false }).limit(1000);
  if (error) throw error;
  const rows = (data ?? []) as Omit<StudioJob, 'called_at'>[];
  const ids = rows.flatMap((r) => (r.call_id ? [r.call_id] : []));
  const called = new Map<string, string>();
  for (let i = 0; i < ids.length; i += 100) {
    const res = await supabase.from('calls').select('id, created_at').in('id', ids.slice(i, i + 100));
    if (res.error) throw res.error;
    for (const c of res.data ?? []) called.set(c.id as string, c.created_at as string);
  }
  return rows.map((r) => ({ ...r, called_at: r.call_id ? called.get(r.call_id) ?? null : null }));
}

/** Records that disagree with each other. */
export function findContradictions(jobs: StudioJob[]) {
  return {
    arrivedAfterDone: jobs.filter((j) => j.arrival_confirmed_at && j.completed_at && Date.parse(j.arrival_confirmed_at) > Date.parse(j.completed_at)).length,
    doneNotInvoiced: jobs.filter((j) => j.completed_at && j.invoice_status === 'not_sent').length,
  };
}

const rate = (list: StudioJob[]) => (list.length ? Math.round((list.filter((j) => j.is_rework).length / list.length) * 1000) / 10 : null);

/** Callback rate for the last six calendar months; alert = 1.5 points above the first three months' average. */
export function callbackDrift(jobs: StudioJob[], now = new Date()) {
  const months = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5 + i, 1));
    const key = d.toISOString().slice(0, 7);
    return { key, rate: rate(jobs.filter((j) => j.completed_at?.startsWith(key))) };
  });
  const base = months.slice(0, 3).flatMap((m) => (m.rate === null ? [] : [m.rate]));
  const baseline = base.length ? base.reduce((a, b) => a + b, 0) / base.length : null;
  const alert = baseline === null ? undefined : months.slice(3).find((m) => m.rate !== null && m.rate >= baseline + 1.5);
  return { months, baseline, alert: alert?.key ?? null };
}

/** First-time fix per service type: completed jobs that were not rework. */
export function firstTimeFix(jobs: StudioJob[]) {
  const groups = new Map<string, StudioJob[]>();
  for (const j of jobs) if (j.completed_at) groups.set(j.service_type ?? '—', [...(groups.get(j.service_type ?? '—') ?? []), j]);
  return [...groups].map(([type, list]) => ({ type, count: list.length, ftf: Math.round((100 - (rate(list) ?? 0)) * 10) / 10 }))
    .sort((a, b) => b.count - a.count);
}
