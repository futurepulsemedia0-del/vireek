// supabase/functions/_shared/customer-lookup/supabasePorts.ts
//
// Supabase adapter for lookupCustomer.ts.
//   Primary path : RPC public.customer_lookup_records (migration 20290404000000) — one round trip, normalized
//                  phone matching on indexed expressions, tenant-scoped, soft-deleted rows excluded.
//   Fallback path: per-table queries over a bounded set of stored phone formats. Used when the RPC is missing
//                  (migration not applied yet), fails, returns a malformed document, or is switched off
//                  (LOOKUP_CUSTOMER_RPC=off). Same output shape, same safety rules.
// Every query is scoped with user_id = ownerId (service-role client: the filter IS the isolation boundary).
// Pass the webhook's admin client as `admin as unknown as LookupDb` (structural subset of the supabase-js builder).

import { lookupCallerIdentity, type RpcClient } from "../identity-resolution.ts";
import {
  EMPTY_RECORDS,
  mergeById,
  type LookupCallRow,
  type LookupEquipmentRow,
  type LookupJobRow,
  type LookupMembershipRow,
  type LookupPorts,
  type LookupRecords,
  type RecordsInput,
  type RecordsResult,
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

export interface LookupPortsOptions {
  /** false = skip the RPC and use the per-table fallback (kill switch). Default true. */
  useRpc?: boolean;
}

const CALLS_COLS = "id, caller_name, summary, call_datetime, status";
const JOBS_COLS = "id, customer_name, service_type, job_status, scheduled_datetime, warranty_expires_at, warranty_notes, customer_type, sla_response_hours, contract_reference";
const CALLS_LIMIT = 3;
const JOBS_LIMIT = 10;
const EQUIPMENT_COLS = "equipment_type, make, model, install_date, warranty_expires_at, warranty_notes";

// ---------------------------------------------------------------- RPC document parsing
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === "string" ? v : null);
const rows = (v: unknown): Record<string, unknown>[] | null => (Array.isArray(v) ? v.filter(isObj) : null);

/** Validates the RPC document. null = malformed (caller falls back). Rows missing their required fields are dropped. */
export function parseRecords(doc: unknown): LookupRecords | null {
  if (!isObj(doc)) return null;
  const customers = Array.isArray(doc.customers) ? doc.customers.filter((x): x is string => typeof x === "string") : null;
  const calls = rows(doc.calls), jobs = rows(doc.jobs), mem = rows(doc.memberships), eq = rows(doc.equipment);
  if (!customers || !calls || !jobs || !mem || !eq) return null;
  return {
    customerIds: customers.slice(0, 2),
    calls: calls.flatMap((r): LookupCallRow[] => {
      const id = str(r.id), at = str(r.call_datetime);
      return id && at ? [{ id, caller_name: str(r.caller_name), summary: str(r.summary), call_datetime: at, status: str(r.status) }] : [];
    }),
    jobs: jobs.flatMap((r): LookupJobRow[] => {
      const id = str(r.id);
      return id
        ? [{
            id,
            customer_name: str(r.customer_name),
            service_type: str(r.service_type),
            job_status: str(r.job_status),
            scheduled_datetime: str(r.scheduled_datetime),
            warranty_expires_at: str(r.warranty_expires_at),
            warranty_notes: str(r.warranty_notes),
            customer_type: str(r.customer_type),
            sla_response_hours: typeof r.sla_response_hours === "number" ? r.sla_response_hours : null,
            contract_reference: str(r.contract_reference),
          }]
        : [];
    }),
    memberships: mem.flatMap((r): LookupMembershipRow[] => {
      const status = str(r.status);
      return status ? [{ status, plan_name: str(r.plan_name) }] : [];
    }),
    equipment: eq.flatMap((r): LookupEquipmentRow[] => {
      const type = str(r.equipment_type);
      return type
        ? [{ equipment_type: type, make: str(r.make), model: str(r.model), install_date: str(r.install_date), warranty_expires_at: str(r.warranty_expires_at), warranty_notes: str(r.warranty_notes) }]
        : [];
    }),
    planName: str(doc.plan_name),
    timeZone: str(doc.timezone),
  };
}

// ---------------------------------------------------------------- fallback helpers
interface Res<T> { data: T[]; error: boolean }

async function run<T>(build: () => LookupQuery): Promise<Res<T>> {
  try {
    const { data, error } = await build();
    if (error) return { data: [], error: true };
    return { data: Array.isArray(data) ? (data as T[]) : [], error: false };
  } catch {
    return { data: [], error: true };
  }
}

function sortDescNullsLast<T extends Record<string, unknown>>(list: T[], key: keyof T & string): T[] {
  return [...list].sort((a, b) => {
    const ta = Date.parse(String(a[key] ?? "")), tb = Date.parse(String(b[key] ?? ""));
    if (Number.isNaN(ta) && Number.isNaN(tb)) return 0;
    if (Number.isNaN(ta)) return 1;
    if (Number.isNaN(tb)) return -1;
    return tb - ta;
  });
}

