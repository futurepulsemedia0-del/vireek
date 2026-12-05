/**
 * Optional drug-screening step in the Talent Network hiring flow — pure logic.
 *
 * Vendor-agnostic and deliberately minimal: a status and a consent date. Results, substances, lab or vendor
 * names, documents and notes are never collected here. The status is NOT part of the hire gate and never
 * produces a rejection, an "adverse" step or advice. TODO(counsel): timing, notice and consent wording,
 * retention and adverse-action rules differ by jurisdiction; see docs/hr/drug-screening.md.
 *
 * The database is the authority (supabase/migrations/20290312000100_talent_drug_screening.sql). This file
 * mirrors its rules so the form can explain a problem before a request is sent.
 */

import { diffDays, isValidIsoDate } from '@/lib/hrOnboarding';

export type DrugScreeningStatus = 'not_required' | 'pending' | 'passed' | 'failed';
export const DRUG_SCREENING_STATUSES: readonly DrugScreeningStatus[] = ['not_required', 'pending', 'passed', 'failed'];
export const DRUG_SCREENING_LABELS: Record<DrugScreeningStatus, string> = {
  not_required: 'Not required',
  pending: 'In progress',
  passed: 'Passed',
  failed: 'Did not pass',
};

/** Applications in these stages may have a screening recorded (after a conditional offer). TODO(counsel): confirm per jurisdiction. */
export const SCREENING_ELIGIBLE_STAGES: readonly string[] = ['offer', 'hired'];
export const MAX_FORM_REF_LENGTH = 40;
/** How far back a consent date may be, in days. Mirrors the database CHECK in talent_set_drug_screening(). */
export const MAX_CONSENT_AGE_DAYS = 366;

export interface DrugScreening {
  applicationId: string;
  applicationStatus: string;
  status: DrugScreeningStatus;
  consentOn: string | null;
  consentFormRef: string | null;
  statusChangedAt: string | null;
}

const isStatus = (v: unknown): v is DrugScreeningStatus => typeof v === 'string' && (DRUG_SCREENING_STATUSES as readonly string[]).includes(v);
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v : null);

export const canRecordScreening = (applicationStatus: string): boolean => SCREENING_ELIGIBLE_STAGES.includes(applicationStatus);

/** Never trusts a row it has not checked. Returns null for anything unusable. */
export function normalizeDrugScreening(row: unknown): DrugScreening | null {
  const r = row as Record<string, unknown> | null;
  const applicationId = str(r?.application_id);
  const status = r?.status;
  if (!applicationId || !isStatus(status)) return null;
  const consent = r?.consent_on;
  return {
    applicationId,
    applicationStatus: str(r?.application_status) ?? '',
    status,
    consentOn: isValidIsoDate(consent) ? consent : null,
    consentFormRef: str(r?.consent_form_ref),
    statusChangedAt: str(r?.status_changed_at),
  };
}

export interface ScreeningInput {
  status: DrugScreeningStatus;
  /** Consent date typed in the form (may be empty when one is already on file). */
  consentOn: string;
  consentFormRef: string;
}

export interface ScreeningErrors {
  status?: string;
  consentOn?: string;
  consentFormRef?: string;
}

/**
 * @param existingConsentOn consent date already on file for this application, if any
 * @param today             local calendar day, "YYYY-MM-DD"
 */
export function validateScreening(
  input: ScreeningInput,
  ctx: { applicationStatus: string; existingConsentOn: string | null; today: string },
): ScreeningErrors {
  const errors: ScreeningErrors = {};
  if (!isStatus(input.status)) {
    errors.status = 'Choose a status.';
    return errors;
  }
  if (input.status !== 'not_required' && !canRecordScreening(ctx.applicationStatus)) {
    errors.status = 'A screening can only be recorded after a conditional offer.';
  }
  const typed = input.consentOn.trim();
  if (typed !== '') {
    if (!isValidIsoDate(typed)) errors.consentOn = 'Enter the date the candidate gave consent.';
    else if (diffDays(ctx.today, typed) > 1) errors.consentOn = 'The consent date cannot be in the future.';
    else if (diffDays(typed, ctx.today) > MAX_CONSENT_AGE_DAYS) errors.consentOn = 'The consent date is more than a year old. Obtain fresh consent first.';
  } else if (input.status !== 'not_required' && !ctx.existingConsentOn) {
    errors.consentOn = 'Record the date the candidate gave consent before recording a screening.';
  }
  if (input.consentFormRef.trim().length > MAX_FORM_REF_LENGTH) errors.consentFormRef = `Keep the form reference under ${MAX_FORM_REF_LENGTH} characters.`;
  return errors;
}

export const hasScreeningErrors = (e: ScreeningErrors): boolean => Object.keys(e).length > 0;

/** Plain-language message for a Supabase / Postgres error from the screening RPCs. */
export function describeDrugScreeningError(error: unknown): string {
  const e = (error && typeof error === 'object' ? error : {}) as { message?: unknown; details?: unknown; code?: unknown };
  const text = `${typeof e.message === 'string' ? e.message : ''} ${typeof e.details === 'string' ? e.details : ''}`.toLowerCase();
  if (text.includes('failed to fetch') || text.includes('networkerror') || text.includes('network request failed')) return 'Network problem. Check your connection and try again.';
  if (text.includes('drug_screening_forbidden')) return 'Only the account owner can view or record drug-screening status.';
  if (text.includes('drug_screening_after_offer_only')) return 'A screening can only be recorded after a conditional offer.';
  if (text.includes('drug_screening_consent_required')) return 'Record the date the candidate gave consent first.';
  if (text.includes('drug_screening_invalid_consent_date')) return 'The consent date must be within the past year and not in the future.';
  if (text.includes('drug_screening_invalid_status')) return 'Choose a valid status.';
  if (text.includes('drug_screening_invalid_form_ref')) return `Keep the form reference under ${MAX_FORM_REF_LENGTH} characters.`;
  if (e.code === '42501') return 'Only the account owner can view or record drug-screening status.';
  return 'Something went wrong. Please try again.';
}
