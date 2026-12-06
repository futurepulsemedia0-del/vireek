// Data access for /staff/renewals. Staff-only: the RPC re-checks is_vireek_staff() server-side and
// non-staff callers get error 42501. The UI gate (StaffRoute) is convenience, not the control.
import { supabase } from '@/lib/supabase';
import { toRenewalRow, type RenewalRow } from '@/lib/renewalForecast';

export async function fetchRenewalRows(): Promise<RenewalRow[]> {
  const { data, error } = await supabase.rpc('staff_renewal_forecast');
  if (error) {
    if (error.code === '42501') throw new Error('Staff access is required to view renewals.');
    throw new Error('Could not load renewals.');
  }
  return ((data ?? []) as Record<string, unknown>[])
    .map(toRenewalRow)
    .filter((r): r is RenewalRow => r !== null);
}
