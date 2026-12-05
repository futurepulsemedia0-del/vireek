import { describe, it, expect } from 'vitest';
import {
  DRUG_SCREENING_LABELS,
  DRUG_SCREENING_STATUSES,
  canRecordScreening,
  describeDrugScreeningError,
  hasScreeningErrors,
  normalizeDrugScreening,
  validateScreening,
  type ScreeningInput,
} from '@/lib/drugScreening';

const TODAY = '2028-06-15';
const ctx = (over: Partial<{ applicationStatus: string; existingConsentOn: string | null; today: string }> = {}) => ({
  applicationStatus: 'offer',
  existingConsentOn: null as string | null,
  today: TODAY,
  ...over,
});
const input = (over: Partial<ScreeningInput> = {}): ScreeningInput => ({ status: 'pending', consentOn: '2028-06-10', consentFormRef: '', ...over });

describe('statuses', () => {
  it('are exactly the four the database accepts, each with a label', () => {
    expect([...DRUG_SCREENING_STATUSES]).toEqual(['not_required', 'pending', 'passed', 'failed']);
    for (const s of DRUG_SCREENING_STATUSES) expect(DRUG_SCREENING_LABELS[s]).toBeTruthy();
  });
  it('carry no vendor, substance or result wording', () => {
    for (const s of DRUG_SCREENING_STATUSES) expect(/lab|panel|thc|opioid|positive|negative|vendor/i.test(DRUG_SCREENING_LABELS[s])).toBe(false);
  });
});

describe('canRecordScreening', () => {
  it('only after a conditional offer', () => {
    expect(canRecordScreening('offer')).toBe(true);
    expect(canRecordScreening('hired')).toBe(true);
    for (const s of ['submitted', 'reviewing', 'interview', 'rejected', 'withdrawn', '']) expect(canRecordScreening(s)).toBe(false);
  });
});

describe('normalizeDrugScreening', () => {
  it('accepts a valid row', () => {
    const r = normalizeDrugScreening({ application_id: 'a1', application_status: 'offer', status: 'passed', consent_on: '2028-06-10', consent_form_ref: 'v2', status_changed_at: '2028-06-11T10:00:00Z' });
    expect(r).toEqual({ applicationId: 'a1', applicationStatus: 'offer', status: 'passed', consentOn: '2028-06-10', consentFormRef: 'v2', statusChangedAt: '2028-06-11T10:00:00Z' });
  });
  it('rejects unknown statuses and missing ids', () => {
    expect(normalizeDrugScreening({ application_id: 'a1', status: 'positive' })).toBeNull();
    expect(normalizeDrugScreening({ status: 'passed' })).toBeNull();
    expect(normalizeDrugScreening(null)).toBeNull();
  });
  it('drops an invalid consent date instead of trusting it', () => {
    expect(normalizeDrugScreening({ application_id: 'a1', status: 'pending', consent_on: '2028-13-40' })?.consentOn).toBeNull();
  });
  it('does not pass through any field it does not know (no result or vendor leaks into the model)', () => {
    const r = normalizeDrugScreening({ application_id: 'a1', status: 'failed', result_detail: 'x', vendor: 'y', notes: 'z' });
    expect(Object.keys(r ?? {}).sort()).toEqual(['applicationId', 'applicationStatus', 'consentFormRef', 'consentOn', 'status', 'statusChangedAt']);
  });
});

describe('validateScreening', () => {
  it('accepts a normal pending screening after an offer', () => {
    expect(validateScreening(input(), ctx())).toEqual({});
  });
  it('rejects pending / passed / failed before a conditional offer', () => {
    for (const status of ['pending', 'passed', 'failed'] as const) {
      expect(validateScreening(input({ status }), ctx({ applicationStatus: 'interview' })).status).toBeTruthy();
    }
  });
  it('always allows clearing back to not_required', () => {
    expect(validateScreening(input({ status: 'not_required', consentOn: '' }), ctx({ applicationStatus: 'interview' }))).toEqual({});
  });
  it('requires consent before any screening, unless one is already on file', () => {
    expect(validateScreening(input({ consentOn: '' }), ctx()).consentOn).toBeTruthy();
    expect(validateScreening(input({ consentOn: '' }), ctx({ existingConsentOn: '2028-06-01' }))).toEqual({});
  });
  it('rejects a consent date in the future (beyond one day) or older than a year', () => {
    expect(validateScreening(input({ consentOn: '2028-06-16' }), ctx()).consentOn).toBeUndefined();
    expect(validateScreening(input({ consentOn: '2028-06-17' }), ctx()).consentOn).toBeTruthy();
    expect(validateScreening(input({ consentOn: '2027-06-15' }), ctx()).consentOn).toBeUndefined();
    expect(validateScreening(input({ consentOn: '2027-06-14' }), ctx()).consentOn).toBeTruthy();
    expect(validateScreening(input({ consentOn: 'yesterday' }), ctx()).consentOn).toBeTruthy();
  });
  it('limits the form reference to 40 characters', () => {
    expect(validateScreening(input({ consentFormRef: 'x'.repeat(40) }), ctx()).consentFormRef).toBeUndefined();
    expect(validateScreening(input({ consentFormRef: 'x'.repeat(41) }), ctx()).consentFormRef).toBeTruthy();
  });
  it('rejects an unknown status', () => {
    expect(hasScreeningErrors(validateScreening({ ...input(), status: 'positive' as never }, ctx()))).toBe(true);
  });
});

describe('describeDrugScreeningError', () => {
  it('maps every database error code to a sentence', () => {
    for (const code of ['drug_screening_forbidden', 'drug_screening_after_offer_only', 'drug_screening_consent_required', 'drug_screening_invalid_consent_date', 'drug_screening_invalid_status', 'drug_screening_invalid_form_ref']) {
      const msg = describeDrugScreeningError({ message: code });
      expect(msg).not.toBe('Something went wrong. Please try again.');
    }
  });
  it('treats a permission error as an owner-only message and falls back otherwise', () => {
    expect(describeDrugScreeningError({ code: '42501' })).toMatch(/account owner/);
    expect(describeDrugScreeningError(new Error('boom'))).toBe('Something went wrong. Please try again.');
    expect(describeDrugScreeningError(undefined)).toBe('Something went wrong. Please try again.');
  });
});
