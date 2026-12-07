/**
 * Cap table — data access. Allowlisted staff only: every table policy requires cap_table_can_access()
 * (is_vireek_staff AND a row in cap_table_access); the route is also wrapped in <StaffRoute>.
 * No account scoping: this is Vireek-internal data, not tenant data (no accountOwnerId on purpose).
 * Nothing here deletes: instruments are cancelled, holders are set inactive (the database has no DELETE).
 */
import { supabase } from '@/lib/supabase';
import type { CapHolder, CapInstrument, HolderStatus, InstrumentPayload } from '@/lib/capTable';

export type CapTableErrorCode = 'forbidden' | 'invalid' | 'unknown';

export class CapTableApiError extends Error {
  constructor(public readonly code: CapTableErrorCode) {
    super(code);
    this.name = 'CapTableApiError';
  }
}

interface PgError { code?: string }

const toError = (e: PgError): CapTableApiError =>
  new CapTableApiError(e.code === '42501' ? 'forbidden' : e.code === '23514' || e.code === '22023' || e.code === '23505' || e.code === '23503' ? 'invalid' : 'unknown');

const HOLDER_COLUMNS = 'id, holder_key, display_name, holder_kind, status, note';
const INSTRUMENT_COLUMNS =
  'id, holder_id, kind, quantity, exercised_quantity, strike_price, currency, issued_on, vest_start_on, cliff_months, vest_months, vest_every_months, status, approved_on, approval_ref, note';

export interface CapTableData {
  holders: CapHolder[];
  instruments: CapInstrument[];
  optionPoolReserved: number;
}

/** Records the page view and proves access: raises `forbidden` (42501) when the caller is not allowlisted. */
export async function enterCapTable(): Promise<void> {
  const { error } = await supabase.rpc('cap_table_log_view');
  if (error) throw toError(error);
}

export async function fetchCapTable(): Promise<CapTableData> {
  const [h, i, s] = await Promise.all([
    supabase.from('cap_holders').select(HOLDER_COLUMNS).order('display_name').limit(1000),
    supabase.from('cap_instruments').select(INSTRUMENT_COLUMNS).order('issued_on', { ascending: false }).limit(5000),
    supabase.from('cap_settings').select('option_pool_reserved').limit(1),
  ]);
  const failed = h.error ?? i.error ?? s.error;
  if (failed) throw toError(failed);
  return {
    holders: (h.data as unknown as CapHolder[]) ?? [],
    // PostgREST may return bigint/numeric as strings in some configurations: normalise to numbers.
    instruments: ((i.data as unknown as CapInstrument[]) ?? []).map((x) => ({
      ...x,
      quantity: Number(x.quantity),
      exercised_quantity: Number(x.exercised_quantity),
      strike_price: x.strike_price === null ? null : Number(x.strike_price),
    })),
    optionPoolReserved: Number((s.data as Array<{ option_pool_reserved: number | string }> | null)?.[0]?.option_pool_reserved ?? 0),
  };
}

export async function createHolder(input: { holder_key: string; display_name: string; holder_kind: CapHolder['holder_kind']; note: string | null }): Promise<void> {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user?.id) throw new CapTableApiError('forbidden');
  const { error } = await supabase.from('cap_holders').insert({ ...input, created_by: auth.user.id });
  if (error) throw toError(error);
}

async function patch(table: 'cap_holders' | 'cap_instruments', id: string, values: Record<string, unknown>): Promise<void> {
  const { data, error } = await supabase.from(table).update(values).eq('id', id).select('id');
  if (error) throw toError(error);
  // RLS filters rows silently: zero rows updated means "not allowed or gone".
  if (!data || data.length === 0) throw new CapTableApiError('forbidden');
}

export const setHolderStatus = (id: string, status: HolderStatus): Promise<void> => patch('cap_holders', id, { status });

export async function createInstrument(payload: InstrumentPayload): Promise<void> {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user?.id) throw new CapTableApiError('forbidden');
  const { error } = await supabase.from('cap_instruments').insert({ ...payload, created_by: auth.user.id });
  if (error) throw toError(error);
}

/** Cancelling is the only way to take an instrument out of the table; economic columns are immutable. */
export const cancelInstrument = (id: string): Promise<void> => patch('cap_instruments', id, { status: 'cancelled' });

/** Records an exercise. The database only lets the figure go up and keeps it within the quantity. */
export const setExercised = (id: string, exercisedQuantity: number): Promise<void> => patch('cap_instruments', id, { exercised_quantity: exercisedQuantity });

export async function savePoolReserved(value: number): Promise<void> {
  const { data, error } = await supabase.from('cap_settings').update({ option_pool_reserved: value }).eq('id', true).select('id');
  if (error) throw toError(error);
  if (!data || data.length === 0) throw new CapTableApiError('forbidden');
}
