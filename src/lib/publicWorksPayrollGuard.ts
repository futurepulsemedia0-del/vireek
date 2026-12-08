/**
 * Public-works guard for the payroll provider export.
 *
 * A provider export (Gusto, ADP, Paychex, Rippling) pays whatever rate the provider has on file. Hours worked on a
 * job flagged as certified payroll (pw_job_assignments.is_certified_payroll) must be paid at least the wage
 * determination rate, so the export screen tells the person when the chosen period contains such hours.
 * It only warns: it never blocks, changes or recalculates an export.
 *
 * Reads go through RLS (account owner scope). Without prevailing-wage view permission the lookup yields `null`
 * and the screen shows nothing extra.
 */

import { supabase } from '@/lib/supabase';

export interface PublicWorksTimesheetRow {
  employee_id: string;
  job_id: string | null;
  regular_hours: number | string | null;
  overtime_hours: number | string | null;
}

export interface PublicWorksHoursSummary {
  jobCount: number;
  employeeCount: number;
  hours: number;
}

const MAX_ROWS = 5000;

/** Pure: how many public-works hours, jobs and people sit in the timesheet rows. */
export function summarizePublicWorksHours(rows: PublicWorksTimesheetRow[], publicWorksJobIds: ReadonlySet<string>): PublicWorksHoursSummary {
  const jobs = new Set<string>();
  const people = new Set<string>();
  let hours = 0;
  for (const r of rows) {
    if (!r.job_id || !publicWorksJobIds.has(r.job_id)) continue;
    const h = (Number(r.regular_hours) || 0) + (Number(r.overtime_hours) || 0);
    if (!(h > 0)) continue;
    jobs.add(r.job_id);
    people.add(r.employee_id);
    hours += h;
  }
  return { jobCount: jobs.size, employeeCount: people.size, hours: Math.round(hours * 1000) / 1000 };
}

export function publicWorksWarningMessage(s: PublicWorksHoursSummary): string | null {
  if (s.jobCount === 0) return null;
  const jobs = `${s.jobCount} public-works job${s.jobCount === 1 ? '' : 's'}`;
  const people = `${s.employeeCount} worker${s.employeeCount === 1 ? '' : 's'}`;
  return `${s.hours} hours in this period are on ${jobs} (${people}). Your payroll provider pays the rate it has on file, so check those workers are paid at least the wage determination rate. Certified payroll reports are in Prevailing wage.`;
}

/** Returns null when the lookup is not possible (no permission, offline); never throws. */
export async function fetchPublicWorksHours(start: string, end: string): Promise<PublicWorksHoursSummary | null> {
  try {
    const flagged = await supabase.from('pw_job_assignments').select('job_id').eq('is_certified_payroll', true).limit(MAX_ROWS);
    if (flagged.error) return null;
    const ids = new Set(((flagged.data ?? []) as { job_id: string }[]).map((r) => r.job_id));
    if (ids.size === 0) return { jobCount: 0, employeeCount: 0, hours: 0 };
    const ts = await supabase
      .from('timesheets')
      .select('employee_id, job_id, regular_hours, overtime_hours')
      .gte('work_date', start)
      .lte('work_date', end)
      .in('status', ['approved', 'pending'])
      .in('job_id', [...ids].slice(0, 200))
      .limit(MAX_ROWS);
    if (ts.error) return null;
    return summarizePublicWorksHours((ts.data ?? []) as PublicWorksTimesheetRow[], ids);
  } catch {
    return null;
  }
}
