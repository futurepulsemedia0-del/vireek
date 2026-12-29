import { supabase } from '@/lib/supabase';
import { fetchCompletionReport, fetchSops } from '@/lib/sop';
import { fetchRules, fetchCanReview, reviewRule } from '@/lib/knowledgeCaptureApi';

export interface OrgKnowledgeData {
  pb: { assigned: number; completed: number; id: string; i: number; title: string; category: string; summary: string; ver: number; age: number; safety: boolean; draft: boolean; conflict: null }[];
  caps: { id: string; title: string; summary: string; safety: boolean; done: null }[];
  decs: { title: string; why: string; age: number }[];
  pr: { title: string; type: string; on: boolean }[];
  exps: { id: string; name: string; days: number; done: boolean }[];
  canReview: boolean;
}

export const EMPTY_DATA: OrgKnowledgeData = { pb: [], caps: [], decs: [], pr: [], exps: [], canReview: false };

const days = (from: string, to?: string | null) =>
  Math.max(0, Math.floor(((to ? Date.parse(to) : Date.now()) - Date.parse(from)) / 86_400_000));

export async function loadOrgKnowledge(accountOwnerId: string): Promise<OrgKnowledgeData> {
  const [sops, rules, canReview, decs, con, exps] = await Promise.all([
    fetchSops(accountOwnerId),
    fetchRules(),
    fetchCanReview(),
    supabase.from('business_decisions').select('title,reasoning,created_at').order('created_at', { ascending: false }).limit(100),
    supabase.from('constitution_articles').select('title,rule_type,enabled').order('created_at'),
    supabase.from('outcome_experiments').select('id,name,status,created_at,stopped_at').order('created_at', { ascending: false }),
  ]);
  const report = await fetchCompletionReport(null).catch(() => []);
  const error = decs.error ?? con.error ?? exps.error;
  if (error) throw error;

  return {
    pb: sops.filter((s) => s.status !== 'archived').map((s, i) => ({
      id: s.id, i, title: s.title,
      assigned: report.filter((r) => r.sop_id === s.id).length,
      completed: report.filter((r) => r.sop_id === s.id && r.acknowledged_at && (!r.quiz_required || r.quiz_passed)).length, category: s.category ?? '—', summary: s.summary ?? '',
      ver: s.published_version ?? 0, age: days(s.updated_at), conflict: null,
      safety: /safety|ایمنی/i.test(s.category ?? ''), draft: s.status === 'draft',
    })),
    caps: rules.filter((r) => r.status === 'candidate' || r.status === 'in_review')
      .map((r) => ({ id: r.id, title: r.title, summary: r.recommended_action, safety: false, done: null })),
    decs: (decs.data ?? []).map((d) => ({ title: String(d.title), why: String(d.reasoning ?? ''), age: days(d.created_at) })),
    pr: (con.data ?? []).map((c) => ({ title: String(c.title), type: String(c.rule_type), on: Boolean(c.enabled) })),
    exps: (exps.data ?? []).map((e) => ({
      id: String(e.id), name: String(e.name), days: days(e.created_at, e.stopped_at), done: Boolean(e.stopped_at),
    })),
    canReview: Boolean(canReview),
  };
}

export async function reviewCapture(ruleId: string, approve: boolean): Promise<void> {
  const rule = (await fetchRules()).find((r) => r.id === ruleId);
  if (rule?.status === 'candidate') await reviewRule(ruleId, 'start_review');
  await reviewRule(ruleId, approve ? 'approve' : 'reject', approve ? undefined : 'Dismissed from Org Knowledge');
}
