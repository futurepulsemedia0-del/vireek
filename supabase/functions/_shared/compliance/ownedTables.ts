// supabase/functions/_shared/compliance/ownedTables.ts
//
// Single source of truth for "every table that stores account-scoped data
// via a `user_id` column with no ON DELETE CASCADE back to auth.users."
// Used by both delete-account (full erasure) and data-retention-sweep
// (scheduled erasure/anonymization). If you add a new account-scoped
// table, add it here once — both call sites pick it up automatically.
//
// `pii` lists the columns that DATA_RETENTION_SWEEP anonymizes instead of
// hard-deleting when a policy has anonymize_instead_of_delete = true (kept
// in sync with the `pii_field_registry` table — see the DR/governance
// migration). delete-account always hard-deletes regardless of this list,
// since a full account erasure has no "keep the row, scrub it" mode.

export interface OwnedTable {
  table: string;
  /** Columns to null out on anonymize (retention sweep only). */
  pii?: string[];
  /** Column used to test age against a retention policy. */
  dateColumn?: string;
}

export const OWNED_TABLES: OwnedTable[] = [
  { table: "jobs", dateColumn: "created_at" },
  { table: "lead_marketplace_events", pii: ["raw_payload", "parsed"], dateColumn: "received_at" },
  { table: "lead_marketplace_sources" },
  { table: "leads", pii: ["name", "phone", "email"], dateColumn: "created_at" },
  { table: "call_routing_decisions", dateColumn: "created_at" },
  { table: "calls", pii: ["caller_number", "recording_url", "transcript"], dateColumn: "created_at" },
  { table: "quotes", dateColumn: "created_at" },
  { table: "pest_service_plans", dateColumn: "created_at" },
  { table: "pest_plan_events", dateColumn: "created_at" },
  { table: "pest_callbacks", dateColumn: "created_at" },
  { table: "pest_visit_notices", dateColumn: "created_at" },
  { table: "pest_stock_movements", dateColumn: "created_at" },
  { table: "pest_stock" },
  { table: "pest_region_profiles" },
  { table: "quote_videos", dateColumn: "created_at" },
  { table: "quote_video_events", dateColumn: "created_at" },
  { table: "quote_video_sessions", dateColumn: "created_at" },
  { table: "quote_video_settings" },
  { table: "payment_requests", dateColumn: "created_at" },
  { table: "ai_insights", dateColumn: "created_at" },
  { table: "review_requests", dateColumn: "created_at" },
  { table: "integrations", dateColumn: "created_at" },
  { table: "business_profile" },
  { table: "agent_caller_events", dateColumn: "created_at" },
  { table: "agent_caller_sessions", dateColumn: "created_at" },
  { table: "agent_holds", dateColumn: "created_at" },
];

/** Just the plain table names, for call sites that don't need PII/date info. */
export const OWNED_TABLE_NAMES = OWNED_TABLES.map((t) => t.table);
