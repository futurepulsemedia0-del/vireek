/** Pure hiring metrics over talent_applications. `decided_at` is the hire time when status is `hired`. */
export interface ApplicationFact { status: string; created_at: string; decided_at: string | null }

export const PIPELINE = ['submitted', 'reviewing', 'interview', 'offer'] as const;
export const WINDOW_DAYS = 365;
const DAY = 86_400_000;

export function summarizeHiring(apps: readonly ApplicationFact[], now: Date = new Date()) {
  const open = Object.fromEntries(PIPELINE.map((s) => [s, apps.filter((a) => a.status === s).length])) as Record<
    (typeof PIPELINE)[number], number
  >;
  const days: number[] = [];
  let hires = 0;
  for (const a of apps) {
    if (a.status !== 'hired' || !a.decided_at) continue;
    const hiredAt = Date.parse(a.decided_at);
    if (!(now.getTime() - hiredAt <= WINDOW_DAYS * DAY)) continue;
    hires += 1;
    const span = (hiredAt - Date.parse(a.created_at)) / DAY;
    if (span >= 0) days.push(span);
  }
  days.sort((x, y) => x - y);
  const mid = Math.floor(days.length / 2);
  const median = days.length === 0 ? null : days.length % 2 ? days[mid] : (days[mid - 1] + days[mid]) / 2;
  return { open, hires, medianDaysToHire: median === null ? null : Math.round(median) };
}
