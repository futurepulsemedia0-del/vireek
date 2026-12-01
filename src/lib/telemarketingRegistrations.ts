/**
 * Telemarketing registration & bond tracker: pure logic (no I/O).
 *
 * The tracker stores what staff and counsel enter. Nothing here decides which state requires what:
 * every legal field starts as 'unknown' and stays that way until a person fills it in.
 * TODO(counsel): requirement / legal_basis / counsel_reviewed_on for each state.
 */

export const REQUIREMENTS = ['unknown', 'none', 'registration', 'bond', 'registration_and_bond'] as const;
export const RESPONSIBLE_PARTIES = ['undetermined', 'vireek', 'customer', 'shared'] as const;
export const REG_STATUSES = ['not_assessed', 'not_required', 'required_not_started', 'in_progress', 'active', 'lapsed'] as const;

export type Requirement = (typeof REQUIREMENTS)[number];
export type ResponsibleParty = (typeof RESPONSIBLE_PARTIES)[number];
export type RegStatus = (typeof REG_STATUSES)[number];

export const REQUIREMENT_LABEL: Record<Requirement, string> = {
  unknown: 'Unknown (not reviewed)',
  none: 'None',
  registration: 'Registration',
  bond: 'Bond',
  registration_and_bond: 'Registration and bond',
};
export const RESPONSIBLE_LABEL: Record<ResponsibleParty, string> = {
  undetermined: 'Undetermined',
  vireek: 'Vireek',
  customer: 'Customer',
  shared: 'Shared',
};
export const STATUS_LABEL: Record<RegStatus, string> = {
  not_assessed: 'Not assessed',
  not_required: 'Not required',
  required_not_started: 'Required, not started',
  in_progress: 'In progress',
  active: 'Active',
  lapsed: 'Lapsed',
};

export interface RegistrationRow {
  id: string;
  state_code: string;
  requirement: Requirement;
  responsible_party: ResponsibleParty;
  status: RegStatus;
  registration_number: string | null;
  effective_on: string | null;
  expires_on: string | null;
  bond_amount_cents: number | null;
  bond_expires_on: string | null;
  reminder_days: number;
  owner: string | null;
  legal_basis: string | null;
  counsel_reviewed_on: string | null;
  notes: string | null;
  updated_at: string;
  updated_by: string | null;
}

export const US_STATES: Readonly<Record<string, string>> = Object.freeze({
  AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut',
  DE: 'Delaware', DC: 'District of Columbia', FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois',
  IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland',
  MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana',
  NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico', NY: 'New York',
  NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania',
  RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah',
  VT: 'Vermont', VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming',
});

export const stateName = (code: string): string => US_STATES[code] ?? code;

// ------------------------------------------------------------------ dates (UTC, day precision)

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** 'YYYY-MM-DD' -> days since the epoch, or null when it is not a real calendar date. */
export function dayNumber(s: string | null | undefined): number | null {
  if (!s) return null;
  const m = DATE_RE.exec(s);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = Date.UTC(y, mo - 1, d);
  const back = new Date(t);
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) return null;
  return Math.round(t / 86_400_000);
}

export const todayUtc = (now: Date = new Date()): string => now.toISOString().slice(0, 10);

// ------------------------------------------------------------------ reminders

export type ReminderLevel =
  | 'overdue' | 'lapsed' | 'due_soon' | 'needs_decision' | 'needs_expiry' | 'needs_assessment' | 'open' | 'ok' | 'none';

export interface Reminder { level: ReminderLevel; dueOn: string | null; daysLeft: number | null }

/** Lower = more urgent. Used to sort the reminder list. */
export const LEVEL_RANK: Record<ReminderLevel, number> = {
  overdue: 0, lapsed: 1, due_soon: 2, needs_decision: 3, needs_expiry: 4, needs_assessment: 5, open: 6, ok: 7, none: 8,
};

export const LEVEL_LABEL: Record<ReminderLevel, string> = {
  overdue: 'Overdue',
  lapsed: 'Lapsed',
  due_soon: 'Due soon',
  needs_decision: 'Needs owner decision',
  needs_expiry: 'Expiry date missing',
  needs_assessment: 'Not assessed',
  open: 'In progress',
  ok: 'OK',
  none: 'No action',
};

