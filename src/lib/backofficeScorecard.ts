/** Money back-office scorecard: types, scoring rules and data access. */
import { supabase } from '@/lib/supabase';

export const STATUSES = ['PASS', 'FAIL', 'NOT RUN', 'DEFERRED'] as const;
export const LIKELIHOODS = ['Low', 'Medium', 'High'] as const;
export type Status = (typeof STATUSES)[number];
export type EntryKind = 'check' | 'risk' | 'step';

export interface Entry {
  id: string;
  kind: EntryKind;
  area: string;
  title: string;
  status: Status | null;
  likelihood: (typeof LIKELIHOODS)[number] | null;
  detail: string;
  signal: string;
}
export type EntryDraft = Omit<Entry, 'id'>;

const TABLE = 'backoffice_scorecard_entries';

/** Enterprise is claimed only when unevaluated coverage < 20% and the evaluable score >= 90. */
export function scoreChecks(entries: readonly Pick<Entry, 'kind' | 'status'>[]) {
  const checks = entries.filter((e) => e.kind === 'check');
  const count = (s: Status) => checks.filter((e) => e.status === s).length;
  const pass = count('PASS');
  const judged = pass + count('FAIL');
  const evaluable = judged ? (100 * pass) / judged : null;
  const coverage = checks.length ? (100 * (count('NOT RUN') + count('DEFERRED'))) / checks.length : null;
  const enterprise = evaluable !== null && coverage !== null && coverage < 20 && evaluable >= 90;
  return { total: checks.length, pass, fail: judged - pass, notRun: count('NOT RUN'), deferred: count('DEFERRED'), evaluable, coverage, enterprise };
}

export async function fetchEntries(): Promise<Entry[]> {
  const { data, error } = await supabase.from(TABLE).select('id,kind,area,title,status,likelihood,detail,signal').order('created_at').limit(1000);
  if (error) throw new Error(error.message);
  return (data ?? []) as Entry[];
}

export async function saveEntry(draft: EntryDraft, id?: string): Promise<void> {
  const q = id ? supabase.from(TABLE).update(draft).eq('id', id) : supabase.from(TABLE).insert(draft);
  const { error } = await q.select('id').single();
  if (error) throw new Error(error.message);
}

export async function deleteEntry(id: string): Promise<void> {
  const { error } = await supabase.from(TABLE).delete().eq('id', id).select('id').single();
  if (error) throw new Error(error.message);
}
