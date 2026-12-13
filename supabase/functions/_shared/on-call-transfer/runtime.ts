// supabase/functions/_shared/on-call-transfer/runtime.ts
//
// I/O layer for warm transfer to the on-call person. Every function is tenant-scoped, never throws,
// and degrades to "no result" so the caller keeps today's behaviour. Pure decisions live in plan.ts.

import { hasFeature, resolveTier } from "../billing/entitlements.ts";
import {
  buildBriefing, buildDestination, buildTransferCandidates, chooseTransferMode, isE164, last4,
  type Candidate, type LegacyOnCallEntry, type TransferMode, type TransferSource, type VapiNumberDestination,
} from "./plan.ts";

// Minimal structural client type (SupabaseClient satisfies it). Loose on purpose: query-builder generics add nothing here.
// deno-lint-ignore no-explicit-any
type Any = any;
export interface DbLike {
  from: (table: string) => Any;
  rpc: (fn: string, args: Record<string, unknown>) => Any;
}

export type RolloutMode = "off" | "shadow" | "on";

/** WARM_TRANSFER_ON_CALL env: "on" | "shadow" | anything else (including unset) = "off". */
export function parseRolloutMode(raw: string | null | undefined): RolloutMode {
  const v = (raw ?? "").trim().toLowerCase();
  return v === "on" || v === "shadow" ? v : "off";
}

export const WARM_TRANSFER_FLAG_KEY = "warm_transfer_on_call";

/**
 * Env WARM_TRANSFER_ON_CALL is the global ceiling (off | shadow | on). "on" additionally needs the per-tenant flag;
 * a tenant without it stays in shadow. A flag lookup that throws also means shadow, never "on".
 */
export async function resolveRollout(
  userId: string,
  envRaw: string | null | undefined,
  isOn: (key: string, tenantId: string) => Promise<boolean>,
): Promise<RolloutMode> {
  const ceiling = parseRolloutMode(envRaw);
  if (ceiling !== "on") return ceiling;
  try {
    return (await isOn(WARM_TRANSFER_FLAG_KEY, userId)) ? "on" : "shadow";
  } catch {
    return "shadow";
  }
}

export async function loadWarmEntitled(db: DbLike, userId: string): Promise<boolean> {
  try {
    const { data, error } = await db
      .from("profiles")
      .select("plan, stripe_subscription_id, plan_tier_override")
      .eq("id", userId)
      .maybeSingle();
    if (error || !data) return false;
    const tier = resolveTier({
      plan: data.plan, stripeSubscriptionId: data.stripe_subscription_id, tierOverride: data.plan_tier_override,
    });
    return hasFeature(tier, "warmTransfer");
  } catch {
    return false;
  }
}

/** Number saved in Settings > Escalation (profiles.escalation_*): only when enabled, in warm_transfer mode and valid E.164. */
export async function loadProfileEscalationPhone(db: DbLike, userId: string): Promise<string | null> {
  try {
    const { data, error } = await db
      .from("profiles")
      .select("escalation_enabled, escalation_phone, escalation_mode")
      .eq("id", userId)
      .maybeSingle();
    if (error || !data) return null;
    if (data.escalation_enabled !== true || data.escalation_mode !== "warm_transfer") return null;
    return isE164(data.escalation_phone) ? data.escalation_phone : null;
  } catch {
    return null;
  }
}

export async function loadBusinessTimezone(db: DbLike, userId: string): Promise<string | null> {
  try {
    const { data, error } = await db.from("business_profile").select("timezone").eq("user_id", userId).limit(1).maybeSingle();
    if (error || !data || typeof data.timezone !== "string" || !data.timezone.trim()) return null;
    return data.timezone.trim();
  } catch {
    return null;
  }
}

/** Current on-call member of this account's first active rotation, with a valid E.164 phone; otherwise null. */
export async function loadRotationTarget(
  db: DbLike,
  userId: string,
): Promise<{ memberId: string; phone: string } | null> {
  try {
    const { data: schedule, error: sErr } = await db
      .from("on_call_schedules")
      .select("id")
      .eq("user_id", userId)
      .eq("is_active", true)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    if (sErr || !schedule?.id) return null;

    const { data: memberId, error: rErr } = await db.rpc("get_current_on_call", { p_schedule_id: schedule.id });
    if (rErr || typeof memberId !== "string") return null;

    // account_owner_id filter: the member must belong to THIS tenant.
    const { data: member, error: mErr } = await db
      .from("team_members")
      .select("id, member_phone")
      .eq("id", memberId)
      .eq("account_owner_id", userId)
      .maybeSingle();
    if (mErr || !member || !isE164(member.member_phone)) return null;
    return { memberId: member.id as string, phone: member.member_phone as string };
  } catch {
    return null;
  }
}

