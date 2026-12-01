/**
 * Community moderation — pure helpers (no I/O). The server (migration 20290313000000_community_moderation.sql)
 * re-validates everything; these only give instant client feedback and shared labels.
 */

export const REPORT_REASONS = [
  { value: 'spam', label: 'Spam or advertising' },
  { value: 'harassment', label: 'Harassment or abuse' },
  { value: 'off_topic', label: 'Off topic' },
  { value: 'sensitive_data', label: 'Shares private or sensitive data' },
  { value: 'other', label: 'Something else' },
] as const;

export type CommunityReportReason = (typeof REPORT_REASONS)[number]['value'];

export const MAX_REPORT_DETAILS = 1000;
export const MAX_MODERATOR_NOTE = 1000;

export function isReportReason(value: string): value is CommunityReportReason {
  return REPORT_REASONS.some((r) => r.value === value);
}

export function reportReasonLabel(reason: string): string {
  return REPORT_REASONS.find((r) => r.value === reason)?.label ?? 'Other';
}

/** Returns an error message, or null when the report can be sent. */
export function validateReport(reason: string, details: string): string | null {
  if (!isReportReason(reason)) return 'Choose a reason.';
  if (details.trim().length > MAX_REPORT_DETAILS) return `Details must be ${MAX_REPORT_DETAILS} characters or fewer.`;
  if (reason === 'other' && details.trim().length < 5) return 'Tell us a little about the problem.';
  return null;
}

/** Hours -> short label for queue age / time-to-resolve. null -> em dash. */
export function formatHours(hours: number | null | undefined): string {
  if (hours === null || hours === undefined || Number.isNaN(hours)) return '—';
  if (hours < 1) return '<1h';
  if (hours < 48) return `${Math.round(hours * 10) / 10}h`;
  return `${Math.round((hours / 24) * 10) / 10}d`;
}
