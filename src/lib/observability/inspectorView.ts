// View helpers for the staff voice-observability page. Pure so they can be unit-tested.

export type Tone = 'good' | 'warn' | 'bad' | 'none';

export function fmtMs(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  return v >= 10_000 ? `${(v / 1000).toFixed(1)}s` : `${Math.round(v)}ms`;
}

export function fmtPct(v: number | null | undefined, digits = 1): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  return `${(v * 100).toFixed(digits)}%`;
}

/** Latency tone follows the alert rule thresholds (warn 2.5 s, critical 4 s). */
export function latencyTone(ms: number | null | undefined): Tone {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return 'none';
  return ms > 4000 ? 'bad' : ms > 2500 ? 'warn' : 'good';
}

/** Rate tone for "higher is better" SLIs (answer rate, completion, booking). */
export function rateTone(v: number | null | undefined, warnBelow: number, badBelow: number): Tone {
  if (v === null || v === undefined || !Number.isFinite(v)) return 'none';
  return v < badBelow ? 'bad' : v < warnBelow ? 'warn' : 'good';
}

export const TONE_CLASS: Record<Tone, string> = {
  good: 'text-success',
  warn: 'text-warning',
  bad: 'text-danger',
  none: 'text-text-secondary',
};

/** Bar width (0..100) for a timeline row relative to the slowest event; never 0 for a real value so it stays visible. */
export function barPercent(ms: number | null | undefined, maxMs: number): number {
  if (ms === null || ms === undefined || !Number.isFinite(ms) || ms <= 0 || maxMs <= 0) return 0;
  return Math.max(2, Math.min(100, Math.round((ms / maxMs) * 100)));
}

export function reasonValid(reason: string): boolean {
  return reason.trim().length >= 10 && reason.trim().length <= 500;
}

export const FLAG_LABEL: Record<string, string> = {
  long_silence: 'Long silence', repeated_ask: 'Repeated question', abrupt_hangup: 'Abrupt hang-up',
  low_asr_confidence: 'Low ASR confidence', slow_response: 'Slow response', tool_failure: 'Tool failure',
};

export type InspectorErrorKind = 'step_up' | 'rate_limited' | 'disabled' | 'unauthorized' | 'forbidden' | 'other';

/** Maps database (PostgREST) and call-inspector edge errors to one kind. Step-up is checked first: it also carries SQLSTATE 42501. */
export function classifyInspectorError(message?: string | null, code?: string | null, status?: number | null): InspectorErrorKind {
  const m = (message ?? '').toLowerCase();
  if (m.includes('step_up_required') || m.includes('step-up required')) return 'step_up';
  if (code === 'SR429' || status === 429 || m.includes('inspector_rate_limited') || m.includes('rate limited')) return 'rate_limited';
  if (m.includes('inspector_disabled') || m.includes('inspector is disabled') || status === 503) return 'disabled';
  if (status === 401 || m.includes('unauthorized')) return 'unauthorized';
  if (m.includes('forbidden') || code === '42501' || status === 403) return 'forbidden';
  return 'other';
}

const INSPECTOR_NOTICE: Record<Exclude<InspectorErrorKind, 'other'>, string> = {
  step_up: 'Your sign-in is too old for call inspection. Sign in again (complete MFA if prompted), then retry.',
  rate_limited: 'Hourly inspection limit reached. Try again later, or ask a platform admin to review the limit.',
  disabled: 'Call inspection is switched off right now.',
  unauthorized: 'Your session has expired. Sign in again.',
  forbidden: 'You do not have access to the inspector.',
};

/** Operator-facing text for any inspector failure; unknown errors keep their (length-capped) message. */
export function inspectorNotice(message?: string | null, code?: string | null, status?: number | null): string {
  const kind = classifyInspectorError(message, code, status);
  if (kind !== 'other') return INSPECTOR_NOTICE[kind];
  const text = (message ?? '').trim();
  return text ? text.slice(0, 200) : 'Request failed.';
}
