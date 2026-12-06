/**
 * Success plan — data access. Thin typed wrappers over the staff RPCs in
 * supabase/migrations/20290315000000_success_plans.sql. Every check (staff, account validity,
 * limits, immutability) is enforced by the database; the client only validates for friendlier errors.
 */
import { supabase } from '@/lib/supabase';
import { parseGoal, type MetricKey, type PlanGoal } from '@/lib/successPlan';

export async function listPlanGoals(accountId: string): Promise<PlanGoal[]> {
  const { data, error } = await supabase.rpc('staff_success_plan_list', { p_account: accountId });
  if (error) throw error;
  return ((data ?? []) as unknown[]).map(parseGoal).filter((g): g is PlanGoal => g !== null);
}

/** Live trailing-30-day value for a metric. Used only to help staff fill a baseline they then confirm. */
export async function measureMetric(accountId: string, metricKey: MetricKey, currency: string | null): Promise<number> {
  const { data, error } = await supabase.rpc('staff_success_plan_measure', { p_account: accountId, p_metric_key: metricKey, p_currency: currency });
  if (error) throw error;
  const n = Number(data);
  if (!Number.isFinite(n)) throw new Error('unexpected_measure_result');
  return n;
}

export interface NewGoal {
  goal: string; metricKey: MetricKey; currency: string | null; baseline: number; target: number; reviewDate: string; baselineNote: string | null;
}

export async function createPlanGoal(accountId: string, g: NewGoal): Promise<string> {
  const { data, error } = await supabase.rpc('staff_success_plan_create', {
    p_account: accountId, p_goal: g.goal, p_metric_key: g.metricKey, p_currency: g.currency,
    p_baseline: g.baseline, p_target: g.target, p_review_date: g.reviewDate, p_baseline_note: g.baselineNote,
  });
  if (error) throw error;
  return String(data);
}

export async function updatePlanGoal(id: string, goal: string, target: number, reviewDate: string): Promise<void> {
  const { error } = await supabase.rpc('staff_success_plan_update', { p_id: id, p_goal: goal, p_target: target, p_review_date: reviewDate });
  if (error) throw error;
}

export async function closePlanGoal(id: string, status: 'achieved' | 'missed' | 'dropped', note: string | null): Promise<void> {
  const { error } = await supabase.rpc('staff_success_plan_close', { p_id: id, p_status: status, p_note: note });
  if (error) throw error;
}
