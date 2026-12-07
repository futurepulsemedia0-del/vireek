/**
 * Staff view of Vireek's own sales pipeline: data access. One read-only RPC; access is enforced in the database
 * (staff_sales_pipeline raises 42501 for non-staff and for non-staff-owned accounts). The route is also in <StaffRoute>.
 */
import { supabase } from '@/lib/supabase';
import { parseStaffPipeline, type StaffPipelineSnapshot } from '@/lib/salesPipelineStaff';

export type StaffPipelineErrorCode = 'forbidden' | 'unknown';

export class StaffPipelineApiError extends Error {
  constructor(public readonly code: StaffPipelineErrorCode) {
    super(code);
    this.name = 'StaffPipelineApiError';
  }
}

export async function fetchStaffPipeline(accountId: string | null): Promise<StaffPipelineSnapshot> {
  const { data, error } = await supabase.rpc('staff_sales_pipeline', { p_account: accountId });
  if (error) throw new StaffPipelineApiError(error.code === '42501' ? 'forbidden' : 'unknown');
  return parseStaffPipeline(data);
}
