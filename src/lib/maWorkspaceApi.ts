/** Data access for /dashboard/ma-workspace. RLS is the gate; queries are also scoped to the account owner. */
import { supabase } from '@/lib/supabase';
import { DD_CATEGORIES, type DdCategory, type DdItem, type DdStatus, type RedFlag, type Source, type Target } from '@/lib/maWorkspace';

const COLUMNS = 'id, name, stage, source, owner_label, ask_cents, revenue_cents, ebitda_cents, multiple, adjustments_cents, competitor_overlap, acquisition_id';
type Row = {
  id: string; name: string; stage: number; source: Source; owner_label: string | null; ask_cents: number | null;
  revenue_cents: number | null; ebitda_cents: number | null; multiple: number | string; adjustments_cents: number;
  competitor_overlap: boolean; acquisition_id: string | null;
};
const num = (v: number | string | null): number | null => (v === null ? null : Number(v));
const toTarget = (r: Row): Target => ({
  id: r.id, name: r.name, stage: r.stage, source: r.source, ownerLabel: r.owner_label,
  askCents: num(r.ask_cents), revenueCents: num(r.revenue_cents), ebitdaCents: num(r.ebitda_cents),
  multiple: Number(r.multiple), adjustmentsCents: Number(r.adjustments_cents),
  competitorOverlap: r.competitor_overlap, acquisitionId: r.acquisition_id,
});
const check = (error: unknown) => { if (error) throw error; };

export async function fetchTargets(ownerId: string): Promise<Target[]> {
  const { data, error } = await supabase.from('ma_targets').select(COLUMNS).eq('user_id', ownerId).order('created_at', { ascending: false }).limit(500);
  check(error);
  return ((data ?? []) as Row[]).map(toTarget);
}

export interface NewTarget { name: string; source: Source; ownerLabel: string | null; askCents: number | null; revenueCents: number | null; ebitdaCents: number | null; competitorOverlap: boolean }
export async function createTarget(t: NewTarget): Promise<void> {
  const { error } = await supabase.from('ma_targets').insert({
    name: t.name.trim(), source: t.source, owner_label: t.ownerLabel, ask_cents: t.askCents,
    revenue_cents: t.revenueCents, ebitda_cents: t.ebitdaCents, competitor_overlap: t.competitorOverlap,
  });
  check(error);
}

export async function updateTarget(
  id: string, ownerId: string,
  patch: Partial<{ stage: number; multiple: number; adjustments_cents: number; ebitda_cents: number | null; revenue_cents: number | null }>,
): Promise<void> {
  const { data, error } = await supabase.from('ma_targets').update(patch).eq('id', id).eq('user_id', ownerId).select('id');
  check(error);
  if (!data?.length) throw new Error('acq_not_found');
}

export async function deleteTarget(id: string, ownerId: string): Promise<void> {
  const { error } = await supabase.from('ma_targets').delete().eq('id', id).eq('user_id', ownerId);
  check(error);
}

export async function closeTarget(id: string, closeDate: string): Promise<string> {
  const { data, error } = await supabase.rpc('ma_close_target', { p_target: id, p_close_date: closeDate });
  check(error);
  return data as string;
}

export async function fetchDiligence(targetId: string, ownerId: string): Promise<{ items: DdItem[]; flags: RedFlag[] }> {
  const [items, flags] = await Promise.all([
    supabase.from('ma_dd_items').select('category, item_no, status').eq('target_id', targetId).eq('user_id', ownerId).limit(200),
    supabase.from('ma_red_flags').select('id, body, resolved').eq('target_id', targetId).eq('user_id', ownerId).order('created_at', { ascending: true }).limit(200),
  ]);
  check(items.error); check(flags.error);
  const rows = (items.data ?? []) as { category: DdCategory; item_no: number; status: DdStatus }[];
  return {
    items: rows.map((r) => ({ category: r.category, itemNo: r.item_no, status: r.status }))
      .sort((a, b) => DD_CATEGORIES.indexOf(a.category) - DD_CATEGORIES.indexOf(b.category) || a.itemNo - b.itemNo),
    flags: (flags.data ?? []) as RedFlag[],
  };
}

export async function setDdStatus(targetId: string, ownerId: string, item: DdItem, status: DdStatus): Promise<void> {
  const { error } = await supabase.from('ma_dd_items').update({ status, updated_at: new Date().toISOString() })
    .eq('target_id', targetId).eq('user_id', ownerId).eq('category', item.category).eq('item_no', item.itemNo);
  check(error);
}
export async function addFlag(targetId: string, body: string): Promise<void> {
  const { error } = await supabase.from('ma_red_flags').insert({ target_id: targetId, body: body.trim() });
  check(error);
}
export async function setFlagResolved(id: string, ownerId: string, resolved: boolean): Promise<void> {
  const { error } = await supabase.from('ma_red_flags').update({ resolved }).eq('id', id).eq('user_id', ownerId);
  check(error);
}

export async function fetchWorkstreamTotals(ownerId: string): Promise<{ kind: string; done: number; total: number }[]> {
  const { data, error } = await supabase.from('acquisition_workstreams').select('kind, status').eq('user_id', ownerId).limit(2000);
  check(error);
  const map = new Map<string, { done: number; total: number }>();
  for (const w of (data ?? []) as { kind: string; status: string }[]) {
    if (w.status === 'skipped') continue;
    const m = map.get(w.kind) ?? { done: 0, total: 0 };
    m.total += 1;
    if (w.status === 'done') m.done += 1;
    map.set(w.kind, m);
  }
  return [...map].map(([kind, v]) => ({ kind, ...v }));
}
