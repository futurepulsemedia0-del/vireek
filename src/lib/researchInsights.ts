// Pure user-research logic: types, normalisers, form parsing that mirrors the database rules, privacy hints,
// faceting/filtering and recruiting-consent helpers. No React and no network, so everything is unit-tested in
// researchInsights.test.ts. Data access lives in researchInsightsApi.ts; the staff UI in
// pages/admin/ResearchInsightsPage.tsx and components/staff/Research*.tsx.
//
// The rules are enforced in SQL by supabase/migrations/20290312000102_research_insights.sql. The checks here only
// mirror them so staff get a clear message before a round trip; the database stays the authority.
// Process and privacy rules: docs/research/user-research-program.md.

export type InsightKind = 'finding' | 'hypothesis';
export type SourceType = 'interview' | 'usability_session' | 'design_partner_feedback' | 'survey' | 'support_signal' | 'analytics' | 'other';
export type EvidenceType = 'observed' | 'self_reported' | 'video' | 'instrumented';
export type Severity = 'S0' | 'S1' | 'S2' | 'S3';
export type Confidence = 'high' | 'medium' | 'low';
export type InsightStatus = 'new' | 'triaged' | 'planned' | 'in_progress' | 'shipped' | 'verified' | 'wont_fix';
export type Decision = 'do' | 'defer' | 'wont_do';
export type HypothesisOutcome = 'untested' | 'confirmed' | 'refuted' | 'unclear';
export type ConsentStatus = 'requested' | 'granted' | 'declined' | 'revoked';
export type ResearchScope = 'interview' | 'usability_session' | 'survey';
export type ResearchTone = 'success' | 'warning' | 'danger' | 'neutral' | 'info';

export const INSIGHT_KINDS: readonly InsightKind[] = ['finding', 'hypothesis'];
export const SOURCE_TYPES: readonly SourceType[] = ['interview', 'usability_session', 'design_partner_feedback', 'survey', 'support_signal', 'analytics', 'other'];
export const EVIDENCE_TYPES: readonly EvidenceType[] = ['observed', 'self_reported', 'video', 'instrumented'];
export const SEVERITIES: readonly Severity[] = ['S0', 'S1', 'S2', 'S3'];
export const CONFIDENCES: readonly Confidence[] = ['high', 'medium', 'low'];
export const INSIGHT_STATUSES: readonly InsightStatus[] = ['new', 'triaged', 'planned', 'in_progress', 'shipped', 'verified', 'wont_fix'];
export const DECISIONS: readonly Decision[] = ['do', 'defer', 'wont_do'];
export const HYPOTHESIS_OUTCOMES: readonly HypothesisOutcome[] = ['untested', 'confirmed', 'refuted', 'unclear'];
export const CONSENT_STATUSES: readonly ConsentStatus[] = ['requested', 'granted', 'declined', 'revoked'];
export const RESEARCH_SCOPES: readonly ResearchScope[] = ['interview', 'usability_session', 'survey'];

export const KIND_LABEL: Record<InsightKind, string> = { finding: 'Finding', hypothesis: 'Hypothesis' };
export const SOURCE_LABEL: Record<SourceType, string> = {
  interview: 'Interview', usability_session: 'Usability session', design_partner_feedback: 'Design-partner feedback',
  survey: 'Survey', support_signal: 'Support signal', analytics: 'Analytics', other: 'Other',
};
export const EVIDENCE_LABEL: Record<EvidenceType, string> = { observed: 'Observed', self_reported: 'Self-reported', video: 'On video', instrumented: 'Instrumented' };
export const SEVERITY_LABEL: Record<Severity, string> = { S0: 'S0 Blocker', S1: 'S1 Major', S2: 'S2 Minor', S3: 'S3 Cosmetic' };
export const CONFIDENCE_LABEL: Record<Confidence, string> = { high: 'High confidence', medium: 'Medium confidence', low: 'Low confidence' };
export const STATUS_LABEL: Record<InsightStatus, string> = {
  new: 'New', triaged: 'Triaged', planned: 'Planned', in_progress: 'In progress', shipped: 'Shipped', verified: 'Verified', wont_fix: 'Won’t fix',
};
export const DECISION_LABEL: Record<Decision, string> = { do: 'Do', defer: 'Defer', wont_do: 'Won’t do' };
export const OUTCOME_LABEL: Record<HypothesisOutcome, string> = { untested: 'Untested', confirmed: 'Confirmed', refuted: 'Refuted', unclear: 'Unclear' };
export const CONSENT_LABEL: Record<ConsentStatus, string> = { requested: 'Requested', granted: 'Granted', declined: 'Declined', revoked: 'Revoked' };
export const SCOPE_LABEL: Record<ResearchScope, string> = { interview: 'Interviews', usability_session: 'Usability sessions', survey: 'Surveys' };

