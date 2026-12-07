/**
 * Decision log (staff only): pure helpers shared by the page and the tests. No I/O here.
 * Mirrors supabase/migrations/20290402000000_decision_log.sql: keep the vocabulary and limits in step with it.
 * Process note: docs/governance/decision-log.md. ADR files: docs/adr/.
 */

export const DECISION_STATUSES = ['proposed', 'accepted', 'rejected', 'superseded', 'deprecated', 'reversed'] as const;
export type DecisionStatus = (typeof DECISION_STATUSES)[number];

export const LIMITS = { title: 200, context: 8000, decision: 4000, alternatives: 8000, decider: 200, changeNote: 1000, adrPath: 200 } as const;
export const MIN_DATE = '2020-01-01';

export interface DecisionEntry {
  id: string;
  decision_id: string;
  version: number;
  title: string;
  context: string;
  decision: string;
  alternatives: string | null;
  decider: string;
  decided_on: string; // YYYY-MM-DD
  status: DecisionStatus;
  reversal_date: string | null; // YYYY-MM-DD
  adr_path: string | null;
  change_note: string | null;
  created_by: string | null;
  created_at: string;
}

export interface DecisionCurrent extends DecisionEntry { version_count: number }

/** What the form holds (all strings). */
export interface DecisionDraft {
  title: string;
  context: string;
  decision: string;
  alternatives: string;
  decider: string;
  decidedOn: string;
  status: DecisionStatus;
  reversalDate: string;
  adrPath: string;
  changeNote: string;
}

/** What is sent to the database. decision_id is added by the API layer for a new version. */
export interface DecisionPayload {
  title: string;
  context: string;
  decision: string;
  alternatives: string | null;
  decider: string;
  decided_on: string;
  status: DecisionStatus;
  reversal_date: string | null;
  adr_path: string | null;
  change_note: string | null;
}

export type DraftErrorCode = 'required' | 'too_long' | 'invalid' | 'before_min' | 'reversal_required';
export type DraftErrors = Partial<Record<keyof DecisionDraft, DraftErrorCode>>;

export const emptyDraft = (today: string): DecisionDraft => ({
  title: '', context: '', decision: '', alternatives: '', decider: '', decidedOn: today, status: 'proposed', reversalDate: '', adrPath: '', changeNote: '',
});

/** A new version starts from the latest one; the change note is always blank (it explains THIS edit). */
export const draftFromEntry = (e: DecisionEntry): DecisionDraft => ({
  title: e.title, context: e.context, decision: e.decision, alternatives: e.alternatives ?? '', decider: e.decider,
  decidedOn: e.decided_on, status: e.status, reversalDate: e.reversal_date ?? '', adrPath: e.adr_path ?? '', changeNote: '',
});

/** Same rule as the database CHECK: flat file in docs/adr, markdown, no path tricks. */
export const isValidAdrPath = (p: string): boolean => p.length <= LIMITS.adrPath && /^docs\/adr\/[A-Za-z0-9][A-Za-z0-9._-]*\.md$/.test(p);

/** A real calendar date in YYYY-MM-DD form (rejects 2026-02-30). */
export function isRealDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export const isDecisionStatus = (s: string): s is DecisionStatus => (DECISION_STATUSES as readonly string[]).includes(s);

export function validateDraft(d: DecisionDraft): DraftErrors {
  const e: DraftErrors = {};
  const req = (k: 'title' | 'context' | 'decision' | 'decider', max: number) => {
    const v = d[k].trim();
    if (!v) e[k] = 'required';
    else if (v.length > max) e[k] = 'too_long';
  };
  req('title', LIMITS.title);
  req('context', LIMITS.context);
  req('decision', LIMITS.decision);
  req('decider', LIMITS.decider);
  if (d.alternatives.trim().length > LIMITS.alternatives) e.alternatives = 'too_long';
  if (d.changeNote.trim().length > LIMITS.changeNote) e.changeNote = 'too_long';

  if (!isRealDate(d.decidedOn)) e.decidedOn = 'invalid';
  else if (d.decidedOn < MIN_DATE) e.decidedOn = 'before_min';

  if (!isDecisionStatus(d.status)) e.status = 'invalid';

  if (d.reversalDate) {
    if (!isRealDate(d.reversalDate)) e.reversalDate = 'invalid';
    else if (d.reversalDate < MIN_DATE) e.reversalDate = 'before_min';
  } else if (d.status === 'reversed') {
    e.reversalDate = 'reversal_required';
  }

  const path = d.adrPath.trim();
  if (path && !isValidAdrPath(path)) e.adrPath = 'invalid';
  return e;
}

export const hasErrors = (e: DraftErrors): boolean => Object.keys(e).length > 0;

export function toPayload(d: DecisionDraft): DecisionPayload {
  const opt = (s: string) => (s.trim() === '' ? null : s.trim());
  return {
    title: d.title.trim(), context: d.context.trim(), decision: d.decision.trim(), alternatives: opt(d.alternatives), decider: d.decider.trim(),
    decided_on: d.decidedOn, status: d.status, reversal_date: opt(d.reversalDate), adr_path: opt(d.adrPath), change_note: opt(d.changeNote),
  };
}

/** Open decisions whose reversal/review date has arrived. Reversed, rejected and superseded ones are not "due". */
export function isReversalDue(e: Pick<DecisionEntry, 'status' | 'reversal_date'>, today: string): boolean {
  if (!e.reversal_date) return false;
  if (e.status === 'reversed' || e.status === 'rejected' || e.status === 'superseded') return false;
  return e.reversal_date <= today;
}

/** Newest first; ties on version cannot happen (database unique key) but keep the sort total anyway. */
export const sortVersionsDesc = (v: readonly DecisionEntry[]): DecisionEntry[] =>
  [...v].sort((a, b) => b.version - a.version || b.created_at.localeCompare(a.created_at));

/** Case-insensitive match on title, decider and ADR path. */
export function matchesQuery(e: Pick<DecisionEntry, 'title' | 'decider' | 'adr_path'>, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [e.title, e.decider, e.adr_path ?? ''].some((s) => s.toLowerCase().includes(q));
}
