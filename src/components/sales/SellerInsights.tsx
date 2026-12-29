import { useCallback, useEffect, useState } from 'react';
import { AdvisorPerformance } from '@/components/sales/AdvisorPerformance';
import { getSalesAccess } from '@/lib/inHomeSalesApi';
import { fetchLostPresentations } from '@/lib/lossReasonsApi';
import { fetchAdvisorRatings, fetchSellerNames } from '@/lib/salesExtrasApi';
import { countLossReasons, LOSS_REASONS, type LossReasonId } from '@/lib/salesInsights';
import { useSalesCopy } from './salesCopy';

/** Loss reasons and coaching table. Rendered only for people with an in-home sales role. */
export function SellerInsights() {
  const { copy, isFa } = useSalesCopy();
  const [allowed, setAllowed] = useState(false);
  const [rows, setRows] = useState<{ id: LossReasonId; count: number }[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [ratings, setRatings] = useState<{ name: string; average: number; count: number }[] | null>(null);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const access = await getSalesAccess();
      if (access.role === null) return;
      setAllowed(true);
      setRows(countLossReasons(await fetchLostPresentations()));
      // Optional: a role without access to reviews simply does not see this table.
      void Promise.all([fetchAdvisorRatings(), fetchSellerNames()])
        .then(([list, names]) => setRatings(list.map((r) => ({ ...r, name: names.get(r.advisorId) ?? r.advisorId.slice(0, 8) }))))
        .catch(() => setRatings(null));
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  if (!allowed && !failed) return null;
  const max = Math.max(1, ...(rows ?? []).map((r) => r.count));
  const label = (id: LossReasonId) => {
    if (id === 'other') return copy.other;
    if (id === 'none') return copy.noReason;
    const reason = LOSS_REASONS.find((r) => r.id === id)!;
    return isFa ? reason.fa : reason.en;
  };

  return (
    <div className="space-y-4">
      <section className="rounded-surface border border-border bg-bg-secondary p-4">
        <h2 className="text-sm font-semibold text-text-primary">{copy.whyLose}</h2>
        {failed ? (
          <p role="alert" className="mt-2 text-sm text-danger">
            {copy.lossError} <button type="button" className="focus-ring underline" onClick={() => void load()}>{copy.retry}</button>
          </p>
        ) : rows === null ? (
          <div className="mt-2 h-24 animate-pulse rounded-xl bg-bg-tertiary" aria-busy="true" />
        ) : rows.length === 0 ? (
          <p className="mt-2 text-sm text-text-secondary">{copy.noLosses}</p>
        ) : (
          <ul className="mt-2 space-y-2">
            {rows.map((r) => (
              <li key={r.id} className="grid grid-cols-[minmax(0,46%)_1fr_auto] items-center gap-3 text-sm">
                <span className="text-text-secondary">{label(r.id)}</span>
                <span aria-hidden="true"><span className="block h-4 rounded bg-accent" style={{ width: `${(r.count / max) * 100}%` }} /></span>
                <b className="tabular-nums text-text-primary">{r.count}</b>
              </li>
            ))}
          </ul>
        )}
      </section>
      {allowed && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-text-primary">{copy.sellers}</h2>
          <AdvisorPerformance />
          {ratings && (
            <div className="rounded-surface border border-border bg-bg-secondary p-4 text-sm">
              <h3 className="font-semibold text-text-primary">{copy.rating}</h3>
              {ratings.length === 0 ? <p className="mt-1 text-text-secondary">{copy.noRatings}</p> : ratings.map((r) => (
                <p key={r.name} className="mt-1 flex justify-between gap-3"><span>{r.name}</span><span className="tabular-nums">{r.average} / 5 ({r.count} {copy.reviews})</span></p>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
