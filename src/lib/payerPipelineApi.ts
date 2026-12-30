// Network layer for the claims pipeline. Every read and write is re-checked in Postgres.
import { supabase } from '@/lib/supabase';
import { payerErrorMessage } from '@/lib/payerClaims';
import type { DenialReason, DocKey, PayerCategory, PipelineClaim } from '@/lib/payerPipeline';

async function rpc<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw new Error(payerErrorMessage(error));
  return data as T;
}

export const fetchPipeline = async () => (await rpc<PipelineClaim[] | null>('get_payer_claim_pipeline')) ?? [];

export const saveFollowup = (claimId: string, v: { requested: number | null; paid: number | null; due: string | null; reason: DenialReason | null; disputed: boolean }) =>
  rpc<void>('set_claim_followup', { p_claim_id: claimId, p_requested_cents: v.requested, p_paid_cents: v.paid, p_due_date: v.due, p_denial_reason: v.reason, p_disputed: v.disputed });

export const savePayerTerms = (payerId: string, category: PayerCategory, docs: DocKey[], windowDays: number | null) =>
  rpc<void>('set_payer_terms', { p_payer_id: payerId, p_category: category, p_required_docs: docs, p_filing_window_days: windowDays });

export async function fetchPayerTerms() {
  const { data, error } = await supabase.from('payers').select('id, name, category, required_docs, filing_window_days').order('name').limit(200);
  if (error) throw new Error(payerErrorMessage(error));
  return (data ?? []) as { id: string; name: string; category: PayerCategory; required_docs: DocKey[]; filing_window_days: number | null }[];
}

export const saveAppealDraft = (claimId: string, draft: string) => rpc<void>('save_appeal_draft', { p_claim_id: claimId, p_draft: draft });
export const markAppealSubmitted = (claimId: string) => rpc<string>('mark_appeal_submitted', { p_claim_id: claimId });

export async function draftAppeal(claimId: string, language: string): Promise<string> {
  const { data, error } = await supabase.functions.invoke('payer-appeal-draft', { body: { claim_id: claimId, language } });
  if (error || typeof data?.draft !== 'string') throw new Error('draft_unavailable');
  return data.draft;
}

export interface AmountBenchmark {
  opted_in: boolean;
  rows: { job_type: string; mine_cents: number; network_cents: number | null }[];
}
export const fetchBenchmark = () => rpc<AmountBenchmark>('get_payer_amount_benchmark');
export const setBenchmarkOptIn = (on: boolean) => rpc<boolean>('set_payer_benchmark_optin', { p_on: on });
