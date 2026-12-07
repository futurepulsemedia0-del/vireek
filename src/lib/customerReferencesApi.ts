/**
 * Customer references: data access. Staff only: access is enforced by RLS (is_vireek_staff) on customer_references
 * (supabase/migrations/20290315000000_customer_references.sql); the route is also wrapped in <StaffRoute>.
 * account_owner_id names the customer a row is about. It never grants that customer access to the row.
 */
import { supabase } from '@/lib/supabase';
import { parseReferences, revokePayload, type CustomerReference, type ReferencePayload } from '@/lib/customerReferences';

export type ReferenceErrorCode = 'forbidden' | 'invalid' | 'locked' | 'unknown';

export class ReferenceApiError extends Error {
  constructor(public readonly code: ReferenceErrorCode) {
    super(code);
    this.name = 'ReferenceApiError';
  }
}

interface PgError { code?: string; message?: string }

/** 42501 = RLS / privilege; 23514, 22023, 23503, 22P02 = rejected input; the guard messages below mean "record is locked". */
const LOCK_MESSAGES = ['granted_terms_locked', 'granted_can_only_be_revoked', 'revoked_is_final', 'account_immutable'];

const toError = (e: PgError): ReferenceApiError => {
  if (e.code === '42501') return new ReferenceApiError('forbidden');
  if (LOCK_MESSAGES.some((m) => e.message?.includes(m))) return new ReferenceApiError('locked');
  if (e.code === '23514' || e.code === '22023' || e.code === '23503' || e.code === '22P02') return new ReferenceApiError('invalid');
  return new ReferenceApiError('unknown');
};

const COLUMNS =
  'id, account_owner_id, public_name, contact_name, contact_role, contact_email, status, scopes, consent_on, consent_evidence_ref, approved_by, expires_on, revoked_on, case_study_slug, notes, created_at, updated_at';

export async function fetchReferences(limit = 500): Promise<CustomerReference[]> {
  const { data, error } = await supabase
    .from('customer_references')
    .select(COLUMNS)
    .order('created_at', { ascending: false })
    .limit(Math.min(Math.max(limit, 1), 1000));
  if (error) throw toError(error);
  return parseReferences(data);
}

export async function createReference(payload: ReferencePayload): Promise<void> {
  const { error } = await supabase.from('customer_references').insert(payload);
  if (error) throw toError(error);
}

export async function updateReference(id: string, changes: Partial<ReferencePayload>): Promise<void> {
  const { data, error } = await supabase.from('customer_references').update(changes).eq('id', id).select('id');
  if (error) throw toError(error);
  // RLS filters rows silently: zero rows updated means "not allowed or gone".
  if (!data || data.length === 0) throw new ReferenceApiError('forbidden');
}

export async function revokeReference(id: string, today: string): Promise<void> {
  await updateReference(id, revokePayload(today));
}

export async function deleteReference(id: string): Promise<void> {
  const { data, error } = await supabase.from('customer_references').delete().eq('id', id).select('id');
  if (error) throw toError(error);
  // The DELETE policy only matches requested / declined rows, so a granted or revoked row comes back as zero rows.
  if (!data || data.length === 0) throw new ReferenceApiError('locked');
}

export interface AccountOption {
  id: string;
  label: string;
}

/** Customer accounts for the picker, from the existing staff-only RPC (latest accounts first, capped by the RPC). */
export async function fetchAccountOptions(limit = 500): Promise<AccountOption[]> {
  const { data, error } = await supabase.rpc('staff_customer_health', { p_limit: Math.min(Math.max(limit, 1), 500) });
  if (error) throw toError(error);
  const rows = (Array.isArray(data) ? data : []) as Array<{ account_id?: unknown; email?: unknown; company_name?: unknown; plan?: unknown }>;
  const out: AccountOption[] = [];
  for (const r of rows) {
    if (typeof r.account_id !== 'string') continue;
    const name = typeof r.company_name === 'string' && r.company_name.trim() ? r.company_name.trim() : typeof r.email === 'string' ? r.email : r.account_id;
    const plan = typeof r.plan === 'string' && r.plan ? ` · ${r.plan}` : '';
    out.push({ id: r.account_id, label: `${name}${plan}` });
  }
  return out.sort((a, b) => a.label.localeCompare(b.label));
}
