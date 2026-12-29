import { supabase } from '@/lib/supabase';

export const SMALL_SAMPLE = 150;
export const SHRINK_K = 40;
export const RAMP_DAYS = 30;
export const ANSWER_FLOOR = 0.8;
export const REASONS = ['licensing', 'labor_rate', 'emergency_window', 'permit'] as const;
export type Reason = (typeof REASONS)[number];

export interface CompareInput {
  location_id: string;
  label: string;
  joined_at: string | null;
  calls: number;
  answered: number;
  booked: number;
  decided: number;
}
export interface CompareRow extends CompareInput {
  rate: number | null;
  range: [number, number] | null;
  answerRate: number | null;
  small: boolean;
  ramping: boolean;
  rank: number | null;
}
export type CellState = 'match' | 'override' | 'drift' | 'advisory';
export interface MatrixCell {
  policy_id: string;
  location_id: string;
  local_price_cents: number | null;
  state: CellState;
  reason_code: Reason | null;
}
export interface AuditEntry {
  id: number;
  location_id: string | null;
  action: 'published' | 'undone' | 'reverted' | 'override_kept' | 'royalty_disputed';
  subject: string;
  created_at: string;
}
export interface BranchView {
  location_id: string;
  label: string;
  network_name: string;
  network_rate: number | null;
  royalty: { id: string; period_start: string; period_end: string; gross_revenue_cents: number; royalty_amount_cents: number; status: string }[];
}

export function wilson(k: number, n: number, z = 1.96): [number, number] {
  if (n <= 0) return [0, 0];
  const p = k / n;
  const d = 1 + (z * z) / n;
  const c = p + (z * z) / (2 * n);
  const a = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
  return [Math.max(0, (c - a) / d), Math.min(1, (c + a) / d)];
}

/** Fair ranking: small samples are shrunk toward the network rate; rank 1 needs help most. */
export function rankLocations(input: CompareInput[], now = Date.now()): { rows: CompareRow[]; networkRate: number | null } {
  const base = input.map((l) => ({ ...l, ramping: !!l.joined_at && now - Date.parse(l.joined_at) < RAMP_DAYS * 86_400_000 }));
  const eligible = base.filter((l) => !l.ramping && l.decided > 0);
  const decided = eligible.reduce((s, l) => s + l.decided, 0);
  const networkRate = decided ? eligible.reduce((s, l) => s + l.booked, 0) / decided : null;
  const rows: CompareRow[] = base.map((l) => ({
    ...l,
    rate: l.decided && networkRate !== null ? (l.booked + SHRINK_K * networkRate) / (l.decided + SHRINK_K) : null,
    range: l.decided ? wilson(l.booked, l.decided) : null,
    answerRate: l.calls ? l.answered / l.calls : null,
    small: l.calls < SMALL_SAMPLE,
    rank: null,
  }));
  rows
    .filter((r) => !r.ramping && r.rate !== null)
    .sort((a, b) => (a.rate as number) - (b.rate as number) || a.label.localeCompare(b.label))
    .forEach((r, i) => { r.rank = i + 1; });
  rows.sort((a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity) || a.label.localeCompare(b.label));
  return { rows, networkRate };
}

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw error;
  return data as T;
}

export const fetchCompare = async (groupId: string) =>
  ((await rpc<CompareInput[] | null>('get_franchise_network_compare', { p_group_id: groupId })) ?? []).map((r) => ({
    ...r, calls: Number(r.calls), answered: Number(r.answered), booked: Number(r.booked), decided: Number(r.decided),
  }));
export const fetchMatrix = async (groupId: string) => (await rpc<MatrixCell[] | null>('get_franchise_standards_matrix', { p_group_id: groupId })) ?? [];
export const resolveDrift = (policyId: string, locationId: string, action: 'revert' | 'keep', reason?: Reason) =>
  rpc<void>('franchise_resolve_drift', { p_policy_id: policyId, p_location_id: locationId, p_action: action, p_reason: reason ?? null });
export async function publishPolicy(policyId: string, expectedPriceCents: number) {
  const data = await rpc<{ publish_id: string | null; changed: number }[]>('franchise_publish_policy', { p_policy_id: policyId, p_expected_price_cents: expectedPriceCents });
  return data[0] ?? { publish_id: null, changed: 0 };
}
export const undoPublish = (publishId: string) => rpc<number>('franchise_undo_publish', { p_publish_id: publishId });
export const fetchMyBranch = () => rpc<BranchView | null>('get_my_franchise_branch');
export const disputeRoyalty = (statementId: string) => rpc<void>('franchise_dispute_royalty', { p_statement_id: statementId });
export async function fetchAudit(groupId: string): Promise<AuditEntry[]> {
  const { data, error } = await supabase.from('franchise_network_audit').select('id, location_id, action, subject, created_at')
    .eq('franchise_group_id', groupId).order('created_at', { ascending: false }).limit(20);
  if (error) throw error;
  return (data ?? []) as AuditEntry[];
}
