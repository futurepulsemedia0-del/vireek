/**
 * Staff view of Vireek's own sales pipeline: pure parsing of the staff_sales_pipeline() result (no I/O).
 * The forecast itself is NOT reimplemented: the page calls buildForecast() from ./salesPipeline on these deals and stages.
 * Source of the data: supabase/migrations/20290402000100_sales_pipeline_source_owner.sql.
 */
import { FORECAST_CATEGORIES, isDealSource, type DealSource, type ForecastCategory, type PipelineDeal, type PipelineStage } from './salesPipeline';

export const STAFF_DEAL_LIMIT = 1000;

export interface StaffDeal extends PipelineDeal {
  source: DealSource | null;
  owner_user_id: string | null;
  owner_name: string | null;
}

export interface StaffAccount { id: string; label: string }

export interface StaffPipelineSnapshot {
  accounts: StaffAccount[];
  account: string | null;
  stages: PipelineStage[];
  deals: StaffDeal[];
  /** The database returns one row more than the limit so the page can say older deals are not in the forecast. */
  truncated: boolean;
  /** Rows that could not be read (wrong shape). Shown, never silently dropped. */
  dropped: number;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null);
const numOrNull = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

function parseStage(v: unknown): PipelineStage | null {
  if (!isRecord(v)) return null;
  const id = str(v.id); const key = str(v.stage_key); const label = str(v.label);
  const position = numOrNull(v.position); const prob = numOrNull(v.win_probability_pct);
  const cat = v.forecast_category;
  if (!id || !key || !label || position === null || prob === null) return null;
  if (typeof cat !== 'string' || !(FORECAST_CATEGORIES as readonly string[]).includes(cat)) return null;
  const names = Array.isArray(v.match_names) ? v.match_names.filter((x): x is string => typeof x === 'string') : [];
  return { id, stage_key: key, label, position, win_probability_pct: prob, forecast_category: cat as ForecastCategory, match_names: names };
}

function parseDeal(v: unknown): StaffDeal | null {
  if (!isRecord(v)) return null;
  const id = str(v.id); const title = str(v.title); const updated = str(v.updated_at);
  const status = v.status;
  if (!id || !title || !updated || (status !== 'open' && status !== 'won' && status !== 'lost')) return null;
  return {
    id, title, status,
    amount: numOrNull(v.amount),
    currency: str(v.currency),
    stage: str(v.stage),
    close_date: str(v.close_date),
    discount_pct: numOrNull(v.discount_pct) ?? 0,
    updated_at: updated,
    source: isDealSource(v.source) ? v.source : null,
    owner_user_id: str(v.owner_user_id),
    owner_name: str(v.owner_name),
  };
}

/** Defensive parse of the jsonb the RPC returns. Anything that is not an object gives an empty snapshot. */
export function parseStaffPipeline(raw: unknown): StaffPipelineSnapshot {
  const empty: StaffPipelineSnapshot = { accounts: [], account: null, stages: [], deals: [], truncated: false, dropped: 0 };
  if (!isRecord(raw)) return empty;
  let dropped = 0;

  const accounts = (Array.isArray(raw.accounts) ? raw.accounts : []).flatMap((a): StaffAccount[] => {
    if (isRecord(a) && str(a.id) && str(a.label)) return [{ id: a.id as string, label: a.label as string }];
    dropped += 1;
    return [];
  });
  const stages = (Array.isArray(raw.stages) ? raw.stages : []).flatMap((s): PipelineStage[] => {
    const p = parseStage(s);
    if (p) return [p];
    dropped += 1;
    return [];
  });
  const parsedDeals = (Array.isArray(raw.deals) ? raw.deals : []).flatMap((d): StaffDeal[] => {
    const p = parseDeal(d);
    if (p) return [p];
    dropped += 1;
    return [];
  });

  return {
    accounts, account: str(raw.account), stages,
    deals: parsedDeals.slice(0, STAFF_DEAL_LIMIT),
    truncated: parsedDeals.length > STAFF_DEAL_LIMIT,
    dropped,
  };
}

/** Name to show for a deal's owner; never invents one. */
export const ownerLabel = (d: Pick<StaffDeal, 'owner_user_id' | 'owner_name'>): string | null => d.owner_name ?? (d.owner_user_id ? d.owner_user_id.slice(0, 8) : null);
