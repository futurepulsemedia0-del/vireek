import type { Review } from '@/lib/reputation';

const DAY_MS = 86_400_000;

// Keyword check only: it can miss threats and can flag harmless text. A person decides.
const THREAT =
  /\b(or (i|we)(['’]ll| will) (come|find|show up)|i know where (you|your)|watch your back|wait and see|(hurt|kill|shoot) (you|your)|burn (you|your))/i;

export interface ReviewSummary {
  total: number;
  average: number | null;
  unanswered: number;
  /** Share of all reviews replied to within 24 hours, 0–100. */
  within24hPct: number | null;
  flagged: Review[];
}

export function summarizeReviews(reviews: Review[]): ReviewSummary {
  const total = reviews.length;
  const quick = reviews.filter((r) => {
    if (!r.replied_at) return false;
    const gap = Date.parse(r.replied_at) - Date.parse(r.reviewed_at);
    return gap >= 0 && gap <= DAY_MS;
  }).length;

  return {
    total,
    average: total ? reviews.reduce((sum, r) => sum + r.rating, 0) / total : null,
    unanswered: reviews.filter((r) => r.status === 'new').length,
    within24hPct: total ? Math.round((quick / total) * 100) : null,
    flagged: reviews.filter((r) => r.status === 'new' && THREAT.test(r.body ?? '')),
  };
}
