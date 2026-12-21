import type { PipelineDeal } from '@/lib/salesPipeline';

export const STALE_DAYS = 14;

export interface PipelineHealthSummary {
  won: number;
  lost: number;
  /** 0–100, or null when nothing has been won or lost yet. */
  winRatePct: number | null;
  /** Open deals with no update for STALE_DAYS or more, oldest first. */
  stale: { id: string; title: string; days: number }[];
}

export function pipelineHealth(deals: readonly PipelineDeal[], now: Date): PipelineHealthSummary {
  const won = deals.filter((d) => d.status === 'won').length;
  const lost = deals.filter((d) => d.status === 'lost').length;
  const stale = deals
    .filter((d) => d.status === 'open')
    .map((d) => ({ id: d.id, title: d.title, days: Math.floor((now.getTime() - Date.parse(d.updated_at)) / 86_400_000) }))
    .filter((d) => d.days >= STALE_DAYS)
    .sort((a, b) => b.days - a.days);
  return { won, lost, winRatePct: won + lost ? Math.round((won / (won + lost)) * 100) : null, stale };
}
