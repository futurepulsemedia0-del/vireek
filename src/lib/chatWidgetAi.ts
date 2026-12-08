/**
 * Website Chat Widget — AI answer modes (pure domain logic + typed API, no React).
 * Server-side counterpart: supabase/functions/_shared/chat-widget-ai (keep LIMITS in sync).
 */

import { supabase } from '@/lib/supabase';

export const ANSWER_MODES = ['human_support', 'rule_based', 'llm_direct', 'rag', 'hitl'] as const;
export type AnswerMode = (typeof ANSWER_MODES)[number];

export const AI_LIMITS = { brief: 1500, rules: 30, keywordsPerRule: 12, keywordLength: 60, ruleAnswer: 600, dailyCapMax: 5000 } as const;

export interface ChatRule {
  id: string;
  keywords: string[];
  answer: string;
}

export interface AiSettings {
  answer_mode: AnswerMode;
  brief: string;
  rules: ChatRule[];
  daily_cap: number;
}

export interface AiModeInfo {
  mode: AnswerMode;
  label: string;
  summary: string;
  needs: string;
  usesModel: boolean;
}

export const MODE_INFO: AiModeInfo[] = [
  { mode: 'human_support', label: 'Human only', summary: 'Visitors leave a message and your team replies. No AI.', needs: 'Nothing.', usesModel: false },
  { mode: 'rule_based', label: 'Rules only', summary: 'Fixed answers to questions you define (hours, service area). No AI, no cost. Anything else goes to your team.', needs: 'At least one rule.', usesModel: false },
  { mode: 'llm_direct', label: 'AI from your brief', summary: 'An AI answers using only the business brief you write below. Rules still run first.', needs: 'A business brief.', usesModel: true },
  { mode: 'rag', label: 'AI from your knowledge base', summary: 'An AI answers only from your published knowledge articles. If nothing matches, your team answers instead of the AI guessing.', needs: 'Published knowledge articles.', usesModel: true },
  { mode: 'hitl', label: 'AI draft, human approves', summary: 'An AI drafts each reply and your team approves, edits or rejects it before the visitor sees anything.', needs: 'Someone watching the review queue.', usesModel: true },
];

export const DEFAULT_AI_SETTINGS: AiSettings = { answer_mode: 'human_support', brief: '', rules: [], daily_cap: 200 };

export type AiErrors = Partial<Record<'brief' | 'rules' | 'daily_cap' | 'answer_mode', string>>;

export function isAnswerMode(v: unknown): v is AnswerMode {
  return typeof v === 'string' && (ANSWER_MODES as readonly string[]).includes(v);
}

export function parseKeywords(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.split(/[,\n;،؛]+/)) {
    const k = raw.trim();
    if (k && !out.includes(k)) out.push(k);
  }
  return out.slice(0, AI_LIMITS.keywordsPerRule);
}

export function normalizeAiSettings(row: Partial<AiSettings> | null | undefined): AiSettings {
  if (!row) return { ...DEFAULT_AI_SETTINGS, rules: [] };
  const rules = Array.isArray(row.rules)
    ? row.rules
        .filter((r): r is ChatRule => !!r && typeof r === 'object' && Array.isArray((r as ChatRule).keywords) && typeof (r as ChatRule).answer === 'string')
        .map((r, i) => ({ id: typeof r.id === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(r.id) ? r.id : `r${i + 1}`, keywords: r.keywords.filter((k) => typeof k === 'string'), answer: r.answer }))
    : [];
  return {
    answer_mode: isAnswerMode(row.answer_mode) ? row.answer_mode : 'human_support',
    brief: typeof row.brief === 'string' ? row.brief : '',
    rules,
    daily_cap: typeof row.daily_cap === 'number' && Number.isFinite(row.daily_cap) ? Math.min(Math.max(0, Math.round(row.daily_cap)), AI_LIMITS.dailyCapMax) : DEFAULT_AI_SETTINGS.daily_cap,
  };
}

export function validateAiSettings(s: AiSettings): AiErrors {
  const e: AiErrors = {};
  if (!isAnswerMode(s.answer_mode)) e.answer_mode = 'Choose an answer mode.';
  if (s.brief.length > AI_LIMITS.brief) e.brief = `Max ${AI_LIMITS.brief} characters.`;
  if (s.answer_mode === 'llm_direct' && !s.brief.trim()) e.brief = 'Write a short business brief: the AI answers only from it.';
  if (s.rules.length > AI_LIMITS.rules) e.rules = `At most ${AI_LIMITS.rules} rules.`;
  else {
    const bad = s.rules.findIndex(
      (r) => r.keywords.length === 0 || r.keywords.some((k) => k.length > AI_LIMITS.keywordLength || k.trim().length < 2) || !r.answer.trim() || r.answer.length > AI_LIMITS.ruleAnswer,
    );
    if (bad >= 0) e.rules = `Rule ${bad + 1}: each rule needs keywords (2+ characters) and an answer up to ${AI_LIMITS.ruleAnswer} characters.`;
    else if (s.answer_mode === 'rule_based' && s.rules.length === 0) e.rules = 'Add at least one rule, or choose another mode.';
  }
  if (!Number.isInteger(s.daily_cap) || s.daily_cap < 0 || s.daily_cap > AI_LIMITS.dailyCapMax) e.daily_cap = `Enter a whole number from 0 to ${AI_LIMITS.dailyCapMax}.`;
  return e;
}