export const SEVERITY_TONE: Record<Severity, ResearchTone> = { S0: 'danger', S1: 'warning', S2: 'info', S3: 'neutral' };
export const STATUS_TONE: Record<InsightStatus, ResearchTone> = {
  new: 'info', triaged: 'neutral', planned: 'info', in_progress: 'warning', shipped: 'success', verified: 'success', wont_fix: 'neutral',
};
export const CONSENT_TONE: Record<ConsentStatus, ResearchTone> = { requested: 'info', granted: 'success', declined: 'neutral', revoked: 'danger' };

export const LIMITS = {
  title: 160, summary: 2000, evidence: 2000, quote: 500, source_ref: 200, decision_reason: 500, tags: 20, feature_areas: 10,
  consent_evidence: 500, consent_notes: 1000,
} as const;
export const SLUG_RE = /^[a-z][a-z0-9_]{1,62}$/;
const PARTICIPANT_RE = /^P[0-9]{2,4}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Same shape as the database trigger (research_insights_before_write).
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/;
const PHONE_RE = /(?:\+?\d[\s().-]?){9,}/;

// ---------------------------------------------------------------------------
// Row types
// ---------------------------------------------------------------------------

export interface ResearchInsight {
  id: string;
  kind: InsightKind;
  title: string;
  summary: string;
  evidence: string | null;
  quote: string | null;
  participant_ref: string | null;
  participant_consent_recorded: boolean;
  source_type: SourceType;
  source_ref: string | null;
  evidence_type: EvidenceType;
  observed_in: number | null;
  of_sessions: number | null;
  severity: Severity | null;
  confidence: Confidence;
  hypothesis_outcome: HypothesisOutcome | null;
  tags: string[];
  feature_areas: string[];
  status: InsightStatus;
  decision: Decision | null;
  decision_reason: string | null;
  created_at: string;
  updated_at: string;
}

export interface ResearchConsent {
  id: string;
  tenant_id: string;
  status: ConsentStatus;
  scope: ResearchScope[];
  evidence: string | null;
  granted_at: string | null;
  status_changed_at: string;
  last_contacted_on: string | null;
  notes: string | null;
  company_name: string | null;
  email: string | null;
  plan: string | null;
  updated_at: string;
}

const str = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);
const oneOf = <T extends string>(list: readonly T[], v: unknown, fallback: T): T => (typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T) : fallback);
const oneOfOrNull = <T extends string>(list: readonly T[], v: unknown): T | null => (typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T) : null);
const intOrNull = (v: unknown): number | null => { if (v === null || v === undefined || v === '') return null; const n = Number(v); return Number.isFinite(n) ? Math.trunc(n) : null; };
const strArray = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

