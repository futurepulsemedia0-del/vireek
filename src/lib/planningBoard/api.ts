import { supabase } from '@/lib/supabase';
import type { CashFlowSnapshot } from '@/lib/supabase';
import type { PlanningData, Scenario } from './model';

export interface BoardEntry {
  id: string;
  kind: 'decision' | 'scenario';
  payload: Record<string, unknown>;
  created_at: string;
}

export class PlanningAccessError extends Error {}

export async function fetchPlanningData(): Promise<PlanningData> {
  const { data, error } = await supabase.rpc('planning_board_data');
  if (error) {
    if (error.code === '42501') throw new PlanningAccessError(error.message);
    throw error;
  }
  return data as PlanningData;
}

export async function fetchBoardEntries(): Promise<BoardEntry[]> {
  const { data, error } = await supabase
    .from('planning_board_entries')
    .select('id, kind, payload, created_at')
    .order('created_at', { ascending: false })
    .limit(200);
  if (error) throw error;
  return (data ?? []) as BoardEntry[];
}

export async function fetchLatestCashSnapshot(): Promise<CashFlowSnapshot | null> {
  const { data, error } = await supabase
    .from('cash_flow_snapshots')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data as CashFlowSnapshot | null;
}

async function insertEntry(kind: BoardEntry['kind'], payload: object): Promise<void> {
  const { error } = await supabase.from('planning_board_entries').insert({ kind, payload });
  // 23505: this suggestion was already accepted — the wanted state already exists.
  if (error && error.code !== '23505') throw error;
}

export const acceptSuggestion = (payload: { key: string; label: string; source: 'skill' | 'territory' }) => insertEntry('decision', payload);
export const saveScenario = (scenario: Scenario) => insertEntry('scenario', scenario);

export async function removeEntry(id: string): Promise<void> {
  const { error } = await supabase.from('planning_board_entries').delete().eq('id', id);
  if (error) throw error;
}
