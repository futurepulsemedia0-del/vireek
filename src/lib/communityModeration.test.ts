import { describe, expect, it } from 'vitest';
import { MAX_REPORT_DETAILS, REPORT_REASONS, formatHours, isReportReason, reportReasonLabel, validateReport } from './communityModeration';

describe('communityModeration helpers', () => {
  it('knows exactly the reasons the database accepts', () => {
    expect(REPORT_REASONS.map((r) => r.value)).toEqual(['spam', 'harassment', 'off_topic', 'sensitive_data', 'other']);
    expect(isReportReason('spam')).toBe(true);
    expect(isReportReason('nope')).toBe(false);
    expect(isReportReason('')).toBe(false);
  });

  it('validates reports', () => {
    expect(validateReport('', '')).toMatch(/choose a reason/i);
    expect(validateReport('bogus', '')).toMatch(/choose a reason/i);
    expect(validateReport('spam', '')).toBeNull();
    expect(validateReport('other', '  hi ')).toMatch(/a little about/i);
    expect(validateReport('other', 'it is a scam link')).toBeNull();
    expect(validateReport('spam', 'x'.repeat(MAX_REPORT_DETAILS + 1))).toMatch(/1000/);
    expect(validateReport('spam', 'x'.repeat(MAX_REPORT_DETAILS))).toBeNull();
  });

  it('labels reasons and falls back safely', () => {
    expect(reportReasonLabel('harassment')).toBe('Harassment or abuse');
    expect(reportReasonLabel('unknown')).toBe('Other');
  });

  it('formats hours', () => {
    expect(formatHours(null)).toBe('—');
    expect(formatHours(undefined)).toBe('—');
    expect(formatHours(Number.NaN)).toBe('—');
    expect(formatHours(0.4)).toBe('<1h');
    expect(formatHours(5.54)).toBe('5.5h');
    expect(formatHours(72)).toBe('3d');
  });
});