export function toInsight(raw: Record<string, unknown>): ResearchInsight {
  return {
    id: String(raw.id),
    kind: oneOf(INSIGHT_KINDS, raw.kind, 'hypothesis'),
    title: typeof raw.title === 'string' ? raw.title : '',
    summary: typeof raw.summary === 'string' ? raw.summary : '',
    evidence: str(raw.evidence),
    quote: str(raw.quote),
    participant_ref: str(raw.participant_ref),
    participant_consent_recorded: raw.participant_consent_recorded === true,
    source_type: oneOf(SOURCE_TYPES, raw.source_type, 'other'),
    source_ref: str(raw.source_ref),
    evidence_type: oneOf(EVIDENCE_TYPES, raw.evidence_type, 'self_reported'),
    observed_in: intOrNull(raw.observed_in),
    of_sessions: intOrNull(raw.of_sessions),
    severity: oneOfOrNull(SEVERITIES, raw.severity),
    confidence: oneOf(CONFIDENCES, raw.confidence, 'low'),
    hypothesis_outcome: oneOfOrNull(HYPOTHESIS_OUTCOMES, raw.hypothesis_outcome),
    tags: strArray(raw.tags),
    feature_areas: strArray(raw.feature_areas),
    status: oneOf(INSIGHT_STATUSES, raw.status, 'new'),
    decision: oneOfOrNull(DECISIONS, raw.decision),
    decision_reason: str(raw.decision_reason),
    created_at: typeof raw.created_at === 'string' ? raw.created_at : '',
    updated_at: typeof raw.updated_at === 'string' ? raw.updated_at : '',
  };
}

export function toConsent(raw: Record<string, unknown>): ResearchConsent {
  return {
    id: String(raw.id),
    tenant_id: String(raw.tenant_id),
    status: oneOf(CONSENT_STATUSES, raw.status, 'requested'),
    scope: strArray(raw.scope).filter((s): s is ResearchScope => (RESEARCH_SCOPES as readonly string[]).includes(s)),
    evidence: str(raw.evidence),
    granted_at: str(raw.granted_at),
    status_changed_at: typeof raw.status_changed_at === 'string' ? raw.status_changed_at : '',
    last_contacted_on: str(raw.last_contacted_on),
    notes: str(raw.notes),
    company_name: str(raw.company_name),
    email: str(raw.email),
    plan: str(raw.plan),
    updated_at: typeof raw.updated_at === 'string' ? raw.updated_at : '',
  };
}

// ---------------------------------------------------------------------------
// Slugs
// ---------------------------------------------------------------------------

/** "Gloves, tap target" -> ['gloves', 'tap_target']. Invalid tokens are reported so the form can name them. */
export function parseSlugList(input: string, max: number): { slugs: string[]; invalid: string[]; tooMany: boolean } {
  const seen = new Set<string>();
  const slugs: string[] = [];
  const invalid: string[] = [];
  for (const token of input.split(/[,\n;]+/)) {
    const t = token.trim();
    if (!t) continue;
    const slug = t.toLowerCase().replace(/[\s-]+/g, '_');
    if (!SLUG_RE.test(slug)) { invalid.push(t); continue; }
    if (!seen.has(slug)) { seen.add(slug); slugs.push(slug); }
  }
  return { slugs, invalid, tooMany: slugs.length > max };
}

// ---------------------------------------------------------------------------
// Insight form
// ---------------------------------------------------------------------------

export interface InsightFormValues {
  kind: InsightKind;
  title: string;
  summary: string;
  evidence: string;
  quote: string;
  participant_ref: string;
  participant_consent_recorded: boolean;
  source_type: SourceType;
  source_ref: string;
  evidence_type: EvidenceType;
  observed_in: string;
  of_sessions: string;
  severity: Severity | '';
  confidence: Confidence;
  hypothesis_outcome: HypothesisOutcome | '';
  tags: string;
  feature_areas: string;
  status: InsightStatus;
  decision: Decision | '';
  decision_reason: string;
}

export interface InsightPayload {
  kind: InsightKind;
  title: string;
  summary: string;
  evidence: string | null;
  quote: string | null;
  participant_ref: string | null;
  participant_consent_recorded: boolean;
  source_type: SourceType;
  source_ref: string | null;
  evidence_type: EvidenceType;
  observed_in: number | null;
  of_sessions: number | null;
  severity: Severity | null;
  confidence: Confidence;
  hypothesis_outcome: HypothesisOutcome | null;
  tags: string[];
  feature_areas: string[];
  status: InsightStatus;
  decision: Decision | null;
  decision_reason: string | null;
}

export type FieldErrors = Record<string, string>;
export type ParseResult<T> = { ok: true; value: T } | { ok: false; errors: FieldErrors };

