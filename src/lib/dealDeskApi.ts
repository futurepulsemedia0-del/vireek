/** Persistence for Deal Desk. Tenancy and permissions are enforced by RLS (20290415000000_deal_desk.sql). */
import { supabase } from '@/lib/supabase';
import type { Category, DdItem, Deal } from '@/lib/dealDesk';

const DEAL_COLS = 'id,name,source,stage,owner_label,ask_cents,ebitda_cents,revenue_cents,multiple,adjustments_cents,competitor_conflict';
const ITEM_COLS = 'id,deal_id,category,template_key,title,status,red_flag';

function ok<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}

export async function fetchDeals(ownerId: string): Promise<Deal[]> {
  const rows = ok(await supabase.from('ma_deals').select(DEAL_COLS).eq('user_id', ownerId).order('created_at', { ascending: false }).limit(500));
  return ((rows ?? []) as unknown as Deal[]).map((d) => ({ ...d, multiple: Number(d.multiple) }));
}
export async function createDeal(ownerId: string, draft: Pick<Deal, 'name' | 'source' | 'owner_label' | 'ask_cents' | 'ebitda_cents' | 'revenue_cents'>) {
  ok(await supabase.from('ma_deals').insert({ ...draft, user_id: ownerId }).select('id').single());
}
/** `.single()` turns a silently filtered (RLS) or vanished row into an error. */
export async function updateDeal(ownerId: string, id: string, patch: Partial<Omit<Deal, 'id'>>) {
  ok(await supabase.from('ma_deals').update(patch).eq('id', id).eq('user_id', ownerId).select('id').single());
}
export async function deleteDeal(ownerId: string, id: string) {
  ok(await supabase.from('ma_deals').delete().eq('id', id).eq('user_id', ownerId).select('id').single());
}
export async function fetchItems(ownerId: string, dealId: string): Promise<DdItem[]> {
  const rows = ok(await supabase.from('ma_dd_items').select(ITEM_COLS).eq('user_id', ownerId).eq('deal_id', dealId).order('created_at').order('id').limit(500));
  return (rows ?? []) as unknown as DdItem[];
}
export async function addItem(ownerId: string, dealId: string, category: Category, title: string) {
  ok(await supabase.from('ma_dd_items').insert({ user_id: ownerId, deal_id: dealId, category, title }).select('id').single());
}
export async function updateItem(ownerId: string, id: string, patch: Partial<Pick<DdItem, 'status' | 'red_flag'>>) {
  ok(await supabase.from('ma_dd_items').update(patch).eq('id', id).eq('user_id', ownerId).select('id').single());
}

/** Integration tasks of every acquisition in this account, for the per-workstream bars. */
export async function fetchWorkstreamKinds(ownerId: string) {
  const rows = ok(await supabase.from('acquisition_workstreams').select('kind,status').eq('user_id', ownerId).limit(2000));
  return (rows ?? []) as unknown as { kind: string; status: string }[];
}