/** Reminder levels that call for someone to act now. */
export const ACTIONABLE: ReadonlySet<ReminderLevel> = new Set<ReminderLevel>(['overdue', 'lapsed', 'due_soon', 'needs_decision', 'needs_expiry']);

/** The earlier of the registration expiry and the bond expiry (either may be missing). */
export function earliestDue(expiresOn: string | null, bondExpiresOn: string | null): string | null {
  const a = dayNumber(expiresOn) === null ? null : expiresOn;
  const b = dayNumber(bondExpiresOn) === null ? null : bondExpiresOn;
  if (a && b) return (dayNumber(a) as number) <= (dayNumber(b) as number) ? a : b;
  return a ?? b;
}

export function reminderFor(
  row: Pick<RegistrationRow, 'status' | 'requirement' | 'responsible_party' | 'expires_on' | 'bond_expires_on' | 'reminder_days'>,
  today: string,
): Reminder {
  const dueOn = earliestDue(row.expires_on, row.bond_expires_on);
  const todayN = dayNumber(today);
  const base = { dueOn, daysLeft: null as number | null };

  switch (row.status) {
    case 'not_required': return { level: 'none', dueOn: null, daysLeft: null };
    case 'not_assessed': return { level: 'needs_assessment', ...base };
    case 'lapsed': return { level: 'lapsed', ...base };
    case 'active': {
      if (!dueOn || todayN === null) return { level: 'needs_expiry', ...base };
      const daysLeft = (dayNumber(dueOn) as number) - todayN;
      if (daysLeft < 0) return { level: 'overdue', dueOn, daysLeft };
      if (daysLeft <= row.reminder_days) return { level: 'due_soon', dueOn, daysLeft };
      return { level: 'ok', dueOn, daysLeft };
    }
    default:
      // required_not_started / in_progress
      if (row.responsible_party === 'undetermined') return { level: 'needs_decision', ...base };
      return { level: 'open', ...base };
  }
}

export interface Summary { total: number; actionable: number; byLevel: Record<ReminderLevel, number> }

export function summarize(rows: readonly RegistrationRow[], today: string): Summary {
  const byLevel = Object.fromEntries((Object.keys(LEVEL_RANK) as ReminderLevel[]).map((k) => [k, 0])) as Record<ReminderLevel, number>;
  let actionable = 0;
  for (const r of rows) {
    const { level } = reminderFor(r, today);
    byLevel[level] += 1;
    if (ACTIONABLE.has(level)) actionable += 1;
  }
  return { total: rows.length, actionable, byLevel };
}

/** Rows sorted by urgency, then by earliest due date, then by state code. */
export function sortByUrgency(rows: readonly RegistrationRow[], today: string): RegistrationRow[] {
  return [...rows].sort((a, b) => {
    const ra = reminderFor(a, today);
    const rb = reminderFor(b, today);
    if (LEVEL_RANK[ra.level] !== LEVEL_RANK[rb.level]) return LEVEL_RANK[ra.level] - LEVEL_RANK[rb.level];
    const da = ra.dueOn ? (dayNumber(ra.dueOn) as number) : Infinity;
    const db = rb.dueOn ? (dayNumber(rb.dueOn) as number) : Infinity;
    if (da !== db) return da - db;
    return a.state_code.localeCompare(b.state_code);
  });
}

// ------------------------------------------------------------------ editing

export interface Draft {
  id: string;
  state_code: string;
  requirement: Requirement;
  responsible_party: ResponsibleParty;
  status: RegStatus;
  registration_number: string;
  effective_on: string;
  expires_on: string;
  bond_amount: string; // dollars as typed, e.g. "10,000" or "10000.50"
  bond_expires_on: string;
  reminder_days: string;
  owner: string;
  legal_basis: string;
  counsel_reviewed_on: string;
  notes: string;
}

export type DraftErrorKey =
  | 'requirement_required' | 'requirement_not_none' | 'number_required' | 'date_invalid' | 'dates_order'
  | 'bond_invalid' | 'reminder_invalid' | 'too_long';
export type DraftErrors = Partial<Record<keyof Draft, DraftErrorKey>>;

