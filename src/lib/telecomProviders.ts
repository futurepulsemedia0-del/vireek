/**
 * Telecom provider register: pure logic (no I/O). Tracks each provider's Robocall Mitigation Database (RMD) filing
 * and STIR/SHAKEN attestation level as ENTERED by staff. Nothing here knows or guesses a provider's real status.
 * TODO(counsel): whether Vireek itself must also file (docs/compliance/rmd.md).
 */

export const RMD_STATUSES = ['not_checked', 'listed', 'not_listed', 'not_applicable'] as const;
export const ATTESTATION_LEVELS = ['unknown', 'A', 'B', 'C', 'mixed', 'not_applicable'] as const;
export type RmdStatus = (typeof RMD_STATUSES)[number];
export type AttestationLevel = (typeof ATTESTATION_LEVELS)[number];

export const RMD_STATUS_LABEL: Record<RmdStatus, string> = {
  not_checked: 'Not checked',
  listed: 'Listed (verified)',
  not_listed: 'Not listed',
  not_applicable: 'Not applicable',
};
export const ATTESTATION_LABEL: Record<AttestationLevel, string> = {
  unknown: 'Unknown',
  A: 'A',
  B: 'B',
  C: 'C',
  mixed: 'Mixed (varies by number)',
  not_applicable: 'Not applicable',
};

export interface ProviderRow {
  id: string;
  provider_name: string;
  used_for: string | null;
  rmd_number: string | null;
  rmd_status: RmdStatus;
  rmd_verified_on: string | null;
  rmd_evidence_ref: string | null;
  attestation_level: AttestationLevel;
  attestation_checked_on: string | null;
  attestation_evidence_ref: string | null;
  reverify_days: number;
  contract_ref: string | null;
  owner: string | null;
  notes: string | null;
  updated_at: string;
  updated_by: string | null;
}

// ------------------------------------------------------------------ dates (UTC, day precision)
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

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

// ------------------------------------------------------------------ attention level

export type AttentionLevel = 'not_listed' | 'reverify_due' | 'unchecked' | 'attestation_unknown' | 'ok' | 'none';

export const ATTENTION_RANK: Record<AttentionLevel, number> = {
  not_listed: 0, reverify_due: 1, unchecked: 2, attestation_unknown: 3, ok: 4, none: 5,
};
export const ATTENTION_LABEL: Record<AttentionLevel, string> = {
  not_listed: 'Not listed: escalate',
  reverify_due: 'Re-verify RMD entry',
  unchecked: 'RMD not checked',
  attestation_unknown: 'Attestation unknown',
  ok: 'OK',
  none: 'No action',
};
export const NEEDS_ACTION: ReadonlySet<AttentionLevel> = new Set<AttentionLevel>(['not_listed', 'reverify_due', 'unchecked', 'attestation_unknown']);

export interface Attention { level: AttentionLevel; reverifyOn: string | null }

/** Date (YYYY-MM-DD) that is `days` after `isoDate`, or null if `isoDate` is invalid. */
export function addDays(isoDate: string, days: number): string | null {
  const n = dayNumber(isoDate);
  return n === null ? null : new Date((n + days) * 86_400_000).toISOString().slice(0, 10);
}

export function attentionFor(
  row: Pick<ProviderRow, 'rmd_status' | 'rmd_verified_on' | 'reverify_days' | 'attestation_level'>,
  today: string,
): Attention {
  switch (row.rmd_status) {
    case 'not_applicable': return { level: 'none', reverifyOn: null };
    case 'not_listed': return { level: 'not_listed', reverifyOn: null };
    case 'not_checked': return { level: 'unchecked', reverifyOn: null };
    default: {
      const reverifyOn = row.rmd_verified_on ? addDays(row.rmd_verified_on, row.reverify_days) : null;
      const todayN = dayNumber(today);
      // A "listed" row without a usable verification date cannot be trusted: treat it as due.
      if (reverifyOn === null || todayN === null || (dayNumber(reverifyOn) as number) < todayN) return { level: 'reverify_due', reverifyOn };
      if (row.attestation_level === 'unknown') return { level: 'attestation_unknown', reverifyOn };
      return { level: 'ok', reverifyOn };
    }
  }
}

export function sortByAttention(rows: readonly ProviderRow[], today: string): ProviderRow[] {
  return [...rows].sort((a, b) => {
    const d = ATTENTION_RANK[attentionFor(a, today).level] - ATTENTION_RANK[attentionFor(b, today).level];
    return d !== 0 ? d : a.provider_name.localeCompare(b.provider_name);
  });
}

export function countNeedingAction(rows: readonly ProviderRow[], today: string): number {
  return rows.filter((r) => NEEDS_ACTION.has(attentionFor(r, today).level)).length;
}

// ------------------------------------------------------------------ editing

