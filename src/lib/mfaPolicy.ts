// Pure helpers for the staff MFA policy / break-glass console (/staff/mfa-policy). No network, no React.
// The server (mfa_policy_update, mfa_break_glass_grant, ...) re-validates everything; this gives instant feedback.

export const LOCKED_MFA_ROLES = ['owner', 'admin', 'staff'] as const;
export const OPTIONAL_MFA_ROLES = ['technician', 'member'] as const;
export const REASON_MIN = 15;
export const REASON_MAX = 500;
export const GRACE_DAYS_MAX = 90;
export const STAFF_GRACE_DAYS_MAX = 30;
export const BREAK_GLASS_MIN_MINUTES = 5;
export const BREAK_GLASS_CAP_MINUTES = 1440;

export interface MfaPolicy {
  enforceFrom: string | null;
  graceDays: number;
  staffGraceDays: number;
  requiredRoles: string[];
  breakGlassMaxMinutes: number;
  updatedAt: string | null;
  staff: Array<{ id: string; email: string }>;
}

export type MfaAuditEventKind = 'break_glass_granted' | 'break_glass_revoked' | 'policy_changed';

export interface MfaAuditEvent {
  id: string;
  event: MfaAuditEventKind;
  actorEmail: string | null;
  subjectUserId: string | null;
  subjectEmail: string | null;
  grantId: string | null;
  reason: string;
  expiresAt: string | null;
  createdAt: string;
}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const str = (x: unknown): string | null => (typeof x === 'string' && x.length > 0 ? x : null);
const int = (x: unknown, fallback: number): number => (typeof x === 'number' && Number.isInteger(x) ? x : fallback);

export function parseMfaPolicy(raw: unknown): MfaPolicy | null {
  if (!isObj(raw)) return null;
  const roles = Array.isArray(raw.mfa_required_roles) ? raw.mfa_required_roles.filter((r): r is string => typeof r === 'string') : [];
  const staff = Array.isArray(raw.staff)
    ? raw.staff.flatMap((s) => (isObj(s) && typeof s.id === 'string' && typeof s.email === 'string' ? [{ id: s.id, email: s.email }] : []))
    : [];
  return {
    enforceFrom: str(raw.enforce_from),
    graceDays: int(raw.grace_days, 14),
    staffGraceDays: int(raw.staff_grace_days, 0),
    requiredRoles: [...new Set([...LOCKED_MFA_ROLES, ...roles])],
    breakGlassMaxMinutes: int(raw.break_glass_max_minutes, 240),
    updatedAt: str(raw.updated_at),
    staff,
  };
}

export function parseAuditEvents(rows: unknown): MfaAuditEvent[] {
  if (!Array.isArray(rows)) return [];
  const kinds: MfaAuditEventKind[] = ['break_glass_granted', 'break_glass_revoked', 'policy_changed'];
  return rows.flatMap((r) => {
    if (!isObj(r) || typeof r.id !== 'string' || typeof r.created_at !== 'string') return [];
    if (!kinds.includes(r.event as MfaAuditEventKind)) return [];
    return [
      {
        id: r.id,
        event: r.event as MfaAuditEventKind,
        actorEmail: str(r.actor_email),
        subjectUserId: str(r.subject_user_id),
        subjectEmail: str(r.subject_email),
        grantId: str(r.grant_id),
        reason: typeof r.reason === 'string' ? r.reason : '',
        expiresAt: str(r.expires_at),
        createdAt: r.created_at,
      },
    ];
  });
}

/** Grants that are still in force: granted, not expired at `now`, not revoked. Mirrors the SQL in mfa_enforcement_state(). */
export function activeGrants(events: MfaAuditEvent[], now: Date): MfaAuditEvent[] {
  const revoked = new Set(events.filter((e) => e.event === 'break_glass_revoked' && e.grantId).map((e) => e.grantId as string));
  return events
    .filter((e) => e.event === 'break_glass_granted' && !revoked.has(e.id) && e.expiresAt !== null && Date.parse(e.expiresAt) > now.getTime())
    .sort((a, b) => Date.parse(a.expiresAt as string) - Date.parse(b.expiresAt as string));
}

export type EnforcementMode = 'keep' | 'off' | 'now' | 'scheduled';

export interface PolicyForm {
  mode: EnforcementMode;
  scheduledAt: string; // value of <input type="datetime-local">
  graceDays: string;
  staffGraceDays: string;
  roles: string[];
  breakGlassMaxMinutes: string;
}

export type PolicyPatch = Record<string, unknown>;
export type PatchResult = { ok: true; patch: PolicyPatch } | { ok: false; errors: Partial<Record<keyof PolicyForm, string>> };

const parseWhole = (v: string, min: number, max: number): number | null => {
  if (!/^\d{1,5}$/.test(v.trim())) return null;
  const n = Number(v.trim());
  return n >= min && n <= max ? n : null;
};