export const EMPTY_INSIGHT_FORM: InsightFormValues = {
  kind: 'hypothesis', title: '', summary: '', evidence: '', quote: '', participant_ref: '', participant_consent_recorded: false,
  source_type: 'interview', source_ref: '', evidence_type: 'observed', observed_in: '', of_sessions: '', severity: '', confidence: 'low',
  hypothesis_outcome: 'untested', tags: '', feature_areas: '', status: 'new', decision: '', decision_reason: '',
};

export function insightToForm(i: ResearchInsight): InsightFormValues {
  return {
    kind: i.kind, title: i.title, summary: i.summary, evidence: i.evidence ?? '', quote: i.quote ?? '', participant_ref: i.participant_ref ?? '',
    participant_consent_recorded: i.participant_consent_recorded, source_type: i.source_type, source_ref: i.source_ref ?? '', evidence_type: i.evidence_type,
    observed_in: i.observed_in === null ? '' : String(i.observed_in), of_sessions: i.of_sessions === null ? '' : String(i.of_sessions),
    severity: i.severity ?? '', confidence: i.confidence, hypothesis_outcome: i.hypothesis_outcome ?? '', tags: i.tags.join(', '),
    feature_areas: i.feature_areas.join(', '), status: i.status, decision: i.decision ?? '', decision_reason: i.decision_reason ?? '',
  };
}

const TEXT_FIELDS = ['title', 'summary', 'evidence', 'quote', 'decision_reason', 'source_ref'] as const;

/**
 * Non-blocking privacy hints for the text a person is about to save. Email-shaped text is blocked by the database
 * (and by parseInsightForm); phone-like numbers and name introductions cannot be detected reliably, so they are
 * only flagged here for a human to check.
 */
