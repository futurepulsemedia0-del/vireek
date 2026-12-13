// supabase/functions/_shared/call-routing/live.ts
//
// Orchestration for "which number does this live transfer go to". Pure TypeScript over injected ports, so it is
// unit-tested without Deno or a database. It NEVER throws and is time-bounded: on any problem the caller keeps the
// legacy destination (emergency target -> human-request target -> forwarding number), exactly as before this module.

import {
  decideRoute, normalizePublishedConfig, resolveWithLegacy,
  type BusinessHours, type LiveMode, type Resolution, type RoutingDecision, type RoutingMember,
} from "./engine.ts";

export interface PublishedRow {
  published: unknown;
  publishedVersion: number;
  liveMode: LiveMode;
}

export interface AuditRow {
  account_owner_id: string;
  vapi_call_id: string;
  mode: LiveMode;
  config_version: number;
  matched_rule_id: string | null;
  matched_rule_kind: string | null;
  language_key: string | null;
  department_id: string | null;
  chosen_kind: string;
  chosen_stage: string;
  applied_source: "legacy" | "config" | "config_no_transfer";
  reason: string | null;
  differs_from_legacy: boolean;
  emergency: boolean;
  human_requested: boolean;
}

export interface Ports {
  loadPublished(userId: string): Promise<PublishedRow | null>;
  loadMembers(userId: string): Promise<RoutingMember[]>;
  recordDecision(row: AuditRow): Promise<void>;
}

export interface TransferInput {
  userId: string;
  vapiCallId: string | null;
  now: Date;
  businessHours: BusinessHours | null;
  /** business_profile.timezone. Business hours and windows are written in this zone, so it wins over the flow's own time zone. */
  timezone?: string | null;
  holidays: { date?: string }[] | null;
  emergency: boolean;
  humanRequested: boolean;
  /** True when the legacy chain has a dedicated emergency target (on-call schedule or emergency escalation rule). */
  legacyEmergencyTarget: boolean;
  /**
   * Called only when a published flow exists and live_mode is not 'off', so accounts that do not use the feature pay
   * no extra query. `departmentHint` is UNTRUSTED text from the model. Must not throw (a throw keeps the legacy path).
   */
  loadHints: () => Promise<{ language: string | null; departmentHint: string | null }>;
  /** Number the existing code would dial; must already be a valid E.164 number or null. */
  legacyNumber: string | null;
  timeoutMs?: number;
}

export interface LiveOutcome {
  mode: LiveMode;
  /** null when the module has nothing to say (mode off, no published flow, error, timeout). */
  resolution: Resolution | null;
  decision: RoutingDecision | null;
  /** Set when something went wrong and the legacy path was kept. For logs only; contains no PII. */
  error: string | null;
}

export const DEFAULT_TIMEOUT_MS = 1500;
const AUDIT_TIMEOUT_MS = 800;
const HOLIDAY_DATE = /^\d{4}-\d{2}-\d{2}$/;

function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label}_timeout`)), ms);
  });
  return Promise.race([p, timeout]).finally(() => {
    if (timer !== undefined) clearTimeout(timer);
  });
}

const none = (mode: LiveMode, error: string | null = null): LiveOutcome => ({ mode, resolution: null, decision: null, error });

export async function resolveLiveTransfer(ports: Ports, input: TransferInput): Promise<LiveOutcome> {
  const budget = Math.min(Math.max(input.timeoutMs ?? DEFAULT_TIMEOUT_MS, 100), 5000);
  try {
    const [row, members] = await withTimeout(
      Promise.all([ports.loadPublished(input.userId), ports.loadMembers(input.userId)]),
      budget,
      "routing_load",
    );
    if (!row || row.liveMode === "off") return none("off");

    const config = normalizePublishedConfig(row.published);
    if (!config) return none("off", "published_config_invalid");

    const hints = await withTimeout(input.loadHints(), budget, "routing_hints");

    // The business profile time zone is the one the business hours were written in, so it wins over the flow's own zone.
    const zoned = input.timezone ? { ...config, timezone: input.timezone } : config;
    const decision = decideRoute(
      zoned,
      {
        businessHours: input.businessHours,
        holidayDates: (input.holidays ?? []).map((h) => h.date).filter((d): d is string => typeof d === "string" && HOLIDAY_DATE.test(d)),
        members,
      },
      { now: input.now, language: hints.language, emergency: input.emergency, departmentHint: hints.departmentHint },
    );
    const resolution = resolveWithLegacy(row.liveMode, decision, {
      legacyNumber: input.legacyNumber,
      emergency: input.emergency,
      humanRequested: input.humanRequested,
      legacyEmergencyTarget: input.legacyEmergencyTarget,
    });

    if (input.vapiCallId) {
      const wouldDial = decision.chosen.kind === "dial" ? decision.chosen.phone : null;
      const audit: AuditRow = {
        account_owner_id: input.userId,
        vapi_call_id: input.vapiCallId,
        mode: row.liveMode,
        config_version: row.publishedVersion,
        matched_rule_id: decision.matchedRuleId,
        matched_rule_kind: decision.matchedRuleKind,
        language_key: decision.languageKey ? decision.languageKey.slice(0, 40) : null,
        department_id: decision.departmentId,
        chosen_kind: decision.chosen.kind,
        chosen_stage: decision.chosen.stage,
        applied_source: resolution.source,
        reason: resolution.source === "legacy" ? resolution.reason : null,
        differs_from_legacy: wouldDial !== input.legacyNumber,
        emergency: input.emergency,
        human_requested: input.humanRequested,
      };
      try {
        await withTimeout(ports.recordDecision(audit), AUDIT_TIMEOUT_MS, "routing_audit");
      } catch {
        // Audit is best effort and must never change the routing result.
      }
    }
    return { mode: row.liveMode, resolution, decision, error: null };
  } catch (err) {
    return none("off", err instanceof Error ? err.message.slice(0, 80) : "routing_failed");
  }
}