export const DRAFT_MESSAGES: Record<DraftErrorKey, string> = {
  requirement_required: 'Choose what this state requires (counsel decision) before using this status.',
  requirement_not_none: 'Status "Not required" needs the requirement set to "None".',
  number_required: 'Enter the registration number for an active registration.',
  date_invalid: 'Use a real date (YYYY-MM-DD).',
  dates_order: 'Expiry cannot be before the effective date.',
  bond_invalid: 'Enter a dollar amount like 10000 or 10,000.50.',
  reminder_invalid: 'Enter a whole number of days from 1 to 365.',
  too_long: 'Too long.',
};

export const toDraft = (r: RegistrationRow): Draft => ({
  id: r.id,
  state_code: r.state_code,
  requirement: r.requirement,
  responsible_party: r.responsible_party,
  status: r.status,
  registration_number: r.registration_number ?? '',
  effective_on: r.effective_on ?? '',
  expires_on: r.expires_on ?? '',
  bond_amount: r.bond_amount_cents === null ? '' : (r.bond_amount_cents / 100).toFixed(2),
  bond_expires_on: r.bond_expires_on ?? '',
  reminder_days: String(r.reminder_days),
  owner: r.owner ?? '',
  legal_basis: r.legal_basis ?? '',
  counsel_reviewed_on: r.counsel_reviewed_on ?? '',
  notes: r.notes ?? '',
});

/** "10,000.50" -> 1000050. Returns null for empty, NaN for invalid. Max 2 decimals, at most 21,474,836.47. */
export function dollarsToCents(input: string): number | null {
  const s = input.trim().replace(/,/g, '');
  if (s === '') return null;
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return Number.NaN;
  const cents = Math.round(Number(s) * 100);
  return cents > 2_147_483_647 ? Number.NaN : cents;
}

const NEEDS_REGISTRATION = new Set<Requirement>(['registration', 'registration_and_bond']);
const APPLIES = new Set<RegStatus>(['required_not_started', 'in_progress', 'active', 'lapsed']);

export function validateDraft(d: Draft): DraftErrors {
  const e: DraftErrors = {};
  if (APPLIES.has(d.status) && (d.requirement === 'unknown' || d.requirement === 'none')) e.requirement = 'requirement_required';
  if (d.status === 'not_required' && d.requirement !== 'none') e.requirement = 'requirement_not_none';
  if (d.status === 'active' && NEEDS_REGISTRATION.has(d.requirement) && d.registration_number.trim() === '') e.registration_number = 'number_required';

  for (const k of ['effective_on', 'expires_on', 'bond_expires_on', 'counsel_reviewed_on'] as const) {
    if (d[k] !== '' && dayNumber(d[k]) === null) e[k] = 'date_invalid';
  }
  const eff = dayNumber(d.effective_on);
  const exp = dayNumber(d.expires_on);
  if (!e.expires_on && eff !== null && exp !== null && exp < eff) e.expires_on = 'dates_order';

  if (Number.isNaN(dollarsToCents(d.bond_amount))) e.bond_amount = 'bond_invalid';

  const rd = d.reminder_days.trim();
  if (!/^\d{1,3}$/.test(rd) || Number(rd) < 1 || Number(rd) > 365) e.reminder_days = 'reminder_invalid';

  if (d.registration_number.trim().length > 80) e.registration_number = 'too_long';
  if (d.owner.trim().length > 120) e.owner = 'too_long';
  if (d.legal_basis.trim().length > 500) e.legal_basis = 'too_long';
  if (d.notes.trim().length > 2000) e.notes = 'too_long';
  return e;
}

/** Column values for an UPDATE. Call only after validateDraft returned no errors. */
export function draftToPatch(d: Draft) {
  const nz = (s: string) => (s.trim() === '' ? null : s.trim());
  return {
    requirement: d.requirement,
    responsible_party: d.responsible_party,
    status: d.status,
    registration_number: nz(d.registration_number),
    effective_on: nz(d.effective_on),
    expires_on: nz(d.expires_on),
    bond_amount_cents: dollarsToCents(d.bond_amount),
    bond_expires_on: nz(d.bond_expires_on),
    reminder_days: Number(d.reminder_days.trim()),
    owner: nz(d.owner),
    legal_basis: nz(d.legal_basis),
    counsel_reviewed_on: nz(d.counsel_reviewed_on),
    notes: nz(d.notes),
  };
}
