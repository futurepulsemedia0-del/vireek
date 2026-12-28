import { useMemo } from 'react';
import { AlertTriangle } from 'lucide-react';
import type { Review } from '@/lib/reputation';
import { summarizeReviews } from '@/lib/reviewSummary';

export function ReviewSummaryCard({ reviews }: { reviews: Review[] }) {
  const s = useMemo(() => summarizeReviews(reviews), [reviews]);
  if (s.total === 0) return null;

  const stats = [
    { label: 'Average rating', value: s.average === null ? '—' : s.average.toFixed(2) },
    { label: 'Replied within 24 hours', value: s.within24hPct === null ? '—' : `${s.within24hPct}%` },
    { label: 'Unanswered', value: String(s.unanswered) },
  ];

  return (
    <section className="mb-6 rounded-2xl border border-border bg-bg-secondary p-5" aria-label="Review summary">
      <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {stats.map((x) => (
          <div key={x.label}>
            <dt className="text-xs text-text-secondary">{x.label}</dt>
            <dd className="mt-1 text-xl font-semibold tabular-nums text-text-primary">{x.value}</dd>
          </div>
        ))}
      </dl>
      {s.flagged.length > 0 && (
        <div role="alert" className="mt-4 rounded-lg bg-warning-subtle p-3 text-sm text-warning">
          <p className="flex items-center gap-2 font-semibold">
            <AlertTriangle size={16} aria-hidden="true" />
            Possible threat. Don’t reply yet: tell the owner and report it to the platform.
          </p>
          <ul className="mt-2 space-y-1">
            {s.flagged.map((r) => (
              <li key={r.id}>
                {r.reviewer_name} · {r.rating}/5
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
