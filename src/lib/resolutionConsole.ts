import type { RrCase } from '@/lib/remoteResolution';

export type Outcome = 'resolved' | 'truck' | 'emergency' | 'open' | 'closed';
export type Safety = 'high' | 'unknown' | 'clear';

export function outcomeOf(c: Pick<RrCase, 'status' | 'safety_hold'>): Outcome {
  if (c.safety_hold) return 'emergency';
  if (c.status === 'resolved_pending' || c.status === 'resolved_remotely') return 'resolved';
  if (c.status === 'dispatch_required' || c.status === 'reopened') return 'truck';
  return c.status === 'intake' || c.status === 'troubleshooting' ? 'open' : 'closed';
}

/** "Clear" needs at least one answered turn: silence is not evidence of safety. */
export function safetyOf(c: Pick<RrCase, 'safety_hold' | 'turns'>): Safety {
  return c.safety_hold ? 'high' : c.turns > 0 ? 'clear' : 'unknown';
}

export function suggestionOf(c: Pick<RrCase, 'safety_hold' | 'turns' | 'probability'>, threshold: number): 'remote' | 'truck' | null {
  if (c.safety_hold) return 'truck';
  if (safetyOf(c) === 'unknown' || c.probability == null) return null;
  return c.probability >= threshold ? 'remote' : 'truck';
}

export function minutesOf(c: Pick<RrCase, 'created_at' | 'resolved_at' | 'decided_at'>): number | null {
  const end = c.resolved_at ?? c.decided_at;
  return end ? Math.max(0, Math.round((Date.parse(end) - Date.parse(c.created_at)) / 60_000)) : null;
}