export function findPrivacyHints(v: Pick<InsightFormValues, (typeof TEXT_FIELDS)[number]>): string[] {
  const hints: string[] = [];
  const joined = TEXT_FIELDS.map((k) => v[k]).join('\n');
  if (EMAIL_RE.test(joined)) hints.push('Looks like an email address. Remove it.');
  if (PHONE_RE.test(joined)) hints.push('Contains a long number that may be a phone number. Remove it if it is.');
  if (/\b(my name is|i am called|i'm called|this is [A-Z][a-z]+ from)\b/i.test(joined)) hints.push('Looks like a self-introduction. Use a pseudonym (P01) instead of a name.');
  return hints;
}

export function parseInsightForm(v: InsightFormValues): ParseResult<InsightPayload> {
  const errors: FieldErrors = {};
  const title = v.title.trim();
  const summary = v.summary.trim();
  const evidence = v.evidence.trim();
  const quote = v.quote.trim();
  const sourceRef = v.source_ref.trim();
  const reason = v.decision_reason.trim();

  if (!title) errors.title = 'Write a one-line title.';
  else if (title.length > LIMITS.title) errors.title = `Keep it under ${LIMITS.title} characters.`;
  if (!summary) errors.summary = 'Say what was learned, in one or two sentences.';
  else if (summary.length > LIMITS.summary) errors.summary = `Keep it under ${LIMITS.summary} characters.`;
  if (evidence.length > LIMITS.evidence) errors.evidence = `Keep it under ${LIMITS.evidence} characters.`;
  if (quote.length > LIMITS.quote) errors.quote = `Keep it under ${LIMITS.quote} characters.`;
  if (sourceRef.length > LIMITS.source_ref) errors.source_ref = `Keep it under ${LIMITS.source_ref} characters.`;
  if (reason.length > LIMITS.decision_reason) errors.decision_reason = `Keep it under ${LIMITS.decision_reason} characters.`;

  for (const key of TEXT_FIELDS) {
    if (!errors[key] && EMAIL_RE.test(v[key])) errors[key] = 'Remove the email address. Insights hold pseudonyms (P01), never contact details.';
  }

  const participant = v.participant_ref.trim().toUpperCase();
  if (participant && !PARTICIPANT_RE.test(participant)) errors.participant_ref = 'Use a pseudonym like P07, never a name.';
  if (quote && !v.participant_consent_recorded) errors.quote = errors.quote ?? 'A verbatim quote needs the participant’s recorded consent. Tick the box once it is on file, or remove the quote.';

  if (v.kind === 'finding' && !sourceRef) errors.source_ref = errors.source_ref ?? 'A finding must name where it came from, such as a session ID.';
  if (v.evidence_type === 'self_reported' && v.confidence === 'high') errors.confidence = 'Self-reported evidence cannot be high confidence. Observe it, or lower the rating.';

  const observed = v.observed_in.trim() === '' ? null : Number(v.observed_in);
  const sessions = v.of_sessions.trim() === '' ? null : Number(v.of_sessions);
  if (observed !== null && (!Number.isInteger(observed) || observed < 0)) errors.observed_in = 'Whole number, 0 or more.';
  if (sessions !== null && (!Number.isInteger(sessions) || sessions < 1)) errors.of_sessions = 'Whole number, 1 or more.';
  if (!errors.observed_in && !errors.of_sessions && observed !== null && sessions !== null && observed > sessions) errors.observed_in = 'It cannot be seen in more sessions than were run.';

  const tags = parseSlugList(v.tags, LIMITS.tags);
  if (tags.invalid.length > 0) errors.tags = `Not a valid tag: ${tags.invalid.slice(0, 3).join(', ')}. Use letters, digits and underscores, starting with a letter.`;
  else if (tags.tooMany) errors.tags = `At most ${LIMITS.tags} tags.`;
  const areas = parseSlugList(v.feature_areas, LIMITS.feature_areas);
  if (areas.invalid.length > 0) errors.feature_areas = `Not a valid area: ${areas.invalid.slice(0, 3).join(', ')}. Use letters, digits and underscores, starting with a letter.`;
  else if (areas.tooMany) errors.feature_areas = `At most ${LIMITS.feature_areas} areas.`;

  if (v.decision === 'wont_do' && !reason) errors.decision_reason = 'Say why we are not doing this.';
  if (v.status === 'wont_fix' && v.decision !== 'wont_do') errors.decision = 'Status “Won’t fix” needs the decision “Won’t do”.';

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: {
      kind: v.kind, title, summary, evidence: evidence || null, quote: quote || null,
      participant_ref: participant || null, participant_consent_recorded: v.participant_consent_recorded,
      source_type: v.source_type, source_ref: sourceRef || null, evidence_type: v.evidence_type,
      observed_in: observed, of_sessions: sessions, severity: v.severity || null, confidence: v.confidence,
      // Only a hypothesis has an outcome; a finding must never carry one (database rule).
      hypothesis_outcome: v.kind === 'hypothesis' ? (v.hypothesis_outcome || 'untested') : null,
      tags: tags.slugs, feature_areas: areas.slugs, status: v.status, decision: v.decision || null, decision_reason: reason || null,
    },
  };
}

// ---------------------------------------------------------------------------
// Repository views
// ---------------------------------------------------------------------------

export interface InsightFilters {
  search: string;
  kind: InsightKind | 'all';
  status: InsightStatus | 'all' | 'open';
  tag: string;
  area: string;
  severity: Severity | 'all';
}
export const EMPTY_FILTERS: InsightFilters = { search: '', kind: 'all', status: 'all', tag: '', area: '', severity: 'all' };
const OPEN_STATUSES: readonly InsightStatus[] = ['new', 'triaged', 'planned', 'in_progress'];

export function filterInsights(rows: ResearchInsight[], f: InsightFilters): ResearchInsight[] {
  const q = f.search.trim().toLowerCase();
  return rows.filter((r) => {
    if (f.kind !== 'all' && r.kind !== f.kind) return false;
    if (f.status === 'open' ? !OPEN_STATUSES.includes(r.status) : f.status !== 'all' && r.status !== f.status) return false;
    if (f.severity !== 'all' && r.severity !== f.severity) return false;
    if (f.tag && !r.tags.includes(f.tag)) return false;
    if (f.area && !r.feature_areas.includes(f.area)) return false;
    if (!q) return true;
    return [r.title, r.summary, r.source_ref, ...r.tags, ...r.feature_areas].some((x) => (x ?? '').toLowerCase().includes(q));
  });
}

export function facetCounts(rows: ResearchInsight[], field: 'tags' | 'feature_areas'): { value: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const r of rows) for (const v of r[field]) counts.set(v, (counts.get(v) ?? 0) + 1);
  return [...counts.entries()].map(([value, count]) => ({ value, count })).sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
}

