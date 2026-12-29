import { supabase, type WarrantyClaim } from '@/lib/supabase';
import { fetchInvitations, fetchTechnicianNames, fetchTemplates } from '@/lib/surveysApi';
import { fetchCallbackCases, type CallbackCase } from '@/lib/callbackRootCause';
import type { SurveyInvitation, SurveyTemplate } from '@/lib/surveys';
import type { CxCase } from '@/lib/customerExperience';

export interface CxData {
  cases: CxCase[]; invitations: SurveyInvitation[]; templates: SurveyTemplate[];
  techNames: Record<string, string>; callbacks: CallbackCase[]; claims: WarrantyClaim[];
  failed: Partial<Record<'cases' | 'invitations' | 'templates' | 'techNames' | 'callbacks' | 'claims', true>>;
}

async function fetchCxCases(ownerId: string): Promise<CxCase[]> {
  const { data, error } = await supabase.from('survey_recovery_cases').select('*')
    .eq('user_id', ownerId).order('created_at', { ascending: false }).limit(500);
  if (error) throw error;
  return (data ?? []) as CxCase[];
}

async function fetchClaims(ownerId: string): Promise<WarrantyClaim[]> {
  const { data, error } = await supabase.from('warranty_claims').select('*')
    .eq('user_id', ownerId).order('created_at', { ascending: false }).limit(200);
  if (error) throw error;
  return (data ?? []) as WarrantyClaim[];
}

/** One failing source must not blank the page; throws only when everything failed. */
export async function fetchCxData(ownerId: string): Promise<CxData> {
  const since = new Date(Date.now() - 190 * 86_400_000).toISOString();
  const failed: CxData['failed'] = {};
  let firstError: unknown;
  const safe = async <T,>(key: keyof CxData['failed'], p: Promise<T>, fallback: T) => {
    try { return await p; } catch (e) { failed[key] = true; firstError ??= e; return fallback; }
  };
  const [cases, invitations, templates, techNames, callbacks, claims] = await Promise.all([
    safe('cases', fetchCxCases(ownerId), []),
    safe('invitations', fetchInvitations(ownerId, since), []),
    safe('templates', fetchTemplates(ownerId), []),
    safe('techNames', fetchTechnicianNames(ownerId), {}),
    safe('callbacks', fetchCallbackCases(), []),
    safe('claims', fetchClaims(ownerId), []),
  ]);
  if (Object.keys(failed).length === 6) throw firstError;
  return { cases, invitations, templates, techNames, callbacks, claims, failed };
}

export type CasePatch = Partial<Pick<CxCase, 'status' | 'resolution_note' | 'assigned_to' | 'cause' | 'review_threat' | 'remedy_cents' | 'remedy_requested_cents'>>;

export class CaseConflictError extends Error {}

/** Optimistic concurrency: the write only lands if nobody changed the row since it was read. */
export async function patchCase(ownerId: string, current: CxCase, patch: CasePatch): Promise<CxCase> {
  const { data, error } = await supabase.from('survey_recovery_cases').update(patch)
    .eq('id', current.id).eq('user_id', ownerId).eq('updated_at', current.updated_at)
    .select('*').maybeSingle();
  if (error) throw error;
  if (!data) throw new CaseConflictError('conflict');
  return data as CxCase;
}
