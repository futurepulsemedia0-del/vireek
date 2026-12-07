/**
 * Churn-risk forecast — data access. Thin wrapper over staff_list_churn_risk
 * (supabase/migrations/20290315000100_account_churn_risk.sql). Authorization is enforced by the database.
 */

import { supabase } from '@/lib/supabase';
import { parseChurnRiskList, type ChurnBand, type ChurnRiskList } from '@/lib/churnRisk';

export type ChurnListResult = { ok: true; data: ChurnRiskList } | { ok: false };

/** Never throws; the UI shows a retry state on { ok: false }. */
export async function listChurnRisk(band: ChurnBand | null = null, limit = 500): Promise<ChurnListResult> {
  try {
    const { data, error } = await supabase.rpc('staff_list_churn_risk', { p_limit: limit, p_band: band });
    if (error || (data as { ok?: boolean } | null)?.ok !== true) return { ok: false };
    return { ok: true, data: parseChurnRiskList(data) };
  } catch {
    return { ok: false };
  }
}