export interface InsightSummary { total: number; untriaged: number; findings: number; untestedHypotheses: number; urgentOpen: number }

export function summariseInsights(rows: ResearchInsight[]): InsightSummary {
  return {
    total: rows.length,
    untriaged: rows.filter((r) => r.status === 'new').length,
    findings: rows.filter((r) => r.kind === 'finding').length,
    untestedHypotheses: rows.filter((r) => r.kind === 'hypothesis' && (r.hypothesis_outcome ?? 'untested') === 'untested').length,
    urgentOpen: rows.filter((r) => (r.severity === 'S0' || r.severity === 'S1') && OPEN_STATUSES.includes(r.status)).length,
  };
}

/** "Seen in 2 of 5 sessions" without implying a population statistic. */
export function describeObserved(i: Pick<ResearchInsight, 'observed_in' | 'of_sessions'>): string | null {
  if (i.observed_in === null && i.of_sessions === null) return null;
  if (i.observed_in !== null && i.of_sessions !== null) return `Seen in ${i.observed_in} of ${i.of_sessions} sessions`;
  if (i.observed_in !== null) return `Seen in ${i.observed_in} session${i.observed_in === 1 ? '' : 's'}`;
  return `${i.of_sessions} session${i.of_sessions === 1 ? '' : 's'} run`;
}

// ---------------------------------------------------------------------------
// Recruiting consent (account level)
// ---------------------------------------------------------------------------

export interface ConsentFormValues {
  tenant_id: string;
  status: ConsentStatus;
  scope: ResearchScope[];
  evidence: string;
  last_contacted_on: string;
  notes: string;
}

export interface ConsentPayload {
  tenant_id: string;
  status: ConsentStatus;
  scope: ResearchScope[];
  evidence: string | null;
  last_contacted_on: string | null;
  notes: string | null;
}

export const EMPTY_CONSENT_FORM: ConsentFormValues = { tenant_id: '', status: 'requested', scope: [], evidence: '', last_contacted_on: '', notes: '' };

export function consentToForm(c: ResearchConsent): ConsentFormValues {
  return { tenant_id: c.tenant_id, status: c.status, scope: [...c.scope], evidence: c.evidence ?? '', last_contacted_on: c.last_contacted_on ?? '', notes: c.notes ?? '' };
}

export function isValidIsoDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export function parseConsentForm(v: ConsentFormValues, today: string = new Date().toISOString().slice(0, 10)): ParseResult<ConsentPayload> {
  const errors: FieldErrors = {};
  if (!UUID_RE.test(v.tenant_id.trim())) errors.tenant_id = 'Pick the account from the search results.';
  const evidence = v.evidence.trim();
  const notes = v.notes.trim();
  if (evidence.length > LIMITS.consent_evidence) errors.evidence = `Keep it under ${LIMITS.consent_evidence} characters.`;
  if (notes.length > LIMITS.consent_notes) errors.notes = `Keep it under ${LIMITS.consent_notes} characters.`;
  if (EMAIL_RE.test(evidence)) errors.evidence = 'Point to where the agreement lives (a ticket or message reference), not an email address.';
  if (EMAIL_RE.test(notes)) errors.notes = 'Keep email addresses out of notes.';
  const contacted = v.last_contacted_on.trim();
  if (contacted) {
    if (!isValidIsoDate(contacted)) errors.last_contacted_on = 'Use a valid date (YYYY-MM-DD).';
    else if (contacted > today) errors.last_contacted_on = 'The contact date cannot be in the future.';
  }
  const scope = RESEARCH_SCOPES.filter((s) => v.scope.includes(s));
  if (v.status === 'granted') {
    if (scope.length === 0) errors.scope = 'Choose what the account agreed to: interviews, usability sessions, surveys.';
    if (!evidence) errors.evidence = errors.evidence ?? 'Say where the agreement is recorded (a ticket or message reference).';
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { tenant_id: v.tenant_id.trim(), status: v.status, scope, evidence: evidence || null, last_contacted_on: contacted || null, notes: notes || null } };
}

