import { supabase } from '@/lib/supabase';

/**
 * Read-only approval status for /staff/price-book. Reuses the existing pricing change-control RPC
 * (supabase/migrations/20290307000000_pricing_changes.sql); it re-checks is_vireek_staff() and writes a staff audit row.
 * Nothing here can propose, approve or record a change: that stays in the existing workflow (docs/pricing/change-control.md).
 */
export interface PricingChangeRow {
  change_ref: string;
  kind: string;
  title: string;
  status: string;
  grandfathering: string;
  notice_required: boolean;
  counsel_review: string;
  effective_date: string;
  requested_by_email: string | null;
  approved_by_email: string | null;
  approved_at: string | null;
}

export async function fetchPricingChanges(): Promise<PricingChangeRow[]> {
  const { data, error } = await supabase.rpc('staff_pricing_changes_list', { p_limit: 200, p_status: null });
  if (error) throw new Error(error.message);
  return (Array.isArray(data) ? data : []).flatMap((r) => {
    const o = r as Record<string, unknown>;
    return typeof o.change_ref === 'string' && typeof o.status === 'string'
      ? [{
          change_ref: o.change_ref, kind: String(o.kind ?? ''), title: String(o.title ?? ''), status: o.status, grandfathering: String(o.grandfathering ?? ''),
          notice_required: o.notice_required === true, counsel_review: String(o.counsel_review ?? ''), effective_date: String(o.effective_date ?? ''),
          requested_by_email: typeof o.requested_by_email === 'string' ? o.requested_by_email : null,
          approved_by_email: typeof o.approved_by_email === 'string' ? o.approved_by_email : null,
          approved_at: typeof o.approved_at === 'string' ? o.approved_at : null,
        }]
      : [];
  });
}
