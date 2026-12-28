import type { ClickToCashResult } from '@/lib/clickToCashAttribution';

const UNKNOWN_KEYS = new Set(['unknown / direct', 'unknown']);

export interface SourceSlice {
  channel: string;
  revenueCents: number;
  paid: number;
  unpaid: number;
}

export interface SourceRevenue {
  totalCents: number;
  knownCents: number;
  unknownCents: number;
  /** 0–100, rounded; always sums to 100 when totalCents > 0. */
  knownPct: number;
  unknownPct: number;
  slices: SourceSlice[];
}

/** Splits paid revenue into "has a recorded source" and "unknown". Nothing is estimated. */
export function buildSourceRevenue(result: ClickToCashResult): SourceRevenue {
  let knownCents = 0;
  let unknownCents = result.unattributedRevenueCents;
  const slices: SourceSlice[] = [];

  for (const c of result.channels) {
    if (UNKNOWN_KEYS.has(c.channel.toLowerCase())) unknownCents += c.revenueCents;
    else knownCents += c.revenueCents;

    if (c.jobsBooked > 0) {
      slices.push({
        channel: c.channel,
        revenueCents: c.revenueCents,
        paid: c.jobsPaid,
        unpaid: Math.max(0, c.jobsBooked - c.jobsPaid),
      });
    }
  }

  const totalCents = knownCents + unknownCents;
  const knownPct = totalCents > 0 ? Math.round((knownCents / totalCents) * 100) : 0;

  slices.sort((a, b) => b.revenueCents - a.revenueCents);

  return {
    totalCents,
    knownCents,
    unknownCents,
    knownPct,
    unknownPct: totalCents > 0 ? 100 - knownPct : 0,
    slices,
  };
}
