// Browser client for the edge function membership-renewal-campaign (actions: list, send_reminder).
// The account is derived from the session on the server and permissions are re-checked there; nothing here is trusted for auth.
import { supabase } from '@/lib/supabase';
import { capSelection, type CampaignRow, type ReminderResult, type Segment } from '@/lib/renewalCampaign';

export class RenewalCampaignApiError extends Error {
  constructor(message: string, readonly status: number | null) {
    super(message);
    this.name = 'RenewalCampaignApiError';
  }
}

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('membership-renewal-campaign', { body });
  if (error) {
    const ctx = (error as { context?: unknown }).context;
    const status = ctx instanceof Response ? ctx.status : null;
    throw new RenewalCampaignApiError(status === 403 ? 'Forbidden' : 'Request failed', status);
  }
  return data as T;
}

export async function fetchCampaign(segment: Segment, windowDays: number): Promise<{ rows: CampaignRow[]; truncated: boolean }> {
  const d = await call<{ rows?: unknown; truncated?: unknown }>({ action: 'list', segment, window_days: windowDays });
  return { rows: Array.isArray(d?.rows) ? (d.rows as CampaignRow[]) : [], truncated: d?.truncated === true };
}

export async function sendReminders(cycleIds: string[]): Promise<{ results: ReminderResult[] }> {
  const d = await call<{ results?: unknown }>({ action: 'send_reminder', cycle_ids: capSelection(cycleIds) });
  return { results: Array.isArray(d?.results) ? (d.results as ReminderResult[]) : [] };
}