export function consentLabel(c: Pick<ResearchConsent, 'company_name' | 'email'>): string {
  return c.company_name || c.email || 'Unknown account';
}

export function daysSince(iso: string | null, today: string = new Date().toISOString().slice(0, 10)): number | null {
  if (!iso || !isValidIsoDate(iso)) return null;
  return Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${iso}T00:00:00Z`)) / 86_400_000);
}

export function describeContact(c: Pick<ResearchConsent, 'last_contacted_on'>, today?: string): string {
  const d = daysSince(c.last_contacted_on, today);
  if (d === null) return 'Never contacted';
  if (d <= 0) return 'Contacted today';
  return `Contacted ${d} day${d === 1 ? '' : 's'} ago`;
}

export function filterConsents(rows: ResearchConsent[], status: ConsentStatus | 'all', scope: ResearchScope | 'all', search: string): ResearchConsent[] {
  const q = search.trim().toLowerCase();
  return rows.filter((c) => {
    if (status !== 'all' && c.status !== status) return false;
    if (scope !== 'all' && !c.scope.includes(scope)) return false;
    return !q || [c.company_name, c.email].some((x) => (x ?? '').toLowerCase().includes(q));
  });
}

export function summariseConsents(rows: ResearchConsent[]): { total: number; granted: number; requested: number; neverContacted: number } {
  const granted = rows.filter((c) => c.status === 'granted');
  return {
    total: rows.length, granted: granted.length, requested: rows.filter((c) => c.status === 'requested').length,
    neverContacted: granted.filter((c) => c.last_contacted_on === null).length,
  };
}

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

const CONSTRAINT_MESSAGE: Record<string, string> = {
  research_finding_needs_source: 'A finding must name where it came from.',
  research_self_reported_not_high: 'Self-reported evidence cannot be high confidence.',
  research_quote_needs_consent: 'A quote needs the participant’s recorded consent.',
  research_outcome_only_hypothesis: 'Only a hypothesis has an outcome.',
  research_observed_le_sessions: 'It cannot be seen in more sessions than were run.',
  research_wont_do_needs_reason: 'Say why we are not doing this.',
  research_wont_fix_matches_decision: 'Status “Won’t fix” needs the decision “Won’t do”.',
  research_consent_granted_needs_scope_and_evidence: 'Granted consent needs a scope and a pointer to where it is recorded.',
};

export function describeResearchError(error: { message?: string; code?: string } | null | undefined, fallback: string): string {
  const msg = error?.message ?? '';
  for (const [name, text] of Object.entries(CONSTRAINT_MESSAGE)) if (msg.includes(name)) return text;
  switch (error?.code) {
    case '23505': return 'This account already has a research consent record. Edit it instead.';
    case '23514': return 'One of the values breaks a repository rule. Check the form and try again.';
    case '42501': return 'Staff access is required for this action.';
    case 'P0002': case '22023': return msg || fallback;
    default: return fallback;
  }
}

// ---------------------------------------------------------------------------
// Recruitable accounts (staff_list_research_recruitable)
// ---------------------------------------------------------------------------

export interface Recruitable {
  tenant_id: string;
  company_name: string | null;
  email: string | null;
  plan: string | null;
  scope: ResearchScope[];
  granted_at: string | null;
  last_contacted_on: string | null;
}

export function toRecruitable(raw: Record<string, unknown>): Recruitable {
  return {
    tenant_id: String(raw.tenant_id),
    company_name: str(raw.company_name),
    email: str(raw.email),
    plan: str(raw.plan),
    scope: strArray(raw.scope).filter((s): s is ResearchScope => (RESEARCH_SCOPES as readonly string[]).includes(s)),
    granted_at: str(raw.granted_at),
    last_contacted_on: str(raw.last_contacted_on),
  };
}
