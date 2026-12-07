// Client API for home-warranty payers on jobs (manual entry + CSV import).
// Schema + RPCs: supabase/migrations/20290312000102_job_payer_claims.sql
// Pure rules: supabase/functions/_shared/payers/payerEngine.ts
// No payer API is called anywhere: data is typed in or imported from a CSV the owner exports.
// The database re-validates every write; this file only talks to it and maps errors.

import { supabase } from '@/lib/supabase';
import type { UserPermissions } from '@/contexts/AuthContext';
import {
  CLAIM_STATUSES,
  CLAIM_STATUS_LABEL,
  IMPORT_FIELDS,
  MAX_CSV_BYTES,
  REJECT_LABEL,
  buildImportRows,
  claimProblem,
  formatCents,
  normalizeAuthNumber,
  parseCsv,
  parseMoneyToCents,
  suggestMapping,
  type ClaimStatus,
  type ColumnMapping,
  type ImportReject,
  type ImportRow,
  type ParsedCsv,
} from '../../supabase/functions/_shared/payers/payerEngine';

export {
  CLAIM_STATUSES,
  CLAIM_STATUS_LABEL,
  IMPORT_FIELDS,
  MAX_CSV_BYTES,
  REJECT_LABEL,
  buildImportRows,
  claimProblem,
  formatCents,
  normalizeAuthNumber,
  parseCsv,
  parseMoneyToCents,
  suggestMapping,
};
export type { ClaimStatus, ColumnMapping, ImportReject, ImportRow, ParsedCsv };

export interface Payer {
  id: string;
  name: string;
  payer_type: 'home_warranty';
  is_active: boolean;
  created_at: string;
}

export interface JobPayerClaim {
  id: string;
  job_id: string;
  payer_id: string;
  authorization_number: string | null;
  approved_amount_cents: number | null;
  claim_status: ClaimStatus;
  notes: string | null;
  source: 'manual' | 'csv';
  updated_at: string;
}

export interface ImportResult {
  created: number;
  updated: number;
  unchanged: number;
  rejected: ImportReject[];
  dry_run: boolean;
}

/** Same gate as the database function can_manage_payer_claims(): owner or can_view_billing. */
export function canManagePayerClaims(isOwner: boolean, permissions: UserPermissions): boolean {
  return isOwner || permissions.can_view_billing === true;
}

export function payerErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : typeof error === 'object' && error && 'message' in error ? String((error as { message: unknown }).message) : '';
  if (raw.startsWith('forbidden')) return "You don't have permission to manage payer claims.";
  if (raw.startsWith('duplicate_name')) return 'A payer with this name already exists.';
  if (raw.startsWith('duplicate_authorization')) return 'This payer already has a claim with that authorization number.';
  if (raw.startsWith('not_found')) return 'That record no longer exists. Refresh and try again.';
  if (raw.startsWith('invalid:')) return raw.slice('invalid:'.length).trim() || 'Some of the values are not valid.';
  return 'Something went wrong. Please try again.';
}

function fail(error: unknown): never {
  throw new Error(payerErrorMessage(error));
}

export async function listPayers(): Promise<Payer[]> {
  const { data, error } = await supabase.from('payers').select('id, name, payer_type, is_active, created_at').order('name', { ascending: true }).limit(200);
  if (error) fail(error);
  return (data ?? []) as Payer[];
}

export async function savePayer(id: string | null, name: string, isActive = true): Promise<Payer> {
  const { data, error } = await supabase.rpc('save_payer', { p_id: id, p_name: name.trim(), p_is_active: isActive });
  if (error) fail(error);
  return data as Payer;
}

export async function getJobPayerClaim(jobId: string): Promise<JobPayerClaim | null> {
  const { data, error } = await supabase
    .from('job_payer_claims')
    .select('id, job_id, payer_id, authorization_number, approved_amount_cents, claim_status, notes, source, updated_at')
    .eq('job_id', jobId)
    .maybeSingle();
  if (error) fail(error);
  return (data as JobPayerClaim | null) ?? null;
}

export interface ClaimInput {
  jobId: string;
  payerId: string;
  authorizationNumber: string;
  approvedAmount: string; // as typed; parsed here
  status: ClaimStatus;
  notes: string;
}

/** Returns a message when the form is not valid, otherwise null. Mirrors the database rules. */
export function validateClaimInput(input: Omit<ClaimInput, 'jobId'>): string | null {
  if (!input.payerId) return 'Choose a payer.';
  const amount = parseMoneyToCents(input.approvedAmount);
  if (amount === undefined) return 'Enter the approved amount like 1250.00.';
  const auth = normalizeAuthNumber(input.authorizationNumber);
  if (input.authorizationNumber.trim() && !auth) return 'The authorization number is too long (60 characters max).';
  return claimProblem({ status: input.status, authorizationNumber: auth, approvedAmountCents: amount });
}

export async function saveJobPayerClaim(input: ClaimInput): Promise<JobPayerClaim> {
  const problem = validateClaimInput(input);
  if (problem) throw new Error(problem);
  const { data, error } = await supabase.rpc('upsert_job_payer_claim', {
    p_job_id: input.jobId,
    p_payer_id: input.payerId,
    p_authorization_number: normalizeAuthNumber(input.authorizationNumber),
    p_approved_amount_cents: parseMoneyToCents(input.approvedAmount) ?? null,
    p_claim_status: input.status,
    p_notes: input.notes.trim() || null,
  });
  if (error) fail(error);
  return data as JobPayerClaim;
}

export async function removeJobPayerClaim(jobId: string): Promise<void> {
  const { error } = await supabase.rpc('remove_job_payer_claim', { p_job_id: jobId });
  if (error) fail(error);
}

export async function importPayerClaims(payerId: string, rows: ImportRow[], dryRun: boolean): Promise<ImportResult> {
  const { data, error } = await supabase.rpc('import_job_payer_claims', { p_payer_id: payerId, p_rows: rows, p_dry_run: dryRun });
  if (error) fail(error);
  return data as ImportResult;
}

export interface ClaimListRow extends JobPayerClaim {
  jobs: { customer_name: string; address: string | null } | null;
  payers: { name: string } | null;
}

export async function listPayerClaims(status: ClaimStatus | ''): Promise<ClaimListRow[]> {
  let q = supabase
    .from('job_payer_claims')
    .select('id, job_id, payer_id, authorization_number, approved_amount_cents, claim_status, notes, source, updated_at, jobs(customer_name, address), payers(name)')
    .order('updated_at', { ascending: false })
    .limit(300);
  if (status) q = q.eq('claim_status', status);
  const { data, error } = await q;
  if (error) fail(error);
  return (data ?? []) as unknown as ClaimListRow[];
}
