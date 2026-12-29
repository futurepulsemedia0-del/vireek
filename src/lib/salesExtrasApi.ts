import { supabase } from '@/lib/supabase';

async function rpc(fn: string, args: Record<string, unknown>): Promise<unknown> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data;
}

/** Returns 2 when tasks were created, 0 when they already existed. */
export const scheduleSalesFollowups = async (presentationId: string) => Number(await rpc('schedule_sales_followups', { p_id: presentationId }));

export const recordFairSaleChecks = async (presentationId: string, checks: string[]) => {
  await rpc('record_fair_sale_checks', { p_id: presentationId, p_checks: checks });
};

/** Names for the seller filter. RLS returns the whole team to the owner and only yourself to others. */
export async function fetchSellerNames(): Promise<Map<string, string>> {
  const { data, error } = await supabase.from('team_members').select('user_id, member_name, member_email');
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as { user_id: string | null; member_name: string | null; member_email: string }[];
  return new Map(rows.filter((r) => r.user_id).map((r) => [r.user_id as string, r.member_name?.trim() || r.member_email]));
}

/** Average customer rating per advisor, from completed review requests on jobs they sold. */
export async function fetchAdvisorRatings(): Promise<{ advisorId: string; average: number; count: number }[]> {
  const sales = await supabase.from('sales_presentations').select('advisor_user_id, install_job_id').eq('status', 'sold')
    .not('install_job_id', 'is', null).order('closed_at', { ascending: false }).limit(200);
  if (sales.error) throw new Error(sales.error.message);
  const advisorByJob = new Map((sales.data as { advisor_user_id: string; install_job_id: string }[]).map((s) => [s.install_job_id, s.advisor_user_id]));
  if (advisorByJob.size === 0) return [];
  const reviews = await supabase.from('review_requests').select('job_id, rating').in('job_id', [...advisorByJob.keys()]).not('rating', 'is', null);
  if (reviews.error) throw new Error(reviews.error.message);
  return averageByAdvisor(reviews.data as { job_id: string; rating: number }[], advisorByJob);
}

export function averageByAdvisor(reviews: readonly { job_id: string; rating: number }[], advisorByJob: ReadonlyMap<string, string>) {
  const totals = new Map<string, { sum: number; count: number }>();
  for (const r of reviews) {
    const advisor = advisorByJob.get(r.job_id);
    if (!advisor) continue;
    const t = totals.get(advisor) ?? { sum: 0, count: 0 };
    totals.set(advisor, { sum: t.sum + r.rating, count: t.count + 1 });
  }
  return [...totals].map(([advisorId, t]) => ({ advisorId, average: Math.round((t.sum / t.count) * 10) / 10, count: t.count }));
}
