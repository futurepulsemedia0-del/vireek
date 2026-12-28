import type { EnergyMonth, Anomaly } from './sensors';

const PENALTY = { high: 30, medium: 15, low: 5 } as const;

/** null = no live sensor on this home, so nothing can be claimed about safety. */
export function safetyScore(monitored: boolean, open: Pick<Anomaly, 'severity'>[] | null): number | null {
  if (!monitored || open === null) return null;
  return Math.max(0, 100 - open.reduce((s, a) => s + PENALTY[a.severity], 0));
}

/** Compares months that have a previous-year reading. Needs at least 3. Range 70..100. */
export function energyScore(months: EnergyMonth[] | null): number | null {
  const pairs = (months ?? []).filter((m) => m.prev !== null && m.prev > 0);
  if (pairs.length < 3) return null;
  const ratio = pairs.reduce((s, m) => s + m.kwh, 0) / pairs.reduce((s, m) => s + (m.prev as number), 0);
  return Math.round(100 * (1 - Math.min(0.3, Math.max(0, ratio - 0.85))));
}

/** Same equipment and metric reported both too high and too low by different sensors. */
export function findConflicts<T extends Pick<Anomaly, 'equipmentId' | 'metric' | 'direction' | 'pointId'>>(open: T[]): T[] {
  const found = new Map<string, T>();
  for (const a of open) {
    const clash = open.some((b) => b.equipmentId === a.equipmentId && b.metric === a.metric
      && b.pointId !== a.pointId && b.direction !== a.direction);
    if (clash) found.set(`${a.equipmentId}|${a.metric}`, a);
  }
  return [...found.values()];
}
