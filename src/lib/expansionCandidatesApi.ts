/**
 * Staff expansion candidates: thin wrapper over the SECURITY DEFINER RPC `staff_expansion_candidates`.
 * Authorization and audit logging are enforced by the database (is_vireek_staff + _growth_assert_staff); this module never decides who may see what.
 */
import { supabase } from '@/lib/supabase';
import {
  EXPANSION_THRESHOLD_MAX,
  EXPANSION_THRESHOLD_MIN,
  parseExpansionOverview,
  type ExpansionOverview,
} from '@/lib/expansionCandidates';

export type ExpansionFailure = 'forbidden' | 'invalid' | 'error';
export type ExpansionFetchResult = { ok: true; overview: ExpansionOverview } | { ok: false; reason: ExpansionFailure };

export function expansionFailureFromError(error: { message?: string; code?: string } | null | undefined): ExpansionFailure {
  const message = error?.message ?? '';
  if (error?.code === '42501' || /forbidden/i.test(message)) return 'forbidden';
  if (error?.code === '22023' || /invalid_/i.test(message)) return 'invalid';
  return 'error';
}

export async function fetchExpansionCandidates(thresholdPct: number, limit = 50): Promise<ExpansionFetchResult> {
  if (!Number.isInteger(thresholdPct) || thresholdPct < EXPANSION_THRESHOLD_MIN || thresholdPct > EXPANSION_THRESHOLD_MAX) {
    return { ok: false, reason: 'invalid' };
  }
  try {
    const { data, error } = await supabase.rpc('staff_expansion_candidates', { p_threshold_pct: thresholdPct, p_limit: limit });
    if (error) return { ok: false, reason: expansionFailureFromError(error) };
    return { ok: true, overview: parseExpansionOverview(data) };
  } catch {
    return { ok: false, reason: 'error' };
  }
}
