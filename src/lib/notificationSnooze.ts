import { useEffect, useState } from 'react';

/** Emergency calls can never be snoozed. */
export const isSnoozed = (row: { type: string; snoozed_until?: string | null }) =>
  row.type !== 'emergency_call' && !!row.snoozed_until && Date.parse(row.snoozed_until) > Date.now();

/** PostgREST `or` filter matching rows that are visible right now. */
export const notSnoozedFilter = () =>
  `type.eq.emergency_call,snoozed_until.is.null,snoozed_until.lte.${new Date().toISOString()}`;

/** Re-renders once a minute so expired snoozes come back without a reload. */
export function useMinuteTick() {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setTick((t) => t + 1), 60_000);
    return () => window.clearInterval(id);
  }, []);
  return tick;
}
