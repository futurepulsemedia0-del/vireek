/**
 * Decision log: data access. Staff only: RLS (is_vireek_staff) enforces it; the route is also wrapped in <StaffRoute>.
 * Append-only: there is no update or delete here by design. "Edit" = addVersion().
 */
import { supabase } from '@/lib/supabase';
import type { DecisionCurrent, DecisionEntry, DecisionPayload } from '@/lib/decisionLog';

export type DecisionLogErrorCode = 'forbidden' | 'invalid' | 'conflict' | 'unknown';

export class DecisionLogApiError extends Error {
  constructor(public readonly code: DecisionLogErrorCode) {
    super(code);
    this.name = 'DecisionLogApiError';
  }
}

interface PgError { code?: string }

const toError = (e: PgError): DecisionLogApiError =>
  new DecisionLogApiError(
    e.code === '42501' ? 'forbidden'
      : e.code === '23514' || e.code === '22023' || e.code === '23502' ? 'invalid'
        : e.code === '23505' ? 'conflict'
          : 'unknown',
  );

const COLUMNS = 'id, decision_id, version, title, context, decision, alternatives, decider, decided_on, status, reversal_date, adr_path, change_note, created_by, created_at';

export const LIST_LIMIT = 500;

export async function fetchCurrentDecisions(): Promise<DecisionCurrent[]> {
  const { data, error } = await supabase
    .from('decision_log_current')
    .select(`${COLUMNS}, version_count`)
    .order('decided_on', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(LIST_LIMIT);
  if (error) throw toError(error);
  return (data as unknown as DecisionCurrent[]) ?? [];
}

export async function fetchHistory(decisionId: string): Promise<DecisionEntry[]> {
  const { data, error } = await supabase
    .from('decision_log_entries')
    .select(COLUMNS)
    .eq('decision_id', decisionId)
    .order('version', { ascending: false });
  if (error) throw toError(error);
  return (data as unknown as DecisionEntry[]) ?? [];
}

/** First version of a brand-new decision. The database assigns decision_id, version, created_by and created_at. */
export async function createDecision(payload: DecisionPayload): Promise<void> {
  const { error } = await supabase.from('decision_log_entries').insert(payload);
  if (error) throw toError(error);
}

/** A new version of an existing decision. The database assigns the next version number. */
export async function addVersion(decisionId: string, payload: DecisionPayload): Promise<void> {
  const { error } = await supabase.from('decision_log_entries').insert({ ...payload, decision_id: decisionId });
  if (error) throw toError(error);
}
