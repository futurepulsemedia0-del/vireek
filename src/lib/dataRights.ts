// Customer data-rights ledger (task 33): pure parsing helpers for the staff view. No I/O, no '@/' imports (unit-testable in plain Node).
// Database side: supabase/migrations/20290401000002_data_rights_ledger.sql (read-only RPCs over the existing consent tables).
// No legal wording lives here; programme wording is in docs/state-of-calls/TOS_DPA_DRAFT_CLAUSES.md (DRAFT for counsel).

export type ConsentStatus = 'granted' | 'revoked' | 'not_set';

export interface ConsentEvent { action: 'granted' | 'revoked'; termsVersion: string | null; actorEmail: string | null; at: string }

export interface Programme {
  key: string;
  label: string;
  status: ConsentStatus;
  termsVersion: string | null;
  grantedAt: string | null;
  revokedAt: string | null;
  /** Will the NEXT aggregate build include this account? Evaluated live by the same gate the builders use. */
  usedInNextBuild: boolean;
  events: ConsentEvent[];
}

export interface FlowUse { flowKey: string; description: string; sdeDomain: string | null; wordingFit: string; permitted: boolean; reason: 'domain_granted' | 'domain_not_granted' | 'no_consent_wording_mapped' }
export interface TermsByDocument { docKey: string; latestPublished: number; acceptedVersion: number | null; acceptedAt: string | null; upToDate: boolean }
export interface Acceptance { id: string; docKey: string; version: number; title: string; acceptedAt: string; source: string; acceptedByEmail: string | null; byOwner: boolean; contentSha256: string | null }

export interface DataRightsView {
  accountId: string;
  email: string | null;
  byDocument: TermsByDocument[];
  acceptances: Acceptance[];
  programmes: Programme[];
  flows: FlowUse[];
  pendingDeletion: boolean;
  generatedAt: string;
}

const rec = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const s = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const STATUSES: readonly ConsentStatus[] = ['granted', 'revoked', 'not_set'];
const REASONS = ['domain_granted', 'domain_not_granted', 'no_consent_wording_mapped'] as const;

function parseEvent(raw: unknown): ConsentEvent | null {
  if (!rec(raw)) return null;
  const at = s(raw.at);
  if ((raw.action !== 'granted' && raw.action !== 'revoked') || !at) return null;
  return { action: raw.action, termsVersion: s(raw.terms_version), actorEmail: s(raw.actor_email), at };
}

function parseProgramme(raw: unknown): Programme | null {
  if (!rec(raw)) return null;
  const key = s(raw.key);
  const label = s(raw.label);
  const status = STATUSES.find((x) => x === raw.status);
  if (!key || !label || !status) return null;
  return {
    key, label, status,
    termsVersion: s(raw.terms_version), grantedAt: s(raw.granted_at), revokedAt: s(raw.revoked_at),
    usedInNextBuild: raw.used_in_next_build === true,
    events: arr(raw.events).map(parseEvent).filter((e): e is ConsentEvent => e !== null),
  };
}

/** Returns null when the payload is not recognisable, so the UI shows an error instead of a misleading empty ledger. */
export function parseDataRights(raw: unknown): DataRightsView | null {
  if (!rec(raw) || !rec(raw.account) || !rec(raw.terms)) return null;
  const accountId = s(raw.account.account_id);
  const generatedAt = s(raw.generated_at);
  if (!accountId || !generatedAt) return null;
  const byDocument: TermsByDocument[] = [];
  for (const d of arr(raw.terms.by_document)) {
    if (!rec(d) || !s(d.doc_key) || typeof d.latest_published !== 'number') continue;
    byDocument.push({ docKey: d.doc_key as string, latestPublished: d.latest_published, acceptedVersion: typeof d.accepted_version === 'number' ? d.accepted_version : null, acceptedAt: s(d.accepted_at), upToDate: d.up_to_date === true });
  }
  const acceptances: Acceptance[] = [];
  for (const a of arr(raw.terms.acceptances)) {
    if (!rec(a) || !s(a.id) || !s(a.doc_key) || typeof a.version !== 'number' || !s(a.accepted_at)) continue;
    acceptances.push({ id: a.id as string, docKey: a.doc_key as string, version: a.version, title: s(a.title) ?? '', acceptedAt: a.accepted_at as string, source: s(a.source) ?? '', acceptedByEmail: s(a.accepted_by_email), byOwner: a.by_owner === true, contentSha256: s(a.content_sha256) });
  }
  const flows: FlowUse[] = [];
  for (const f of arr(raw.flows)) {
    if (!rec(f) || !s(f.flow_key)) continue;
    const reason = REASONS.find((r) => r === f.reason);
    if (!reason) continue;
    flows.push({ flowKey: f.flow_key as string, description: s(f.description) ?? '', sdeDomain: s(f.sde_domain), wordingFit: s(f.wording_fit) ?? '', permitted: f.permitted === true, reason });
  }
  return {
    accountId, email: s(raw.account.email), byDocument, acceptances,
    programmes: arr(raw.programmes).map(parseProgramme).filter((p): p is Programme => p !== null),
    flows, pendingDeletion: raw.pending_account_deletion === true, generatedAt,
  };
}

export interface DataRightsSummary { reportGranted: number; reportRevoked: number; reportUsedInNextBuild: number; reportOptIns30d: number; reportOptOuts30d: number; sdeGranted: Record<string, number> }

export function parseSummary(raw: unknown): DataRightsSummary | null {
  if (!rec(raw)) return null;
  const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
  const sde: Record<string, number> = {};
  if (rec(raw.sde_granted)) for (const [k, v] of Object.entries(raw.sde_granted)) sde[k] = n(v);
  return { reportGranted: n(raw.report_granted), reportRevoked: n(raw.report_revoked), reportUsedInNextBuild: n(raw.report_used_in_next_build), reportOptIns30d: n(raw.report_opt_ins_30d), reportOptOuts30d: n(raw.report_opt_outs_30d), sdeGranted: sde };
}

export function statusLabel(st: ConsentStatus): string {
  return { granted: 'Opted in', revoked: 'Opted out', not_set: 'Never decided (off)' }[st];
}

export function flowReasonLabel(r: FlowUse['reason']): string {
  return { domain_granted: 'Consent granted for its data domain', domain_not_granted: 'Data domain not granted (off)', no_consent_wording_mapped: 'No consent wording mapped yet (off for everyone) [COUNSEL]' }[r];
}

/** One-line plain-English answer to "may this account's data be used in the next aggregate build?" for a programme. */
export function usageSentence(p: Programme): string {
  if (p.usedInNextBuild) return 'Included in the next build.';
  if (p.status === 'revoked') return 'Excluded from every build made after the opt-out. Editions already published are not recalculated.';
  if (p.status === 'granted') return 'Opted in but not included (for example a pending account deletion).';
  return 'Excluded: the account never opted in.';
}

export const isForbiddenError = (e: unknown): boolean => rec(e) && (e.code === '42501' || (typeof e.message === 'string' && e.message.includes('forbidden')));
export const dataRightsErrorMessage = (e: unknown): string => {
  const m = rec(e) && typeof e.message === 'string' ? e.message : '';
  if (m.includes('account_required')) return 'Enter an account id or an email.';
  if (m.includes('not_found')) return 'No account found.';
  if (isForbiddenError(e)) return 'Staff access is required.';
  return 'Could not load. Try again.';
};