export interface AttemptRow {
  userId: string;
  vapiCallId: string;
  callId: string | null;
  candidate: Candidate;
  mode: TransferMode;
  briefingChars: number;
  attemptNo?: number;
  initiatedBy?: "ai" | "operator";
  shadow: boolean;
}

/** Idempotent insert (UNIQUE user_id, vapi_call_id, attempt_no). A webhook retry is a silent no-op. Returns false on any error. */
export async function recordAttempt(db: DbLike, row: AttemptRow): Promise<boolean> {
  try {
    const { error } = await db.from("warm_transfer_attempts").upsert(
      {
        user_id: row.userId,
        call_id: row.callId,
        vapi_call_id: row.vapiCallId,
        attempt_no: row.attemptNo ?? 1,
        initiated_by: row.initiatedBy ?? "ai",
        source: row.candidate.source,
        team_member_id: row.candidate.memberId,
        destination_last4: last4(row.candidate.phone),
        transfer_mode: row.mode,
        briefing_chars: row.briefingChars,
        shadow: row.shadow,
        status: "planned",
      },
      { onConflict: "user_id,vapi_call_id,attempt_no", ignoreDuplicates: true },
    );
    return !error;
  } catch {
    return false;
  }
}

const MSG_EMERGENCY = "This is an emergency. Connecting you now, please hold.";
const MSG_HUMAN = "Connecting you with a team member now, please hold.";
const MSG_DEFAULT = "One moment, connecting you now.";

export function callerMessageFor(source: TransferSource): string {
  if (source === "on_call_rotation" || source === "legacy_schedule" || source === "emergency_rule") return MSG_EMERGENCY;
  if (source === "human_request_rule" || source === "profile_escalation") return MSG_HUMAN;
  return MSG_DEFAULT;
}

export interface PlanTransferInput {
  userId: string;
  vapiCallId: string;
  callId: string | null;
  isEmergency: boolean;
  humanRequested: boolean;
  legacySchedule: LegacyOnCallEntry[] | null;
  emergencyRule: string | null;
  humanRequestRule: string | null;
  forwardingNumber: string | null;
  callerName: string | null;
  summary: string | null;
  rollout: RolloutMode;
  attemptNo?: number;
  initiatedBy?: "ai" | "operator";
  /** false = never plan a warm transfer (e.g. the dashboard operator path sends a cold transfer). Default true. */
  allowWarm?: boolean;
  now: Date;
}

export interface PlannedTransfer {
  destination: VapiNumberDestination;
  candidate: Candidate;
  mode: TransferMode;
  shadow: boolean;
}

/**
 * Decides the transfer. Returns null when rollout is "off" or no valid candidate exists, so the caller keeps its
 * existing logic untouched. In "shadow" the plan is computed and recorded (shadow = true) but the caller must still
 * answer Vapi with the legacy result.
 */
export async function planTransfer(db: DbLike, input: PlanTransferInput): Promise<PlannedTransfer | null> {
  if (input.rollout === "off") return null;

  const [rotation, timeZone, warmEntitled, profileEscalation] = await Promise.all([
    input.isEmergency ? loadRotationTarget(db, input.userId) : Promise.resolve(null),
    input.isEmergency ? loadBusinessTimezone(db, input.userId) : Promise.resolve(null),
    loadWarmEntitled(db, input.userId),
    input.isEmergency || input.humanRequested ? loadProfileEscalationPhone(db, input.userId) : Promise.resolve(null),
  ]);

  const candidates = buildTransferCandidates({
    isEmergency: input.isEmergency,
    humanRequested: input.humanRequested,
    rotation,
    legacySchedule: input.legacySchedule,
    emergencyRule: input.emergencyRule,
    humanRequestRule: input.humanRequestRule,
    profileEscalation,
    forwardingNumber: input.forwardingNumber,
    now: input.now,
    timeZone,
  });
  const candidate = candidates[0];
  if (!candidate) return null;

  const briefing = buildBriefing({ isEmergency: input.isEmergency, callerName: input.callerName, issue: input.summary });
  const canWarm = warmEntitled && input.allowWarm !== false;
  const mode = chooseTransferMode({ warmEntitled: canWarm, featureOn: input.rollout === "on", briefing });
  const shadow = input.rollout === "shadow";

  await recordAttempt(db, {
    userId: input.userId, vapiCallId: input.vapiCallId, callId: input.callId, candidate,
    mode: shadow && canWarm && briefing ? "warm_message" : mode,
    briefingChars: mode === "warm_message" || (shadow && canWarm) ? briefing.length : 0,
    attemptNo: input.attemptNo,
    initiatedBy: input.initiatedBy,
    shadow,
  });

  return {
    destination: buildDestination({ candidate, mode, briefing, callerMessage: callerMessageFor(candidate.source) }),
    candidate, mode, shadow,
  };
}
