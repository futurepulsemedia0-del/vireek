import { supabase } from '@/lib/supabase';
import { parseAccountEconomics, type AccountEconomicsReport } from '@/lib/accountUnitEconomics';

export class AccountEconomicsError extends Error {
  constructor(message: string, readonly forbidden = false) {
    super(message);
  }
}

/** RPCs re-check is_vireek_staff(auth.uid()) in the database; `month` is "YYYY-MM". */
export async function fetchAccountEconomics(month: string): Promise<AccountEconomicsReport> {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new AccountEconomicsError('Invalid month.');
  const { data, error } = await supabase.rpc('staff_account_unit_economics', { p_month: `${month}-01` });
  if (error) throw new AccountEconomicsError(error.message, error.code === '42501');
  const parsed = parseAccountEconomics(data);
  if (!parsed) throw new AccountEconomicsError('Unexpected response from the unit-economics report.');
  return parsed;
}

/** `pct` null clears the threshold. Returns the stored value. */
export async function saveMinGrossMarginPct(pct: number | null): Promise<number | null> {
  if (pct !== null && (!Number.isFinite(pct) || pct < 0 || pct > 100)) throw new AccountEconomicsError('The threshold must be between 0 and 100.');
  const { data, error } = await supabase.rpc('staff_set_min_gross_margin_pct', { p_pct: pct });
  if (error) throw new AccountEconomicsError(error.message, error.code === '42501');
  return data === null || data === undefined ? null : Number(data);
}
