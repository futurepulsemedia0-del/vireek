// supabase/functions/_shared/customer-lookup/supabasePorts.ts
//
// Supabase adapter for lookupCustomer.ts. Every query is scoped with .eq("user_id", ownerId) (service-role client,
// so the tenant filter is the isolation boundary). Rows are returned raw; text neutralization happens in the engine.
// Pass the webhook's admin client as `admin as unknown as LookupDb` (structural subset of the supabase-js builder).

import { lookupCallerIdentity, type RpcClient } from "../identity-resolution.ts";
import {
  mergeById,
  type CustomerMatch,
  type LookupCallRow,
  type LookupEquipmentRow,
  type LookupJobRow,
  type LookupMembershipRow,
  type LookupPorts,
  type PortResult,
} from "./lookupCustomer.ts";

export interface LookupQuery extends PromiseLike<{ data: unknown; error: unknown }> {
  select(columns: string): LookupQuery;
  eq(column: string, value: unknown): LookupQuery;
  in(column: string, values: readonly unknown[]): LookupQuery;
  is(column: string, value: null): LookupQuery;
  order(column: string, opts: { ascending: boolean; nullsFirst?: boolean }): LookupQuery;
  limit(n: number): LookupQuery;
}
export interface LookupDb extends RpcClient {
  from(table: string): LookupQuery;
}

const CALLS_COLS = "id, caller_name, summary, call_datetime, status";
const JOBS_COLS = "id, customer_name, service_type, job_status, scheduled_datetime, warranty_expires_at, warranty_notes, customer_type, sla_response_hours, contract_reference";
const CALLS_LIMIT = 3;
const JOBS_LIMIT = 10;

async function run<T>(q: LookupQuery): Promise<PortResult<T[]>> {
  try {
    const { data, error } = await q;
    if (error) return { data: [], error: true };
    return { data: Array.isArray(data) ? (data as T[]) : [], error: false };
  } catch {
    return { data: [], error: true };
  }
}

function sortDescNullsLast<T extends Record<string, unknown>>(rows: T[], key: keyof T & string): T[] {
  return [...rows].sort((a, b) => {
    const ta = Date.parse(String(a[key] ?? "")), tb = Date.parse(String(b[key] ?? ""));
    if (Number.isNaN(ta) && Number.isNaN(tb)) return 0;
    if (Number.isNaN(ta)) return 1;
    if (Number.isNaN(tb)) return -1;
    return tb - ta;
  });
}

export function createSupabaseLookupPorts(db: LookupDb, ownerId: string): LookupPorts {
  const scoped = (table: string, cols: string) => db.from(table).select(cols).eq("user_id", ownerId);

  return {
    identity: (phone) => lookupCallerIdentity(db, ownerId, { phone }),

    async customersByPhone(variants): Promise<CustomerMatch> {
      const r = await run<{ id: string }>(
        scoped("customers", "id").in("phone", variants).is("deleted_at", null).is("merged_into_id", null).limit(2),
      );
      return { ids: r.data.map((x) => x.id), error: r.error };
    },

    equipment: async (customerId): Promise<PortResult<LookupEquipmentRow[]>> =>
      run<LookupEquipmentRow>(
        scoped("equipment", "equipment_type, make, model, install_date, warranty_expires_at, warranty_notes")
          .eq("customer_id", customerId)
          .eq("status", "active")
          .order("created_at", { ascending: false })
          .limit(5),
      ),

    async calls(variants, customerId): Promise<PortResult<LookupCallRow[]>> {
      const byPhone = scoped("calls", CALLS_COLS).in("caller_phone", variants).order("call_datetime", { ascending: false, nullsFirst: false }).limit(CALLS_LIMIT);
      const queries = [run<LookupCallRow>(byPhone)];
      if (customerId) queries.push(run<LookupCallRow>(scoped("calls", CALLS_COLS).eq("customer_id", customerId).order("call_datetime", { ascending: false, nullsFirst: false }).limit(CALLS_LIMIT)));
      const rs = await Promise.all(queries);
      if (rs.some((r) => r.error)) return { data: [], error: true };
      const merged = rs.reduce<LookupCallRow[]>((acc, r) => mergeById(acc, r.data), []);
      return { data: sortDescNullsLast(merged as unknown as Record<string, unknown>[], "call_datetime").slice(0, CALLS_LIMIT) as unknown as LookupCallRow[], error: false };
    },

    async jobs(variants, customerId): Promise<PortResult<LookupJobRow[]>> {
      const queries = [run<LookupJobRow>(scoped("jobs", JOBS_COLS).in("customer_phone", variants).order("scheduled_datetime", { ascending: false, nullsFirst: false }).limit(JOBS_LIMIT))];
      if (customerId) queries.push(run<LookupJobRow>(scoped("jobs", JOBS_COLS).eq("customer_id", customerId).order("scheduled_datetime", { ascending: false, nullsFirst: false }).limit(JOBS_LIMIT)));
      const rs = await Promise.all(queries);
      if (rs.some((r) => r.error)) return { data: [], error: true };
      const merged = rs.reduce<LookupJobRow[]>((acc, r) => mergeById(acc, r.data), []);
      return { data: merged.slice(0, JOBS_LIMIT * 2), error: false };
    },

    async memberships(variants): Promise<PortResult<LookupMembershipRow[]>> {
      const r = await run<{ status: string; plan: { name?: string | null } | { name?: string | null }[] | null }>(
        scoped("memberships", "status, plan:membership_plans(name)").in("customer_phone", variants).order("created_at", { ascending: false }).limit(5),
      );
      return {
        error: r.error,
        data: r.data.map((m) => {
          const p = Array.isArray(m.plan) ? m.plan[0] : m.plan;
          return { status: m.status, plan_name: p?.name ?? null };
        }),
      };
    },

    async activePlanName(): Promise<PortResult<string | null>> {
      const r = await run<{ name: string }>(scoped("membership_plans", "name").eq("active", true).limit(1));
      return { data: r.data[0]?.name ?? null, error: r.error };
    },
  };
}