export interface Draft {
  id: string;
  provider_name: string;
  used_for: string;
  rmd_number: string;
  rmd_status: RmdStatus;
  rmd_verified_on: string;
  rmd_evidence_ref: string;
  attestation_level: AttestationLevel;
  attestation_checked_on: string;
  attestation_evidence_ref: string;
  reverify_days: string;
  contract_ref: string;
  owner: string;
  notes: string;
}

export type DraftErrorKey =
  | 'name_required' | 'number_format' | 'listed_needs_number' | 'listed_needs_date' | 'listed_needs_evidence'
  | 'na_needs_reason' | 'date_invalid' | 'date_future' | 'reverify_invalid' | 'too_long';
export type DraftErrors = Partial<Record<keyof Draft, DraftErrorKey>>;

export const DRAFT_MESSAGES: Record<DraftErrorKey, string> = {
  name_required: 'Enter the provider name (2 to 120 characters).',
  number_format: 'Use letters, digits, spaces and . _ - / only (max 40).',
  listed_needs_number: 'Enter the RMD number exactly as shown in the database entry.',
  listed_needs_date: 'Enter the date you checked the database.',
  listed_needs_evidence: 'Say where the proof is kept (link, screenshot name or ticket).',
  na_needs_reason: 'Explain in Notes why RMD does not apply (counsel answer).',
  date_invalid: 'Use a real date (YYYY-MM-DD).',
  date_future: 'A check cannot be dated in the future.',
  reverify_invalid: 'Enter a whole number of days from 1 to 730.',
  too_long: 'Too long.',
};

export const toDraft = (r: ProviderRow): Draft => ({
  id: r.id,
  provider_name: r.provider_name,
  used_for: r.used_for ?? '',
  rmd_number: r.rmd_number ?? '',
  rmd_status: r.rmd_status,
  rmd_verified_on: r.rmd_verified_on ?? '',
  rmd_evidence_ref: r.rmd_evidence_ref ?? '',
  attestation_level: r.attestation_level,
  attestation_checked_on: r.attestation_checked_on ?? '',
  attestation_evidence_ref: r.attestation_evidence_ref ?? '',
  reverify_days: String(r.reverify_days),
  contract_ref: r.contract_ref ?? '',
  owner: r.owner ?? '',
  notes: r.notes ?? '',
});

const NUMBER_RE = /^[A-Za-z0-9 ._/-]+$/;
const LIMITS: ReadonlyArray<[keyof Draft, number]> = [
  ['used_for', 300], ['rmd_evidence_ref', 500], ['attestation_evidence_ref', 500], ['contract_ref', 200], ['owner', 120], ['notes', 2000],
];

export function validateDraft(d: Draft, today: string): DraftErrors {
  const e: DraftErrors = {};
  const name = d.provider_name.trim();
  if (name.length < 2 || name.length > 120) e.provider_name = 'name_required';

  const num = d.rmd_number.trim();
  if (num !== '' && (num.length > 40 || !NUMBER_RE.test(num))) e.rmd_number = 'number_format';

  for (const k of ['rmd_verified_on', 'attestation_checked_on'] as const) {
    if (d[k] !== '' && dayNumber(d[k]) === null) e[k] = 'date_invalid';
    else if (d[k] !== '' && (dayNumber(d[k]) as number) > (dayNumber(today) as number)) e[k] = 'date_future';
  }

  if (d.rmd_status === 'listed') {
    if (num === '' && !e.rmd_number) e.rmd_number = 'listed_needs_number';
    if (d.rmd_verified_on.trim() === '') e.rmd_verified_on = 'listed_needs_date';
    if (d.rmd_evidence_ref.trim() === '') e.rmd_evidence_ref = 'listed_needs_evidence';
  }
  if (d.rmd_status === 'not_applicable' && d.notes.trim() === '') e.notes = 'na_needs_reason';

  const rv = d.reverify_days.trim();
  if (!/^\d{1,3}$/.test(rv) || Number(rv) < 1 || Number(rv) > 730) e.reverify_days = 'reverify_invalid';

  for (const [k, max] of LIMITS) if (d[k].trim().length > max) e[k] = 'too_long';
  return e;
}

/** Column values for an UPDATE. Call only after validateDraft returned no errors. */
export function draftToPatch(d: Draft) {
  const nz = (s: string) => (s.trim() === '' ? null : s.trim());
  return {
    provider_name: d.provider_name.trim(),
    used_for: nz(d.used_for),
    rmd_number: nz(d.rmd_number),
    rmd_status: d.rmd_status,
    rmd_verified_on: nz(d.rmd_verified_on),
    rmd_evidence_ref: nz(d.rmd_evidence_ref),
    attestation_level: d.attestation_level,
    attestation_checked_on: nz(d.attestation_checked_on),
    attestation_evidence_ref: nz(d.attestation_evidence_ref),
    reverify_days: Number(d.reverify_days.trim()),
    contract_ref: nz(d.contract_ref),
    owner: nz(d.owner),
    notes: nz(d.notes),
  };
}
