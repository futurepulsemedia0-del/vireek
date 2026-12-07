import { supabase } from '@/lib/supabase';
import type { BacktestReport, FactorKey, Grade, Reason, ScoringConfig } from '../../supabase/functions/_shared/lead-scoring/engine';

export type { BacktestReport, FactorKey, Grade, Reason, ScoringConfig };
export { FACTOR_KEYS } from '../../supabase/functions/_shared/lead-scoring/engine';

export interface PriorityScore {
  lead_id: string;
  score: number;
  grade: Grade;
  reasons: Reason[];
  model_version: string;
  config_hash: string;
  scored_at: string;
}

export interface BacktestResponse {
  report: BacktestReport;
  excludedStillOpen: number;
  loaded: number;
  truncated: boolean;
  maturityDays: number;
  configHash: string;
  definition: string;
}

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('lead-scoring', { body });
  if (error) throw new Error('Could not reach the lead scoring service. Check your connection and try again.');
  if (data?.error) throw new Error(String(data.detail ?? data.error));
  return data as T;
}

export const getScoringConfig = () => call<{ config: ScoringConfig; defaults: ScoringConfig; configHash: string }>({ action: 'get_config' });
export const saveScoringConfig = (config: ScoringConfig) => call<{ config: ScoringConfig; configHash: string }>({ action: 'save_config', config });
export const scoreLeads = (leadIds?: string[]) => call<{ scored: number }>({ action: 'score', ...(leadIds ? { leadIds } : {}) });
export const runBacktest = (config?: ScoringConfig, maturityDays?: number) => call<BacktestResponse>({ action: 'backtest', config, maturityDays });

export async function fetchPriorityScore(leadId: string): Promise<PriorityScore | null> {
  const { data, error } = await supabase
    .from('lead_priority_scores')
    .select('lead_id, score, grade, reasons, model_version, config_hash, scored_at')
    .eq('lead_id', leadId)
    .maybeSingle();
  if (error) return null;
  return (data as PriorityScore | null) ?? null;
}
