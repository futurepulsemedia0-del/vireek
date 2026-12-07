/**
 * Training-data pledge — client API for the per-account allow_model_improvement setting (item 126).
 * Reads/writes only through get_model_improvement_setting() / set_allow_model_improvement(); the table has no client write policy.
 * Enforcement lives server-side (see src/lib/dataPromise/registry.ts); this module never decides what a pipeline may do.
 */
import { supabase } from '@/lib/supabase';
import { PLEDGE_VERSION } from '@/lib/dataPromise/registry';

export interface ModelImprovementSetting {
  allow_model_improvement: boolean;
  updated_at: string | null;
  is_owner: boolean;
}

/** Missing or malformed data always reads as OFF. */
export function normalizeSetting(raw: unknown): ModelImprovementSetting {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    allow_model_improvement: o.allow_model_improvement === true,
    updated_at: typeof o.updated_at === 'string' ? o.updated_at : null,
    is_owner: o.is_owner === true,
  };
}

export async function fetchModelImprovementSetting(): Promise<ModelImprovementSetting> {
  const { data, error } = await supabase.rpc('get_model_improvement_setting');
  if (error) throw new Error(error.message);
  return normalizeSetting(data);
}

export async function saveModelImprovementSetting(allow: boolean): Promise<ModelImprovementSetting> {
  const { data, error } = await supabase.rpc('set_allow_model_improvement', { p_allow: allow, p_pledge_version: PLEDGE_VERSION });
  if (error) throw new Error(error.message);
  return normalizeSetting(data);
}
