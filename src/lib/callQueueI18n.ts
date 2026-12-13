// Translation helpers for the Priority Call Queue. The ranking engine (callQueue.ts) keeps emitting stable
// English labels (its tests and the rescue loop depend on them); the page maps them to translated text here.
// Anything unknown falls back to the original English label, so a new factor is never blank.

import { REASON_META, type QueueReason } from '@/lib/callQueue';

export type Tr = (key: string, opts?: Record<string, unknown>) => string;

const FACTOR_KEYS: Record<string, string> = {
  'Revenue at stake': 'revenue',
  'Fresh lead (< 2h)': 'freshLead',
  'Same-day lead': 'sameDay',
  'Going cold (> 3 days)': 'goingCold',
  'Follow-up sweet spot (2–7d)': 'sweetSpot',
  'Aging quote': 'agingQuote',
  'Stale quote': 'staleQuote',
  'Payment failed': 'paymentFailed',
  'Expires within 7 days': 'expires7',
  'Expires within 14 days': 'expires14',
  'Expires within 30 days': 'expires30',
  'Recovery window (< 48h)': 'recovery',
  'Old complaint': 'oldComplaint',
  '1-star rating': 'oneStar',
  'Flagged by Next Best Actions': 'nba',
  'No phone number': 'noPhone',
};

export function factorLabel(t: Tr, label: string): string {
  const exact = FACTOR_KEYS[label];
  if (exact) return t(`factor.${exact}`);
  for (const r of Object.keys(REASON_META) as QueueReason[]) {
    if (label === REASON_META[r].label) return t(`reason.${r}`);
  }
  let m = /^(\d+)d overdue$/.exec(label);
  if (m) return t('factor.overdue', { n: Number(m[1]) });
  m = /^(\d+) prior attempts?$/.exec(label);
  if (m) return t('factor.priorAttempts', { n: Number(m[1]) });
  m = /^(\d+) more open reason\(s\)$/.exec(label);
  if (m) return t('factor.moreReasons', { n: Number(m[1]) });
  return label;
}

/** Translates the output of formatAge() ("5m ago", "3h ago", "2d ago"). */
export function ageLabel(t: Tr, formatted: string): string {
  const m = /^(\d+)([mhd]) ago$/.exec(formatted);
  if (!m) return formatted;
  const key = m[2] === 'm' ? 'minutes' : m[2] === 'h' ? 'hours' : 'days';
  return t(`age.${key}`, { n: Number(m[1]) });
}

/** Server refusal -> translated message; any other error keeps its own text. */
export function sendErrorMessage(t: Tr, has: (key: string) => boolean, err: unknown, fallbackKey = 'toast.sendError'): string {
  const reason = (err as { reason?: unknown } | null)?.reason;
  if (typeof reason === 'string' && has(`sendError.${reason}`)) return t(`sendError.${reason}`);
  return err instanceof Error && err.message ? err.message : t(fallbackKey);
}