/** Only the fields that actually changed are sent, so an unrelated save can never overwrite a concurrent edit. */
export function buildPolicyPatch(form: PolicyForm, current: MfaPolicy, now: Date): PatchResult {
  const errors: Partial<Record<keyof PolicyForm, string>> = {};
  const patch: PolicyPatch = {};

  if (form.mode === 'off') {
    if (current.enforceFrom !== null) patch.enforce_from = null;
  } else if (form.mode === 'now') {
    patch.enforce_from = now.toISOString();
  } else if (form.mode === 'scheduled') {
    const t = Date.parse(form.scheduledAt);
    if (!form.scheduledAt || Number.isNaN(t)) errors.scheduledAt = 'Choose a valid date and time.';
    else if (t < now.getTime()) errors.scheduledAt = 'Pick a time in the future, or choose “Enforce now”.';
    else patch.enforce_from = new Date(t).toISOString();
  }

  const grace = parseWhole(form.graceDays, 0, GRACE_DAYS_MAX);
  if (grace === null) errors.graceDays = `Whole number of days from 0 to ${GRACE_DAYS_MAX}.`;
  else if (grace !== current.graceDays) patch.grace_days = grace;

  const staffGrace = parseWhole(form.staffGraceDays, 0, STAFF_GRACE_DAYS_MAX);
  if (staffGrace === null) errors.staffGraceDays = `Whole number of days from 0 to ${STAFF_GRACE_DAYS_MAX}.`;
  else if (staffGrace !== current.staffGraceDays) patch.staff_grace_days = staffGrace;

  const max = parseWhole(form.breakGlassMaxMinutes, BREAK_GLASS_MIN_MINUTES, BREAK_GLASS_CAP_MINUTES);
  if (max === null) errors.breakGlassMaxMinutes = `Whole number of minutes from ${BREAK_GLASS_MIN_MINUTES} to ${BREAK_GLASS_CAP_MINUTES}.`;
  else if (max !== current.breakGlassMaxMinutes) patch.break_glass_max_minutes = max;

  const allowed: string[] = [...LOCKED_MFA_ROLES, ...OPTIONAL_MFA_ROLES];
  const roles = [...new Set([...LOCKED_MFA_ROLES, ...form.roles.filter((r) => allowed.includes(r))])].sort();
  const same = roles.length === current.requiredRoles.length && [...current.requiredRoles].sort().every((r, i) => r === roles[i]);
  if (!same) patch.mfa_required_roles = roles;

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, patch };
}

export interface GrantInput {
  subjectId: string;
  actorId: string | null;
  minutes: string;
  reason: string;
  maxMinutes: number;
}

export function validateGrant(i: GrantInput): Partial<Record<'subjectId' | 'minutes' | 'reason', string>> {
  const e: Partial<Record<'subjectId' | 'minutes' | 'reason', string>> = {};
  if (!i.subjectId) e.subjectId = 'Choose who needs emergency access.';
  else if (i.actorId && i.subjectId === i.actorId) e.subjectId = 'You cannot grant emergency access to yourself. Ask another staff member.';
  if (parseWhole(i.minutes, BREAK_GLASS_MIN_MINUTES, i.maxMinutes) === null) {
    e.minutes = `Whole number of minutes from ${BREAK_GLASS_MIN_MINUTES} to ${i.maxMinutes}.`;
  }
  const len = i.reason.trim().length;
  if (len < REASON_MIN || len > REASON_MAX) e.reason = `Write a reason of ${REASON_MIN} to ${REASON_MAX} characters.`;
  return e;
}

const RPC_MESSAGES: Record<string, string> = {
  forbidden: 'Staff access is required.',
  aal2_required: 'Verify with your authenticator (two-factor) first, then try again.',
  self_grant_not_allowed: 'You cannot grant emergency access to yourself. Ask another staff member.',
  subject_not_staff: 'Emergency access can only be granted to a staff account.',
  reason_required: `Write a reason of ${REASON_MIN} to ${REASON_MAX} characters.`,
  invalid_duration: 'That duration is outside the allowed range.',
  already_active: 'This person already has active emergency access.',
  too_many_grants: 'This person already received 3 grants in the last 24 hours.',
  grant_not_found: 'That grant no longer exists.',
  not_active: 'That grant has already expired or been revoked.',
  empty_patch: 'Nothing to save.',
  unknown_field: 'The change contained an unknown setting.',
  invalid_value: 'One of the values is not allowed.',
};

/** Maps a Postgres error raised by the MFA RPCs to a human message. Never echoes raw database text. */
export function mapMfaRpcError(err: { message?: string } | null | undefined): string {
  const key = (err?.message ?? '').trim();
  return RPC_MESSAGES[key] ?? 'Could not complete that. Try again.';
}
