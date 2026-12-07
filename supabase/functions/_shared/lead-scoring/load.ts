// supabase/functions/_shared/lead-scoring/load.ts
//
// Reads the facts the pure engine needs. Service-role client; EVERY query is scoped to the
// account owner id. Column names verified against supabase/migrations (see report).
import type { SupabaseClient } from "npm:@supabase/supabase-js@2.57.4";
import { normalizePostal, type LeadInput } from "./engine.ts";

const CHUNK = 100;
const PAGE = 1000;

export interface LoadedLead {
  input: LeadInput;
  stage: string | null;
  hasJob: boolean;
}

async function inChunks<T>(ids: string[], fn: (chunk: string[]) => Promise<T[]>): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < ids.length; i += CHUNK) out.push(...(await fn(ids.slice(i, i + CHUNK))));
  return out;
}

export async function loadServiceZips(admin: SupabaseClient, ownerId: string): Promise<Set<string>> {
  const { data } = await admin.from("service_areas").select("zip_codes").eq("user_id", ownerId).eq("is_active", true).eq("zone_type", "zip");
  const zips = new Set<string>();
  for (const row of data ?? []) for (const z of (row.zip_codes as string[] | null) ?? []) { const n = normalizePostal(z); if (n) zips.add(n); }
  return zips;
}

/** Newest-first, at most `limit` leads (or exactly `leadIds`). */
export async function loadLeads(admin: SupabaseClient, ownerId: string, opts: { leadIds?: string[]; limit: number }): Promise<LoadedLead[]> {
  const cols = "id, created_at, source, service_interested, postal_code, first_response_at, first_touched_at, customer_id, quote_amount, stage, call_id";
  const rows: Record<string, unknown>[] = [];
  if (opts.leadIds) {
    rows.push(...(await inChunks(opts.leadIds, async (c) => (await admin.from("leads").select(cols).eq("user_id", ownerId).is("deleted_at", null).in("id", c)).data ?? [])));
  } else {
    for (let from = 0; from < opts.limit; from += PAGE) {
      const { data } = await admin.from("leads").select(cols).eq("user_id", ownerId).is("deleted_at", null).order("created_at", { ascending: false }).range(from, Math.min(from + PAGE, opts.limit) - 1);
      rows.push(...(data ?? []));
      if (!data || data.length < PAGE) break;
    }
  }
  if (rows.length === 0) return [];

  const callIds = [...new Set(rows.map((r) => r.call_id as string | null).filter((x): x is string => !!x))];
  const callSource = new Map<string, string | null>();
  for (const c of await inChunks(callIds, async (ch) => (await admin.from("calls").select("id, lead_source").eq("user_id", ownerId).in("id", ch)).data ?? [])) callSource.set(c.id as string, (c.lead_source as string | null) ?? null);

  const customerIds = [...new Set(rows.map((r) => r.customer_id as string | null).filter((x): x is string => !!x))];
  const jobsByCustomer = new Map<string, string[]>();
  for (const j of await inChunks(customerIds, async (ch) => (await admin.from("jobs").select("customer_id, created_at, job_status").eq("user_id", ownerId).in("customer_id", ch)).data ?? [])) {
    if (j.job_status === "cancelled" || j.job_status === "canceled") continue;
    const list = jobsByCustomer.get(j.customer_id as string) ?? [];
    list.push(j.created_at as string);
    jobsByCustomer.set(j.customer_id as string, list);
  }

  const leadIds = rows.map((r) => r.id as string);
  const withJob = new Set<string>();
  for (const j of await inChunks(leadIds, async (ch) => (await admin.from("jobs").select("lead_id, job_status").eq("user_id", ownerId).in("lead_id", ch)).data ?? [])) {
    if (j.job_status !== "cancelled" && j.job_status !== "canceled") withJob.add(j.lead_id as string);
  }

  const zips = await loadServiceZips(admin, ownerId);
  return rows.map((r) => {
    const created = r.created_at as string;
    const customerId = r.customer_id as string | null;
    const prior = customerId ? (jobsByCustomer.get(customerId) ?? []).filter((t) => Date.parse(t) < Date.parse(created)).length : null;
    const q = r.quote_amount === null || r.quote_amount === undefined ? null : Number(r.quote_amount);
    return {
      stage: (r.stage as string | null) ?? null,
      hasJob: withJob.has(r.id as string),
      input: {
        id: r.id as string,
        createdAt: created,
        source: ((r.source as string | null) ?? (r.call_id ? callSource.get(r.call_id as string) ?? null : null)) || null,
        serviceText: (r.service_interested as string | null) ?? null,
        postalCode: (r.postal_code as string | null) ?? null,
        firstResponseAt: ((r.first_response_at as string | null) ?? (r.first_touched_at as string | null)) || null,
        jobValueCents: q !== null && Number.isFinite(q) && q >= 0 ? Math.round(q * 100) : null,
        priorJobs: prior,
        serviceZips: zips,
      },
    };
  });
}
