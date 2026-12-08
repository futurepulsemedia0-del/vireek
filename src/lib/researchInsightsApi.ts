// Supabase access for the user-research repository and recruiting consents. Every function throws an Error with a
// message that is safe to show. All of it is staff-only and enforced server-side (RLS + is_vireek_staff in every
// RPC); the UI gate (StaffRoute) is convenience. Rules live in
// supabase/migrations/20290312000102_research_insights.sql (+ 20290312000103 for the consent list).
import { supabase } from '@/lib/supabase';
import {
  describeResearchError, toConsent, toInsight, toRecruitable,
  type ConsentPayload, type InsightPayload, type Recruitable, type ResearchConsent, type ResearchInsight, type ResearchScope,
} from '@/lib/researchInsights';

interface DbError { message?: string; code?: string }

function fail(error: DbError | null | undefined, fallback: string): never {
  throw new Error(describeResearchError(error, fallback));
}

/** The repository is small by design (hundreds of rows), so it is loaded once and filtered in the browser. */
const INSIGHT_LIMIT = 1000;

export async function listInsights(): Promise<ResearchInsight[]> {
  const { data, error } = await supabase.from('research_insights').select('*').order('created_at', { ascending: false }).limit(INSIGHT_LIMIT);
  if (error) fail(error, 'Could not load insights.');
  return ((data ?? []) as Record<string, unknown>[]).map(toInsight);
}

export async function createInsight(p: InsightPayload): Promise<void> {
  const { error } = await supabase.from('research_insights').insert(p).select('id').single();
  if (error) fail(error, 'Could not save the insight.');
}

export async function updateInsight(id: string, p: InsightPayload): Promise<void> {
  const { error } = await supabase.from('research_insights').update(p).eq('id', id).select('id').single();
  if (error) fail(error, 'Could not save the changes.');
}

/** Used for withdrawal requests. The audit trail keeps only that a row was deleted, never its content. */
export async function deleteInsight(id: string): Promise<void> {
  const { error } = await supabase.from('research_insights').delete().eq('id', id);
  if (error) fail(error, 'Could not delete the insight.');
}

export async function listConsents(): Promise<ResearchConsent[]> {
  const { data, error } = await supabase.rpc('staff_list_research_consents');
  if (error) fail(error, 'Could not load recruiting consents.');
  return ((data ?? []) as Record<string, unknown>[]).map(toConsent);
}

export async function createConsent(p: ConsentPayload): Promise<void> {
  const { error } = await supabase.from('research_recruit_consents').insert(p).select('id').single();
  if (error) fail(error, 'Could not record the consent.');
}

/** The account is immutable, so it is never part of an update. */
export async function updateConsent(id: string, p: Omit<ConsentPayload, 'tenant_id'>): Promise<void> {
  const { error } = await supabase.from('research_recruit_consents').update(p).eq('id', id).select('id').single();
  if (error) fail(error, 'Could not save the changes.');
}

export async function deleteConsent(id: string): Promise<void> {
  const { error } = await supabase.from('research_recruit_consents').delete().eq('id', id);
  if (error) fail(error, 'Could not delete the consent record.');
}

/** Accounts that granted contact for this scope, least recently contacted first. */
export async function listRecruitable(scope: ResearchScope): Promise<Recruitable[]> {
  const { data, error } = await supabase.rpc('staff_list_research_recruitable', { p_scope: scope });
  if (error) fail(error, 'Could not load the recruiting list.');
  return ((data ?? []) as Record<string, unknown>[]).map(toRecruitable);
}
