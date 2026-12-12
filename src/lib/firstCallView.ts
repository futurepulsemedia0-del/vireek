// Pure view rules for "Call Sarah now".
import { isTerminal, type FirstCallSession, type SessionStatus } from '@/lib/firstCall';

const RANK: Partial<Record<SessionStatus, number>> = { waiting_for_number: 0, created: 0, ringing: 1, in_call: 2 };
const rank = (s: SessionStatus) => (isTerminal(s) ? 3 : RANK[s] ?? 0);
const STAMPS = ['ringing_at', 'answered_at', 'first_transcript_at', 'booking_at', 'completed_at', 'call_id', 'job_id'] as const;

/** Realtime, polling and refresh can answer out of order: a session only ever moves forward. */
export function mergeSession(prev: FirstCallSession | null, next: FirstCallSession | null): FirstCallSession | null {
  if (!next) return prev;
  if (!prev) return next;
  if (prev.id !== next.id || rank(next.status) < rank(prev.status)) return prev;
  const merged = { ...prev, ...next };
  for (const k of STAMPS) merged[k] = next[k] ?? prev[k];
  return merged;
}

export const isSuccess = (s: FirstCallSession | null): boolean =>
  !!s && (s.status === 'completed' || (s.status === 'in_call' && !!s.first_transcript_at));
