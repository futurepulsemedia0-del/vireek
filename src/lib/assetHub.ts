import { supabase } from '@/lib/supabase';

export interface Truck { id: string; name: string; assigned_technician_id: string | null }
export interface Part { id: string; name: string; part_number: string | null; reorder_point: number; reorder_quantity: number }
export interface Stock { part_id: string; location_id: string; quantity_on_hand: number; quantity_reserved: number }
export interface HubJob { id: string; service_type: string | null; customer_name: string; assigned_technician_id: string | null }
export interface Need { job_id: string; part_id: string; quantity_required: number }
export interface Move { id: string; created_at: string; part_id: string; location_id: string; transaction_type: string; quantity_delta: number }
export const PAGE = 1000;
export const LEDGER_PAGE = 50;

/** Shared demand: two jobs can never claim the same unit. */
export function fitJobs(truck: Truck, jobs: HubJob[], needs: Need[], stock: Stock[]) {
  const left = new Map(stock.filter((s) => s.location_id === truck.id)
    .map((s) => [s.part_id, s.quantity_on_hand - s.quantity_reserved]));
  return jobs
    .filter((j) => truck.assigned_technician_id && j.assigned_technician_id === truck.assigned_technician_id)
    .map((job) => {
      const missing = needs.filter((n) => n.job_id === job.id).filter((n) => {
        const have = left.get(n.part_id) ?? 0;
        left.set(n.part_id, Math.max(0, have - n.quantity_required));
        return have < n.quantity_required;
      });
      return { job, missing };
    });
}

export async function loadHub(now = new Date()) {
  const from = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const to = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 2);
  const [t, p, s, j] = await Promise.all([
    supabase.from('inventory_locations').select('id,name,assigned_technician_id').eq('location_type', 'truck').eq('active', true).order('name'),
    supabase.from('inventory_parts').select('id,name,part_number,reorder_point,reorder_quantity').eq('active', true).limit(PAGE),
    supabase.from('inventory_stock_levels').select('part_id,location_id,quantity_on_hand,quantity_reserved').limit(PAGE),
    supabase.from('jobs').select('id,service_type,customer_name,assigned_technician_id')
      .gte('scheduled_datetime', from.toISOString()).lt('scheduled_datetime', to.toISOString()).limit(PAGE),
  ]);
  const error = t.error ?? p.error ?? s.error ?? j.error;
  if (error) throw error;
  const jobs = (j.data ?? []) as HubJob[];
  const n = jobs.length
    ? await supabase.from('job_parts_required').select('job_id,part_id,quantity_required').eq('status', 'needed').in('job_id', jobs.map((x) => x.id))
    : { data: [], error: null };
  if (n.error) throw n.error;
  return {
    trucks: (t.data ?? []) as Truck[], parts: (p.data ?? []) as Part[], stock: (s.data ?? []) as Stock[],
    jobs, needs: (n.data ?? []) as Need[],
    truncated: [p, s, j].some((r) => (r.data?.length ?? 0) >= PAGE),
  };
}

export async function loadLedger(type: string, page: number): Promise<Move[]> {
  let q = supabase.from('inventory_transactions')
    .select('id,created_at,part_id,location_id,transaction_type,quantity_delta')
    .order('created_at', { ascending: false }).range(page * LEDGER_PAGE, (page + 1) * LEDGER_PAGE - 1);
  if (type) q = q.eq('transaction_type', type);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as Move[];
}
