// supabase/functions/_shared/sidecar/inventory.ts
//
// Schema-inventory driven export planning. The planner receives EVERY public table (from information_schema, via
// the sidecar_export_inventory() SQL function) and must place each one in exactly one bucket:
//   tenant   — has a tenant column; exported filtered by it
//   child    — no tenant column but reachable through a registered parent FK; exported via the parent's ids
//   excluded — deliberately not exported, with a reason (secrets, platform-global reference data, ...)
//   unclassified — none of the above. Reported in the manifest and FAILS the completeness test, so a new table can
//                  never be silently left out of "all my data" — someone has to decide.
// Credentials and tokens are excluded unconditionally and can never be exported, even by a registry mistake.

export interface InventoryRow {
  table: string;
  /** every tenant-looking column the table has (user_id, business_id, account_owner_id, owner_id, tenant_id) */
  candidates: readonly string[];
}
export interface ChildRule {
  parent: string;
  /** column on the child that references the parent */
  fk: string;
  /** column on the parent that fk points to */
  parentKey: string;
}
/** Single-column foreign key from the live catalog (sidecar_export_fks()). Child rules are DERIVED from these, not hand-listed. */
export interface FkRow {
  childTable: string;
  childColumn: string;
  parentTable: string;
  parentColumn: string;
}
export type PlanMode = 'tenant' | 'child' | 'excluded' | 'unclassified';
export interface PlanEntry {
  table: string;
  mode: PlanMode;
  tenantColumn?: string;
  child?: ChildRule;
  /** 1 = child of a tenant table, 2 = grandchild, ... (read parents before children) */
  level?: number;
  reason?: string;
}
export interface ExportPlan {
  entries: PlanEntry[];
  tenant: PlanEntry[];
  child: PlanEntry[];
  excluded: PlanEntry[];
  unclassified: PlanEntry[];
}

/** Tables that hold credentials / tokens / key material. Never exported. */
export const SECRET_TABLE_PATTERN =
  /(_secrets?$|^(ad_account|provider|review_connection|listing_connection|tax_provider)_credentials$|_tokens?$|^scim_tokens$|^api_keys$|encryption_keys$|recovery_codes$|^mcp_oauth_|^oauth_(apps|grants|state)|_otps?$|^trusted_devices$)/;
// NOTE: deliberately NOT a blanket /credentials/: technician_credentials / talent_credentials are the business's own
// licence + certification records and must stay exportable.

/** Exact-name exclusions with a human-readable reason (platform-internal, derived or audit-of-others). */
export const EXCLUDED_TABLES: Readonly<Record<string, string>> = {
  rate_limits: 'operational counters',
  rate_limit_hits: 'operational counters',
  edge_rate_limits: 'operational counters',
  idempotency_keys: 'operational dedupe keys',
  login_events: 'security telemetry about sign-ins',
  system_logs: 'platform logs',
  request_logs: 'platform logs',
};

/**
 * Tables whose tenant filter is NOT their user_id (user_id there means "the person", not "the account").
 * team_members.user_id is the member; the account is account_owner_id. profiles.id IS the account owner.
 * This registry is a MANUAL, reviewed list: [VERIFY] it against the live schema (see the report).
 */
export const TENANT_COLUMN_OVERRIDES: Readonly<Record<string, string>> = {
  team_members: 'account_owner_id',
  profiles: 'id',
};

export interface PlanOptions {
  excluded?: Readonly<Record<string, string>>;
  overrides?: Readonly<Record<string, string>>;
}

export function planExport(inventory: readonly InventoryRow[], fks: readonly FkRow[], opts: PlanOptions = {}): ExportPlan {
  const excluded = opts.excluded ?? EXCLUDED_TABLES;
  const overrides = opts.overrides ?? TENANT_COLUMN_OVERRIDES;
  const byTable = new Map<string, PlanEntry>();
  const pending: string[] = [];
  for (const row of [...inventory].sort((a, b) => a.table.localeCompare(b.table))) {
    const t = row.table;
    let e: PlanEntry | null = null;
    if (SECRET_TABLE_PATTERN.test(t)) e = { table: t, mode: 'excluded', reason: 'credentials_or_secrets' };
    else if (excluded[t]) e = { table: t, mode: 'excluded', reason: excluded[t] as string };
    else if (overrides[t]) e = { table: t, mode: 'tenant', tenantColumn: overrides[t] as string };
    else if (row.candidates.length === 1) e = { table: t, mode: 'tenant', tenantColumn: row.candidates[0] as string };
    else if (row.candidates.length > 1) e = { table: t, mode: 'unclassified', reason: 'ambiguous_tenant_column' };
    if (e) byTable.set(t, e);
    else pending.push(t);
  }
  // Tables with no tenant column: follow a single-column FK to an already-exportable table; repeat for multi-level children.
  const exportable = (t: string) => {
    const m = byTable.get(t)?.mode;
    return m === 'tenant' || m === 'child';
  };
  let left = pending;
  for (let round = 0; round < 8 && left.length > 0; round++) {
    const next: string[] = [];
    for (const t of left) {
      const options = fks.filter((f) => f.childTable === t && f.parentTable !== t && exportable(f.parentTable)).sort((a, b) => a.parentTable.localeCompare(b.parentTable) || a.childColumn.localeCompare(b.childColumn));
      const f = options[0];
      if (f) byTable.set(t, { table: t, mode: 'child', level: round + 1, child: { parent: f.parentTable, fk: f.childColumn, parentKey: f.parentColumn } });
      else next.push(t);
    }
    if (next.length === left.length) break;
    left = next;
  }
  for (const t of left) byTable.set(t, { table: t, mode: 'unclassified', reason: 'no_tenant_column_and_no_exportable_parent' });
  const entries = [...byTable.values()].sort((a, b) => a.table.localeCompare(b.table));
  const by = (m: PlanMode) => entries.filter((e) => e.mode === m);
  return { entries, tenant: by('tenant'), child: by('child'), excluded: by('excluded'), unclassified: by('unclassified') };
}

export interface CompletenessResult {
  ok: boolean;
  /** tables that exist but fell in no bucket: someone has to decide (export, exclude, or add an FK) */
  unclassified: string[];
  /** exported tables whose name matches the secret pattern (must always be empty) */
  secretsExported: string[];
}

export function verifyCompleteness(inventory: readonly InventoryRow[], plan: ExportPlan): CompletenessResult {
  const names = new Set(inventory.map((r) => r.table));
  const covered = new Set(plan.entries.map((e) => e.table));
  const lost = [...names].filter((t) => !covered.has(t)); // a table the planner dropped entirely
  const unclassified = [...plan.unclassified.map((e) => e.table), ...lost].sort();
  const secretsExported = [...plan.tenant, ...plan.child].map((e) => e.table).filter((t) => SECRET_TABLE_PATTERN.test(t));
  return { ok: unclassified.length === 0 && secretsExported.length === 0, unclassified, secretsExported };
}

/** Read order: tenant tables, then children by depth, so a child's parent rows are always already in memory. */
export function exportOrder(plan: ExportPlan): PlanEntry[] {
  const rank = (e: PlanEntry) => (e.mode === 'tenant' ? 0 : (e.level ?? 1));
  return [...plan.tenant, ...plan.child].sort((a, b) => rank(a) - rank(b) || a.table.localeCompare(b.table));
}