export function createSupabaseLookupPorts(db: LookupDb, ownerId: string, options: LookupPortsOptions = {}): LookupPorts {
  const useRpc = options.useRpc !== false;
  const scoped = (table: string, cols: string) => db.from(table).select(cols).eq("user_id", ownerId);

  async function viaRpc(input: RecordsInput): Promise<LookupRecords | null> {
    try {
      const { data, error } = await db.rpc("customer_lookup_records", {
        p_owner: ownerId,
        p_phone: input.phone,
        p_customer_id: input.identityId,
      });
      if (error) return null;
      return parseRecords(data);
    } catch {
      return null;
    }
  }

  async function viaQueries(input: RecordsInput): Promise<RecordsResult> {
    const { variants, identityId } = input;
    const partial: string[] = [];

    const cust = await run<{ id: string }>(() =>
      scoped("customers", "id").in("phone", variants).is("deleted_at", null).is("merged_into_id", null).limit(2));
    if (cust.error) partial.push("customer");
    const customerIds = cust.data.map((x) => x.id);
    const resolved = identityId ?? (customerIds.length === 1 ? customerIds[0] : null);

    const callsQ = [run<LookupCallRow>(() => scoped("calls", CALLS_COLS).in("caller_phone", variants).order("call_datetime", { ascending: false, nullsFirst: false }).limit(CALLS_LIMIT))];
    const jobsQ = [run<LookupJobRow>(() => scoped("jobs", JOBS_COLS).in("customer_phone", variants).is("deleted_at", null).order("scheduled_datetime", { ascending: false, nullsFirst: false }).limit(JOBS_LIMIT))];
    if (identityId) {
      callsQ.push(run<LookupCallRow>(() => scoped("calls", CALLS_COLS).eq("customer_id", identityId).order("call_datetime", { ascending: false, nullsFirst: false }).limit(CALLS_LIMIT)));
      jobsQ.push(run<LookupJobRow>(() => scoped("jobs", JOBS_COLS).eq("customer_id", identityId).is("deleted_at", null).order("scheduled_datetime", { ascending: false, nullsFirst: false }).limit(JOBS_LIMIT)));
    }

    const [callRs, jobRs, memR, eqR, planR, tzR] = await Promise.all([
      Promise.all(callsQ),
      Promise.all(jobsQ),
      run<{ status: string; plan: { name?: string | null } | { name?: string | null }[] | null }>(() =>
        scoped("memberships", "status, plan:membership_plans(name)").in("customer_phone", variants).order("created_at", { ascending: false }).limit(5)),
      resolved
        ? run<LookupEquipmentRow>(() => scoped("equipment", EQUIPMENT_COLS).eq("customer_id", resolved).eq("status", "active").order("created_at", { ascending: false }).limit(5))
        : Promise.resolve<Res<LookupEquipmentRow>>({ data: [], error: false }),
      run<{ name: string }>(() => scoped("membership_plans", "name").eq("active", true).order("created_at", { ascending: true }).limit(1)),
      run<{ timezone: string | null }>(() => db.from("business_profile").select("timezone").eq("user_id", ownerId).limit(1)),
    ]);

    if (callRs.some((r) => r.error) || jobRs.some((r) => r.error)) return { records: EMPTY_RECORDS, error: true, partial };
    if (memR.error) partial.push("memberships");
    if (eqR.error) partial.push("equipment");

    const calls = sortDescNullsLast(callRs.reduce<LookupCallRow[]>((acc, r) => mergeById(acc, r.data), []) as unknown as Record<string, unknown>[], "call_datetime").slice(0, CALLS_LIMIT) as unknown as LookupCallRow[];
    const jobs = jobRs.reduce<LookupJobRow[]>((acc, r) => mergeById(acc, r.data), []).slice(0, JOBS_LIMIT * 2);
    return {
      error: false,
      partial,
      records: {
        customerIds,
        calls,
        jobs,
        memberships: memR.data.map((m) => {
          const p = Array.isArray(m.plan) ? m.plan[0] : m.plan;
          return { status: m.status, plan_name: p?.name ?? null };
        }),
        // ambiguous number (two live customers) and no identity: equipment is never guessed
        equipment: eqR.data,
        planName: planR.error ? null : (planR.data[0]?.name ?? null),
        timeZone: tzR.error ? null : (tzR.data[0]?.timezone || null),
      },
    };
  }

  return {
    identity: (phone) => lookupCallerIdentity(db, ownerId, { phone }),

    async records(input): Promise<RecordsResult> {
      if (useRpc) {
        const rec = await viaRpc(input);
        if (rec) return { records: rec, error: false, partial: [] };
      }
      return viaQueries(input);
    },
  };
}
