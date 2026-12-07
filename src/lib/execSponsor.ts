/**
 * Executive sponsor program — pure logic (no I/O).
 * Data lives in the staff-only table `staff_account_sponsors`
 * (supabase/migrations/20290315000000_exec_sponsor.sql). Program rules: docs/cs/executive-sponsor-program.md.
 */

/** Mirrors public._exec_sponsor_cadence_days(); src/lib/execSponsor.test.ts fails if they differ. TODO(owner): confirm cadence. */
export const EXEC_SPONSOR_CADENCE_DAYS = 90;
export const EXEC_SPONSOR_DUE_SOON_DAYS = 14;
export const EXEC_SPONSOR_NAME_MAX = 120;
export const EXEC_SPONSOR_ROLE_MAX = 120;
export const EXEC_SPONSOR_NOTE_MAX = 500;

const DAY_MS = 86_400_000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type SponsorStatus = 'overdue' | 'due_soon' | 'ok';

export interface ExecSponsor {
  accountId: string;
  accountLabel: string;
  name: string;
  role: string;
  lastTouchAt: string | null;
  assignedAt: string;
  nextDueAt: string;
  note: string | null;
}

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v : null);
const validIso = (v: string | null): v is string => v !== null && Number.isFinite(Date.parse(v));

/** Accepts one row from staff_get_exec_sponsor / staff_list_exec_sponsors. Returns null for anything malformed. */
export function parseExecSponsor(raw: unknown): ExecSponsor | null {
  const o = (raw ?? {}) as Record<string, unknown>;
  const accountId = str(o.account_id);
  const name = str(o.sponsor_name);
  const role = str(o.sponsor_role);
  const assignedAt = str(o.assigned_at);
  const nextDueAt = str(o.next_due_at);
  if (!accountId || !UUID_RE.test(accountId) || !name || !role || !validIso(assignedAt) || !validIso(nextDueAt)) return null;
  const lastTouch = str(o.last_touch_at);
  return {
    accountId,
    accountLabel: str(o.company_name) ?? str(o.email) ?? 'Account',
    name,
    role,
    lastTouchAt: validIso(lastTouch) ? lastTouch : null,
    assignedAt,
    nextDueAt,
    note: str(o.last_touch_note),
  };
}

export function parseExecSponsors(raw: unknown): ExecSponsor[] {
  const list = (raw as { sponsors?: unknown } | null)?.sponsors;
  if (!Array.isArray(list)) return [];
  return list.map(parseExecSponsor).filter((s): s is ExecSponsor => s !== null);
}

/** Whole days until the touchpoint is due (negative = overdue). */
export function sponsorStatus(nextDueAt: string, now: Date = new Date()): { status: SponsorStatus; days: number } {
  const t = Date.parse(nextDueAt);
  if (!Number.isFinite(t)) return { status: 'ok', days: 0 };
  const diff = t - now.getTime();
  const days = diff < 0 ? -Math.max(1, Math.floor(-diff / DAY_MS)) : Math.floor(diff / DAY_MS);
  if (diff < 0) return { status: 'overdue', days };
  return { status: days <= EXEC_SPONSOR_DUE_SOON_DAYS ? 'due_soon' : 'ok', days };
}

export function statusText(s: { status: SponsorStatus; days: number }): string {
  if (s.status === 'overdue') return `Touchpoint overdue by ${-s.days}d`;
  if (s.days === 0) return 'Touchpoint due today';
  return s.status === 'due_soon' ? `Touchpoint due in ${s.days}d` : `Next touchpoint in ${s.days}d`;
}

/** Overdue first (most overdue first), then due soon, then ok. Ties by label. Does not mutate the input. */
export function sortByUrgency(rows: ExecSponsor[], now: Date = new Date()): ExecSponsor[] {
  const rank: Record<SponsorStatus, number> = { overdue: 0, due_soon: 1, ok: 2 };
  return rows
    .map((r) => ({ r, s: sponsorStatus(r.nextDueAt, now) }))
    .sort((a, b) => rank[a.s.status] - rank[b.s.status] || a.s.days - b.s.days || a.r.accountLabel.localeCompare(b.r.accountLabel))
    .map((x) => x.r);
}

export function reminderRows(rows: ExecSponsor[], now: Date = new Date()): ExecSponsor[] {
  return sortByUrgency(rows, now).filter((r) => sponsorStatus(r.nextDueAt, now).status !== 'ok');
}

export type SponsorInputResult = { ok: true; name: string; role: string } | { ok: false; error: 'name_required' | 'role_required' | 'name_too_long' | 'role_too_long' };

export function validateSponsorInput(input: { name: string; role: string }): SponsorInputResult {
  const name = input.name.replace(/\s+/g, ' ').trim();
  const role = input.role.replace(/\s+/g, ' ').trim();
  if (!name) return { ok: false, error: 'name_required' };
  if (!role) return { ok: false, error: 'role_required' };
  if (name.length > EXEC_SPONSOR_NAME_MAX) return { ok: false, error: 'name_too_long' };
  if (role.length > EXEC_SPONSOR_ROLE_MAX) return { ok: false, error: 'role_too_long' };
  return { ok: true, name, role };
}

export const SPONSOR_INPUT_ERRORS: Record<Exclude<SponsorInputResult, { ok: true }>['error'], string> = {
  name_required: 'Enter the sponsor’s name.',
  role_required: 'Enter the sponsor’s role.',
  name_too_long: `Name must be ${EXEC_SPONSOR_NAME_MAX} characters or fewer.`,
  role_too_long: `Role must be ${EXEC_SPONSOR_ROLE_MAX} characters or fewer.`,
};