export const hasAiErrors = (e: AiErrors): boolean => Object.keys(e).length > 0;
export const aiSettingsEqual = (a: AiSettings, b: AiSettings): boolean => JSON.stringify(a) === JSON.stringify(b);

export function friendlyAiError(err: unknown, fallback = 'Could not save. Please try again.'): string {
  const msg = err instanceof Error ? err.message : typeof (err as { message?: unknown })?.message === 'string' ? (err as { message: string }).message : '';
  if (msg.includes('CHAT_WIDGET_FORBIDDEN') || /row-level security/i.test(msg)) return 'You do not have permission to change the chat widget.';
  if (msg.includes('CHAT_WIDGET_TURN_NOT_PENDING')) return 'This draft was already handled.';
  if (msg.includes('CHAT_WIDGET_BAD_TEXT')) return 'The reply must be between 1 and 1200 characters.';
  if (msg.includes('cwai_mode_prereq_check')) return 'This mode needs a rule (rules only) or a brief (AI from your brief).';
  return fallback;
}

/* --------------------------------- API --------------------------------- */

export interface PendingTurn {
  id: string;
  question_redacted: string;
  answer: string | null;
  needs_attention: boolean;
  grounded: boolean;
  source: string;
  created_at: string;
}

export async function fetchAiSettings(accountOwnerId: string): Promise<AiSettings> {
  const { data, error } = await supabase
    .from('chat_widget_ai_settings')
    .select('answer_mode, brief, rules, daily_cap')
    .eq('account_owner_id', accountOwnerId)
    .maybeSingle();
  if (error) throw error;
  return normalizeAiSettings(data as Partial<AiSettings> | null);
}

export async function saveAiSettings(accountOwnerId: string, s: AiSettings): Promise<AiSettings> {
  const { data, error } = await supabase
    .from('chat_widget_ai_settings')
    .upsert(
      {
        account_owner_id: accountOwnerId,
        answer_mode: s.answer_mode,
        brief: s.brief.trim(),
        rules: s.rules.map((r) => ({ id: r.id, keywords: r.keywords.map((k) => k.trim()).filter(Boolean), answer: r.answer.trim() })),
        daily_cap: s.daily_cap,
      },
      { onConflict: 'account_owner_id' },
    )
    .select('answer_mode, brief, rules, daily_cap')
    .single();
  if (error) throw error;
  return normalizeAiSettings(data as Partial<AiSettings>);
}

export async function fetchPendingTurns(accountOwnerId: string): Promise<PendingTurn[]> {
  const { data, error } = await supabase
    .from('chat_widget_ai_turns')
    .select('id, question_redacted, answer, needs_attention, grounded, source, created_at')
    .eq('account_owner_id', accountOwnerId)
    .eq('status', 'pending_review')
    .order('created_at', { ascending: true })
    .limit(50);
  if (error) throw error;
  return (data ?? []) as PendingTurn[];
}
export interface AiStats {
  days: number;
  total: number;
  rule: number;
  kb: number;
  llm: number;
  emergency: number;
  handoff: number;
  pending: number;
  approved: number;
  edited: number;
  rejected: number;
  ungrounded_model: number;
}

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);

export function normalizeAiStats(raw: unknown): AiStats {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    days: num(r.days) || 30,
    total: num(r.total),
    rule: num(r.rule),
    kb: num(r.kb),
    llm: num(r.llm),
    emergency: num(r.emergency),
    handoff: num(r.handoff),
    pending: num(r.pending),
    approved: num(r.approved),
    edited: num(r.edited),
    rejected: num(r.rejected),
    ungrounded_model: num(r.ungrounded_model),
  };
}

/** Share of conversations that ended without a person, 0..100 (rounded). Null when there is no data. */
export function selfServePercent(s: AiStats): number | null {
  if (s.total <= 0) return null;
  const answered = Math.min(s.rule + s.kb + s.llm + s.emergency, s.total);
  return Math.round((answered / s.total) * 100);
}

export async function fetchAiStats(days = 30): Promise<AiStats> {
  const { data, error } = await supabase.rpc('get_chat_widget_ai_stats', { p_days: days });
  if (error) throw error;
  return normalizeAiStats(data);
}
export async function reviewTurn(turnId: string, action: 'approve' | 'edit' | 'reject', text?: string): Promise<void> {
  const { error } = await supabase.rpc('review_chat_widget_turn', { p_turn_id: turnId, p_action: action, p_text: text ?? null });
  if (error) throw error;
}
