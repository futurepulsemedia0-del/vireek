export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "May through September" -> 12 flags. Ranges may wrap the new year. Unknown text -> no peak months. */
export function peakMonths(season: string): boolean[] {
  const [start, end] = season.split(' through ').map((m) => MONTHS.indexOf(m.trim()));
  if (start === undefined || end === undefined || start < 0 || end < 0) return MONTHS.map(() => false);
  return MONTHS.map((_, i) => (start <= end ? i >= start && i <= end : i >= start || i <= end));
}

/** Months until the peak: 0 = in peak now, null = unknown season. */
export function monthsToPeak(season: string, month: number): number | null {
  const peak = peakMonths(season);
  for (let n = 0; n < 12; n += 1) if (peak[(month + n) % 12]) return n;
  return null;
}

export function seasonStatus(season: string, month: number): string {
  const n = monthsToPeak(season, month);
  if (n === null) return season;
  if (n === 0) return 'In peak season now';
  return n === 1 ? 'Peak starts next month' : `Peak starts in ${n} months`;
}
