import { handleAuditWebhookEvent } from "../_shared/audit/webhookHook.ts";
import { checkInboundBlock } from "../_shared/compliance/callBlockCheck.ts";
import { overageCapReached } from "../_shared/billing/overageCap.ts";
import { runInboundAllowanceGate } from "../_shared/fraud/inboundGate.ts";
import type { FraudDb } from "../_shared/fraud/guard.ts";
import { applyPlanToSquad, buildCallStartPlan, parseGateMode, planOverrides } from "../_shared/compliance/callStartPlan.ts";
import { finalizeCallRecording, recordCallStartPlan } from "../_shared/compliance/callRecordingLedger.ts";
import { buildVoicePersonaContext, resolveTrade } from "../_shared/voice-brand/persona.ts";
import { extractTurnLatencies, summarizeLatency } from "../_shared/voice-brand/latency.ts";
import { trackLiveCallEvent } from "../_shared/live-calls/runtime.ts";
import { runPriceGuard } from "../_shared/price-guard/runtime.ts";
import { buildPorts } from "../_shared/pci/ports.ts";
import { startPhonePayment } from "../_shared/pci/orchestrator.ts";
import { buildRegionalVoiceContext, loadRegional, spokenMoney, type Regional } from "../_shared/regional/regional.ts";
import { loadTradeVocabularyContext, type VocabDb } from "../_shared/trade-vocab/loader.ts";
import { deepRedact, redactCardData } from "../_shared/pci/cardData.ts";
import { redactCallTranscript } from "../_shared/pci/transcript.ts";
import { UUID_RE } from "../_shared/pci/session.ts";
import { createEscalationDeps, dispatchEmergencyEscalation } from "../_shared/emergency/escalationDispatch.ts";
import { buildEmergencyFlag } from "../_shared/emergency/emergencyFlag.ts";
import { applyCallResult as applySpeedToLeadResult } from "../_shared/speed-to-lead/runtime.ts";
import { autoTagCallDisposition } from "../_shared/call-dispositions/autoDisposition.ts";
import { recordSafetyFactsFromCall } from "../_shared/safety/callFacts.ts";
import { captureLeadAfterCall, toolCaptureLead } from "../_shared/call-leads/runtime.ts";
import { buildIdentityContext, lookupCallerIdentity, mergeCallerContext } from "../_shared/identity-resolution.ts";
import { getSealPolicy, sealCallArtifacts } from "../_shared/trust/vault.ts";
import { recordAttemptOutcome } from "../_shared/number-reputation/attempts.ts";
import { processWebhook } from "../_shared/voice-hardening/router.ts";
import { buildReplayPayload, claimEvent, completeEvent, failEvent, supabaseLedgerStore } from "../_shared/voice-hardening/ledger.ts";
import { detectEmergencyText } from "../_shared/voice-resilience/emergencyFastPath.ts";
import { ladderResponse } from "../_shared/voice-resilience/vapiRouting.ts";
import { effectiveLevel, loadLadderRouting, loadReducedAssistantId, recordOutcome } from "../_shared/voice-resilience/runtime.ts";
import { findEscalationTarget, isValidE164 } from "../_shared/voice-hardening/escalation.ts";
import { buildHumanTransferPatch, humanTransferToolReply, pickTransferDestination } from "../_shared/voice-hardening/humanTransfer.ts";
import { evaluateRoutedTransfer, type RuntimeInput } from "../_shared/call-routing/runtime.ts";
import { isAfterHoursInZone } from "../_shared/call-routing/afterHours.ts";
import { createFlagEvaluator } from "../_shared/flags/flagEval.ts";
import { isAfterHoursInZone, wallClockAsUtc } from "../_shared/call-routing/hours.ts";
import { routeTransfer, type RoutingSources } from "../_shared/call-routing/live.ts";
import { planTransfer, resolveRollout } from "../_shared/on-call-transfer/runtime.ts";
import { recordTransferOutcome } from "../_shared/on-call-transfer/outcome.ts";
import { createFlagEvaluator } from "../_shared/flags/flagEval.ts";
import { findDuplicateBooking } from "../_shared/voice-hardening/bookingIdempotency.ts";
import { planDisclosure, recordDisclosureOutcome } from "../_shared/ai-disclosure/ledger.ts";
import { FAIR_SALE_AGENT_RULES } from "../_shared/fair-sale/scripts.ts";
import { toolFairSaleCheck, toolFairSaleTrustedContact } from "../_shared/fair-sale/voice.ts";
import { buildCallScriptsContextVariable } from "../_shared/call-scripts/runtime.ts";
import { formatPriceLine, matchPriceItems } from "../_shared/price-book/match.ts";
import { agentHold, agentQuote, agentSummaryChannel, finalizeAgentCall, identifyCaller, type CallContext } from "../_shared/agent-callers/engine.ts";
import { buildPorts, loadAgentSettings } from "../_shared/agent-callers/runtime.ts";
// supabase/functions/vapi-webhook/index.ts
//
// Server URL for the Vapi "Vireek Receptionist" production assistant(s).
// One Edge Function, routed internally by `message.type`:
//   - assistant-request             -> BEFORE the call connects: inject a
//                                       `caller_context` template variable
//                                       (returning-caller name + warranty
//                                       status) so the assistant's system
//                                       prompt can reference {{caller_context}}
//   - transfer-destination-request  -> live call transfer to profiles.forwarding_number
//   - tool-calls                    -> book_appointment / lookup_customer /
//                                       check_weather / flag_emergency_call /
//                                       request_human_transfer / lookup_price / search_knowledge /
//                                       capture_vertical_intake (Voice Platform)
//   - status-update / end-of-call-report / hang / other lifecycle events
//                                    -> upsert the `calls` row (drives the
//                                       existing emergency-notification DB
//                                       trigger — see 20260831090000_notifications_and_audit_log.sql)
//
// ─────────────────────────────────────────────────────────────────────────
// IMPORTANT — read before trusting this in production
// ─────────────────────────────────────────────────────────────────────────
// This was written from Vapi's documented Server URL contract as of this
// assistant's last verified knowledge. I do not have live web access in
// this environment, so I could not re-check https://docs.vapi.ai at the
// moment this file was generated. Two things are worth explicitly
// re-verifying against current Vapi docs before you rely on this in
// production, because Vapi has changed these shapes before:
//   1. The exact header name Vapi sends its Server URL secret in
//      (implemented here as `x-vapi-secret`, matching the assistant-level
//      "Server URL Secret" feature).
//   2. The exact response shape expected for `transfer-destination-request`
//      (implemented here as `{ destination: { type: "number", number, message } }`)
//      and for `tool-calls` (`{ results: [{ toolCallId, result }] }`).
// If either has changed, log the raw payload (see `logEvent`) on a real
// call and adjust the two response builders near the bottom of this file
// accordingly — the tenant-resolution, security, and database logic below
// do not depend on that shape and will keep working either way.
//
// ─────────────────────────────────────────────────────────────────────────
// Required secrets (set with `supabase secrets set`, never hardcode):
//   SUPABASE_URL                — already provided by the platform
//   SUPABASE_SERVICE_ROLE_KEY   — already provided by the platform
//   VAPI_SERVER_SECRET          — the same value you put in the Vapi
//                                  assistant's "Server URL Secret" field
// ─────────────────────────────────────────────────────────────────────────
//
// Deploy:
//   supabase functions deploy vapi-webhook --no-verify-jwt
//
// (--no-verify-jwt is required: Vapi calls this endpoint server-to-server
// with its own secret, not a Supabase user JWT, so Supabase's built-in JWT
// gate must be disabled for this function specifically.)

import { createClient, SupabaseClient } from "npm:@supabase/supabase-js@2.57.4";
import { assignBestTechnician } from "../_shared/dispatch/assign.ts";
import { extractVapiCostLines, recordCallCostLines } from "../_shared/billing/callCostCapture.ts";
import { syncJobToExternalProviders } from "../_shared/dispatch/externalJobSync.ts";
import { voiceBookingGuard, voiceCheckAvailability } from "../_shared/booking/voiceBooking.ts";
import { bookedMessage, findVoiceBookedJob, formatBookedTime, loadTenantTimezone, localDayBoundsUtc, parseCallerDatetime, recoverBookedAfterFailure } from "../_shared/booking/voiceBookingSupport.ts";
import { governVoiceTool, recordVoiceToolOutcome } from "../_shared/agent-run/voiceGovernance.ts";
import { holdBookingIfNeeded, holdPriceQuoteIfNeeded } from "../_shared/governance/commitThresholds.ts";
import { isAutomationEnabled } from "../_shared/automation/gate.ts";
import { sendEmail } from "../_shared/notify/deliver.ts";
import { analyzeCallIntelligence } from "../_shared/ai-core/callIntelligence.ts";
import { getFeatureGate, recordProvenanceSidecar } from "../_shared/ai-transparency/gate.ts";
import { verifyPriceAccuracy, type PriceLookupLite } from "../_shared/ai-core/priceEnforcement.ts";
import { extractPromises, computeDueAt } from "../_shared/ai-core/promiseExtraction.ts";
import { finalizePriceConversation, logPolicyLookup, lookupPolicyReply, recordPlaybookEvents, resolveJurisdictionState } from "../_shared/price-playbook/runtime.ts";
import { toolSearchKnowledge } from "../_shared/knowledge/search.ts";
import { applyEmergencyOverride, lookupPriceDeterministic } from "../_shared/vertical-ai/runtime.ts";
import { outdoorTempForRules, voiceCheckWeather } from "../_shared/voice-weather/tool.ts";
import { createSupabasePorts, promptCanaries } from "../_shared/voice-security/ports.ts";
import { finalizeToolResult, guardToolCall, type GateResult } from "../_shared/voice-security/gate.ts";
import { completeVerification, requestCallback, requestVerification } from "../_shared/voice-security/verifyTools.ts";
import { loadTierConfig } from "../_shared/voice-security/riskTiers.ts";
import { deriveCallKind } from "../_shared/voice-security/toolPolicy.ts";
import { neutralizeUntrusted } from "../_shared/voice-security/outputFilter.ts";
import { scanPromptInjection } from "../_shared/ai-core/aiSecurity.ts";
import { EMBEDDING_ADAPTER } from "../_shared/ai-core/registry.ts";
import {
  embedFact,
  findNearDuplicate,
  readConfig as readMemoryEmbeddingsConfig,
  storeMemoryEmbedding,
} from "../_shared/customer-memory/embeddings.ts";
import { sendCompliantSms } from "../_shared/messaging/sendSms.ts";
import { renderScript } from "../_shared/voice-brand/scripts.ts";
import { decideTextFallback } from "../_shared/voice-accessibility/accessibility.ts";
import { captureVerticalIntake, loadVerticalContext, resolveVoiceAssistantTenant } from "../_shared/verticals/context.ts";
import { buildAgentSquad } from "../_shared/ai-core/agentOrchestration.ts";
import { loadVoiceOverride } from "../_shared/voice/voiceOverride.ts";
import { resolveVapiVoice } from "../_shared/voice/voiceMap.ts";
import { recordLanguageFromCall, resolveVoiceLanguage } from "../_shared/i18n/customerLanguage.ts";
import { resolveLiveTransfer } from "../_shared/call-routing/live.ts";
import { createSupabaseRoutingPorts } from "../_shared/call-routing/ports.ts";
import { loadRoutingHints } from "../_shared/call-routing/hints.ts";
import type { BusinessHours as RoutingBusinessHours } from "../_shared/call-routing/engine.ts";
import { bindTrace, releaseTrace, traceFor } from "../_shared/observability/requestTrace.ts";
import { deriveTraceId } from "../_shared/observability/traceContext.ts";
import { classifyToolResult, isBookingSuccess, recordEndOfCall, recordTraceEvent, runInBackground } from "../_shared/observability/recorder.ts";
import { buildIncidentVoiceContext, getAreaGuidance, getBookingIncidentNote, ingestIncidentContact, linkJobToIncidentContact } from "../_shared/mass-incident/runtime.ts";
import { buildInterpreterContext, customGreeting, loadInterpreterSettings, recordAssistantCall } from "../_shared/interpreter/runtime.ts";
import { normalizeInterpLang } from "../_shared/interpreter/languages.ts";
import {
  areaTechnicians,
  computeAreaQuote,
  evaluateAddress,
  formatCents,
  loadTenantServiceAreas,
  outOfAreaReply,
  pickAreaTechnician,
  type ServiceAreaSettingsRow,
} from "../_shared/service-areas/resolve.ts";
import { asFraudDb, resolveInboundCap, settleCall } from "../_shared/fraud/outboundGate.ts";
import { recordInboundRevocation } from "../_shared/compliance/consentChecks.ts";

// ---------------------------------------------------------------------------
// Types (only the fields we actually read — Vapi payloads carry much more)
// ---------------------------------------------------------------------------

interface VapiCall {
  id?: string;
  assistantId?: string;
  phoneCallProviderId?: string;
  phoneNumberId?: string;
  phoneNumber?: { id?: string; number?: string };
  customer?: { number?: string | null; name?: string | null } | null;
  startedAt?: string;
  endedAt?: string;
}

interface VapiToolCallFunction {
  name?: string;
  arguments?: unknown;
}

interface VapiToolCall {
  id?: string;
  toolCallId?: string;
  type?: string;
  function?: VapiToolCallFunction;
}

interface VapiMessage {
  type?: string;
  call?: VapiCall;
  phoneNumber?: { id?: string; number?: string };
  toolCalls?: VapiToolCall[];
  toolCallList?: VapiToolCall[];
  transcript?: string;
  summary?: string;
  recordingUrl?: string;
  endedReason?: string;
  durationSeconds?: number;
  cost?: number;
  costBreakdown?: Record<string, unknown>;
  artifact?: {
    transcript?: string;
    recordingUrl?: string;
    recording?: { stereoUrl?: string; mono?: { combinedUrl?: string } };
  };
  analysis?: {
    summary?: string;
    successEvaluation?: string | boolean;
  };
}

interface VapiWebhookBody {
  message?: VapiMessage;
}

interface TenantContext {
  userId: string;
  forwardingNumber: string | null;
  escalationRules: EscalationRule[] | null;
  assistantName: string | null;
  /** business_profile.assistant_voice (dashboard picker id); mapped by _shared/voice/voiceMap.ts. */
  assistantVoice: string | null;
  assistantId: string | null;
  onCallSchedule: OnCallEntry[] | null;
  surgeModeEnabled: boolean;
  surgeModeMessage: string | null;
  surgeModePriority: string | null;
  surgeMaxBookingsPerDay: number | null;
  businessHours: BusinessHoursMap | null;
  /** business_profile.timezone (IANA). null => legacy UTC behaviour for hours/on-call math. */
  timezone: string | null;
  holidays: HolidayEntry[] | null;
  afterHoursFee: number | null;
  afterHoursFeeNote: string | null;
  commercialSlaPolicy: string | null;
  agentOrchestrationEnabled: boolean;
  /** True when profiles.status or subscription_status is suspended/canceled — AI answering must not run. */
  regional: Regional;
  isSuspended: boolean;
  /** Set only for API-created (Voice Platform) assistants. */
  voiceAssistantId?: string | null;
}
interface EscalationRule {
  id?: string;
  trigger?: "emergency" | "after_hours" | "no_answer" | "human_request";
  action?: "transfer" | "sms" | "email";
  target?: string;
  note?: string;
}

// ---------------------------------------------------------------------------
// HTTP plumbing
// ---------------------------------------------------------------------------

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, x-vapi-secret",
};

function jsonResponse(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

// Never put a phone number, transcript, or secret in a log line.
function logEvent(event: string, requestId: string, extra: Record<string, unknown> = {}) {
  console.log(JSON.stringify({ event, requestId, traceId: traceFor(requestId), ...redact(extra) }));
}

function logError(event: string, requestId: string, error: unknown, extra: Record<string, unknown> = {}) {
  console.error(
    JSON.stringify({
      event,
      requestId,
      traceId: traceFor(requestId),
      error: error instanceof Error ? error.message : String(error),
      ...redact(extra),
    }),
  );
}
// Persists an incoming-webhook event to `webhook_logs` so it's visible in
// the dashboard's Webhook Logs page. Fire-and-forget: never let a logging
// failure break the actual webhook response.
async function logToDb(
  admin: SupabaseClient,
  opts: {
    userId?: string | null;
    eventType: string;
    status: 'success' | 'error';
    requestId: string;
    errorMessage?: string;
  },
) {
  try {
    await admin.from('webhook_logs').insert({
      user_id: opts.userId ?? null,
      direction: 'incoming',
      event_type: opts.eventType,
      status: opts.status,
      request_id: opts.requestId,
      error_message: opts.errorMessage ?? null,
    });
  } catch {
    // Table may not exist yet if the migration hasn't been applied —
    // never let this break the real webhook handling.
  }
}

const SENSITIVE_KEYS = new Set([
  "transcript",
  "phone",
  "caller_phone",
  "customer_phone",
  "forwarding_number",
  "number",
  "secret",
  "authorization",
]);

function redact(obj: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (SENSITIVE_KEYS.has(k.toLowerCase())) {
      out[k] = typeof v === "string" ? maskPhone(v) : "[redacted]";
    } else {
      out[k] = deepRedact(v);
    }
  }
  return out;
}

function maskPhone(value: string): string {
  if (!value) return value;
  return value.length > 4 ? `***${value.slice(-4)}` : "***";
}


// ---------------------------------------------------------------------------
// Tenant resolution
// ---------------------------------------------------------------------------
//
// Priority order (per spec):
//   1. Vapi-provided call.assistantId  (cannot be spoofed by the caller —
//      it's generated by Vapi itself once the request's secret is verified)
//   2. Vapi-provided call.phoneNumberId / phoneNumber.id
//   3. Voice Platform: API-created assistants / numbers (voice_assistants,
//      voice_numbers) — only consulted when 1 and 2 found no business
//   4. fail safely (return null) — we never fall back to a client-supplied
//      user_id anywhere in this file.

async function resolveTenant(
  admin: SupabaseClient,
  message: VapiMessage,
  requestId: string,
): Promise<TenantContext | null> {
  const assistantId = message.call?.assistantId;
  const phoneNumberId = message.call?.phoneNumberId ?? message.phoneNumber?.id;

  if (!assistantId && !phoneNumberId) {
    logEvent("tenant_resolution_missing_identifiers", requestId, {});
    return null;
  }

  let query = admin
    .from("business_profile")
    .select("user_id, escalation_rules, assistant_name, assistant_voice, vapi_assistant_id, on_call_schedule, surge_mode_enabled, surge_mode_message, surge_mode_priority, surge_max_bookings_per_day, business_hours, holidays, after_hours_fee, after_hours_fee_note, commercial_sla_policy, timezone")
    .limit(1);

  if (assistantId) {
    query = query.eq("vapi_assistant_id", assistantId);
  } else if (phoneNumberId) {
    query = query.eq("vapi_phone_number_id", phoneNumberId);
  }

  const { data: businessRows, error: businessError } = await query;

  if (businessError) {
    logError("tenant_resolution_query_failed", requestId, businessError);
    return null;
  }

  const business = businessRows?.[0];

  // If assistantId lookup found nothing, try phoneNumberId as a fallback
  // (some events only carry one of the two identifiers).
  let resolvedBusiness = business;
  let voiceAssistantRowId: string | null = null;
  if (!resolvedBusiness && assistantId && phoneNumberId) {
    const { data: fallbackRows, error: fallbackError } = await admin
      .from("business_profile")
      .select("user_id, escalation_rules, assistant_name, assistant_voice, vapi_assistant_id, on_call_schedule, surge_mode_enabled, surge_mode_message, surge_mode_priority, surge_max_bookings_per_day, business_hours, holidays, after_hours_fee, after_hours_fee_note, commercial_sla_policy")
      .eq("vapi_phone_number_id", phoneNumberId)
      .limit(1);
    if (fallbackError) {
      logError("tenant_resolution_fallback_query_failed", requestId, fallbackError);
    } else {
      resolvedBusiness = fallbackRows?.[0];
    }
  }

  if (!resolvedBusiness) {
    // Voice Platform: API-created assistants/numbers. Additive — only reached when no home-services tenant matched.
    const vp = await resolveVoiceAssistantTenant(admin, { vapiAssistantId: assistantId, phoneNumberId });
    if (vp) {
      const { data: vpBusiness } = await admin
        .from("business_profile")
        .select("user_id, escalation_rules, assistant_name, assistant_voice, vapi_assistant_id, on_call_schedule, surge_mode_enabled, surge_mode_message, surge_mode_priority, surge_max_bookings_per_day, business_hours, holidays, after_hours_fee, after_hours_fee_note, commercial_sla_policy")
        .eq("user_id", vp.userId)
        .maybeSingle();
      resolvedBusiness = { ...(vpBusiness ?? { user_id: vp.userId }), vapi_assistant_id: vp.vapiAssistantId };
      voiceAssistantRowId = vp.voiceAssistantId;
    } else {
      logEvent("tenant_resolution_no_match", requestId, { assistant_id: assistantId ?? null, phone_number_id: phoneNumberId ?? null });
      return null;
    }
  }

  const { data: profile, error: profileError } = await admin
    .from("profiles")
    .select("forwarding_number, status, subscription_status, agent_orchestration_enabled")
    .eq("id", resolvedBusiness.user_id)
    .maybeSingle();

  if (profileError) {
    logError("tenant_resolution_profile_lookup_failed", requestId, profileError);
  }

  return {
    userId: resolvedBusiness.user_id,
    forwardingNumber: profile?.forwarding_number ?? null,
    escalationRules: (resolvedBusiness.escalation_rules as EscalationRule[] | null) ?? null,
    assistantName: resolvedBusiness.assistant_name ?? null,
    assistantVoice: resolvedBusiness.assistant_voice ?? null,
    assistantId: resolvedBusiness.vapi_assistant_id ?? null,
    onCallSchedule: (resolvedBusiness.on_call_schedule as OnCallEntry[] | null) ?? null,
    surgeModeEnabled: Boolean(resolvedBusiness.surge_mode_enabled),
    surgeModeMessage: resolvedBusiness.surge_mode_message ?? null,
    surgeModePriority: resolvedBusiness.surge_mode_priority ?? null,
    surgeMaxBookingsPerDay: resolvedBusiness.surge_max_bookings_per_day ?? null,
    businessHours: (resolvedBusiness.business_hours as BusinessHoursMap | null) ?? null,
    timezone: typeof resolvedBusiness.timezone === "string" && resolvedBusiness.timezone.trim() !== "" ? resolvedBusiness.timezone.trim() : null,
    holidays: (resolvedBusiness.holidays as HolidayEntry[] | null) ?? null,
    timezone: typeof resolvedBusiness.timezone === "string" && resolvedBusiness.timezone !== "" ? resolvedBusiness.timezone : null,
    afterHoursFee: resolvedBusiness.after_hours_fee ?? null,
    afterHoursFeeNote: resolvedBusiness.after_hours_fee_note ?? null,
    commercialSlaPolicy: resolvedBusiness.commercial_sla_policy ?? null,
    regional: await loadRegional(admin, resolvedBusiness.user_id),
    agentOrchestrationEnabled: Boolean(profile?.agent_orchestration_enabled),
    voiceAssistantId: voiceAssistantRowId,
    isSuspended:
      profile?.status === "suspended" ||
      profile?.status === "canceled" ||
      profile?.subscription_status === "suspended",
  };
}


// ---------------------------------------------------------------------------
// calls table helper — upsert-by-vapi_call_id so multiple events for the
// same call (tool-calls, then end-of-call-report) land on one row instead
// of creating duplicates.
// ---------------------------------------------------------------------------

async function upsertCallRow(
  admin: SupabaseClient,
  tenant: TenantContext,
  vapiCallId: string | undefined,
  patch: Record<string, unknown>,
  requestId: string,
): Promise<{ id: string; user_id: string } | null> {
  if (!vapiCallId) {
    logEvent("call_upsert_skipped_no_vapi_call_id", requestId, {});
    return null;
  }

  // Single atomic INSERT ... ON CONFLICT (vapi_call_id) DO UPDATE, instead
  // of SELECT-then-branch. That old pattern let two concurrent Vapi events
  // for the same call (a tool-call racing status-update, or the final
  // end-of-call-report racing a late tool-call) both see "no row yet" and
  // both try to INSERT — the unique index on vapi_call_id then failed the
  // second insert outright, silently dropping whatever that event carried
  // (transcript, booking status, emergency flag). A single upsert statement
  // is atomic at the database level: Postgres itself serializes concurrent
  // writers against the same vapi_call_id, so the second writer always
  // lands as a real merge, never a lost write. Only the columns present in
  // `patch` are touched — this is a merge, not a full-row replace, so an
  // earlier event's data (e.g. caller_name from call-start) is never wiped
  // out by a later, narrower patch (e.g. just is_emergency from a tool-call).
  const attemptUpsert = () =>
    admin
      .from("calls")
      .upsert({ ...patch, vapi_call_id: vapiCallId, user_id: tenant.userId }, { onConflict: "vapi_call_id" })
      .select("id, user_id")
      .maybeSingle();

  let { data, error } = await attemptUpsert();

  // One retry for a transient failure only (network blip, connection reset)
  // — a real conflict is exactly what onConflict already resolved, so this
  // is purely resilience, not a second attempt at fixing the race itself.
  if (error) {
    logError("call_upsert_failed_retrying", requestId, error);
    ({ data, error } = await attemptUpsert());
  }

  if (error) {
    logError("call_upsert_failed", requestId, error);
    return null;
  }

  return data;
}

// ---------------------------------------------------------------------------
// transfer-destination-request
// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// Caller intelligence — used by assistant-request (below) to let the AI
// greet a returning caller by name and know their last job/warranty status
// BEFORE the conversation starts, instead of waiting for it to decide to
// call the lookup_customer tool mid-call.
// ---------------------------------------------------------------------------
const MAX_MEMORY_PER_CUSTOMER = 20;
const MEMORY_CATEGORIES = new Set(["preference", "property_detail", "recurring_issue", "access_info", "note"]);

async function saveCustomerMemoryFact(
  admin: SupabaseClient,
  userId: string,
  customerPhone: string,
  fact: string,
  category: string,
  source: "ai_tool" | "auto_extracted",
  callId: string | null,
): Promise<void> {
  const cleanFact = fact.trim().slice(0, 300);
  if (!cleanFact) return;

  const { data: existing } = await admin
    .from("customer_memory")
    .select("id")
    .eq("user_id", userId)
    .eq("customer_phone", customerPhone)
    .ilike("fact", `%${cleanFact.slice(0, 40)}%`)
    .limit(1);
  if (existing && existing.length > 0) return; // already noted, skip duplicate

  // Semantic near-duplicate check + embedding. Flag CUSTOMER_MEMORY_EMBEDDINGS, default OFF; fail-soft.
  const embedCfg = readMemoryEmbeddingsConfig((k) => Deno.env.get(k));
  const embedded =
    embedCfg.enabled && EMBEDDING_ADAPTER.isConfigured()
      ? await embedFact(
          async (texts, o) => {
            const r = await EMBEDDING_ADAPTER.embed({ input: texts, inputType: "search_document", timeoutMs: o.timeoutMs });
            return { vectors: r.vectors, model: r.model };
          },
          cleanFact,
          embedCfg.timeoutMs,
        )
      : null;
  if (embedded) {
    const dup = await findNearDuplicate(admin, { userId, customerPhone, embedded, threshold: embedCfg.dedupeThreshold });
    if (dup) return; // the same fact is already stored under different wording
  }

  const { data: inserted } = await admin
    .from("customer_memory")
    .insert({
      user_id: userId,
      customer_phone: customerPhone,
      category: MEMORY_CATEGORIES.has(category) ? category : "note",
      fact: cleanFact,
      source,
      call_id: callId,
    })
    .select("id")
    .single();
  if (embedded && inserted?.id) await storeMemoryEmbedding(admin, String(inserted.id), cleanFact, embedded);

  const { data: allRows } = await admin
    .from("customer_memory")
    .select("id")
    .eq("user_id", userId)
    .eq("customer_phone", customerPhone)
    .order("created_at", { ascending: false });
  if (allRows && allRows.length > MAX_MEMORY_PER_CUSTOMER) {
    const staleIds = allRows.slice(MAX_MEMORY_PER_CUSTOMER).map((r) => r.id);
    await admin.from("customer_memory").delete().in("id", staleIds);
  }
}

async function buildCustomerMemoryContextVariable(
  admin: SupabaseClient,
  tenant: TenantContext,
  callerNumber: string | null,
): Promise<string> {
  if (!callerNumber) return "";

  const { data: memories } = await admin
    .from("customer_memory")
    .select("fact, category")
    .eq("user_id", tenant.userId)
    .eq("customer_phone", callerNumber)
    .order("created_at", { ascending: false })
    .limit(12);

  if (!memories || memories.length === 0) return "";

  // Memory is keyed by the (spoofable) caller ID and is stored text, so: only low-risk categories go into the prompt
  // (access_info / property_detail / note stay out until a verified tool call), and every fact is neutralized.
  const scan = (t: string) => {
    const s = scanPromptInjection(t);
    return { score: s.score, rules: s.rules };
  };
  const lines = memories
    .filter((m) => m.category === "preference" || m.category === "recurring_issue")
    .map((m) => neutralizeUntrusted(String(m.fact ?? ""), { source: "customer_memory", maxChars: 300, scan }).text)
    .filter((t): t is string => !!t)
    .map((t) => `- ${t}`)
    .join("\n");
  if (!lines) return "";
  return `Known facts about this returning customer from prior calls (use naturally, don't recite as a list):\n${lines}`;
}

async function buildCallerContextVariable(
  admin: SupabaseClient,
  tenant: TenantContext,
  callerNumber: string | null,
): Promise<string> {
  if (!callerNumber) {
    return "No caller ID was available for this call — treat this as a new caller.";
  }

  const { data: pastCalls } = await admin
    .from("calls")
    .select("caller_name")
    .eq("user_id", tenant.userId)
    .eq("caller_phone", callerNumber)
    .order("call_datetime", { ascending: false })
    .limit(1);

  const { data: pastJobs } = await admin
    .from("jobs")
    .select("customer_name, service_type, job_status, scheduled_datetime, warranty_expires_at")
    .eq("user_id", tenant.userId)
    .eq("customer_phone", callerNumber)
    .order("scheduled_datetime", { ascending: false })
    .limit(1);

  const knownName = pastJobs?.[0]?.customer_name || pastCalls?.[0]?.caller_name || null;
  const latestJob = pastJobs?.[0];

  if (!knownName && !latestJob) {
    return "This is a new caller with no prior history on file — greet them normally and do not imply you already know them.";
  }

  const parts: string[] = [
    `Returning caller${knownName ? ` named ${knownName}` : ""}. You may greet them by name naturally.`,
  ];

  if (latestJob) {
    parts.push(
      `Last service: ${latestJob.service_type ?? "a service call"} (${latestJob.job_status})${
        latestJob.scheduled_datetime ? ` on ${new Date(latestJob.scheduled_datetime).toDateString()}` : ""
      }.`,
    );

    if (latestJob.warranty_expires_at) {
      const stillCovered = new Date(latestJob.warranty_expires_at).getTime() >= Date.now();
      parts.push(
        stillCovered
          ? `That job is still under warranty until ${new Date(latestJob.warranty_expires_at).toDateString()} — if this call is about the same issue, say so and don't quote a repair charge before the office confirms.`
          : `That job's warranty has expired, so treat any related issue as a new billable visit.`,
      );
    }
  }

  parts.push("Only state facts given here — never invent details about the caller or their history.");

  return parts.join(" ");
}
// ---------------------------------------------------------------------------
// Commercial vs Residential — Sameday advertises "adapts to residential
// priorities and commercial SLAs" as a differentiator. Looks up the
// caller's most recent job for customer_type/SLA fields (see
// 20260913080000_commercial_residential_customer_type.sql) and combines it
// with the business's own free-text commercial_sla_policy, so the AI can
// treat a commercial, SLA-bound account differently — with no policy
// specifics hardcoded here.
// ---------------------------------------------------------------------------

async function buildCustomerTypeContextVariable(
  admin: SupabaseClient,
  tenant: TenantContext,
  callerNumber: string | null,
): Promise<string> {
  if (!callerNumber) {
    return "";
  }

  const { data: pastJobs } = await admin
    .from("jobs")
    .select("customer_type, sla_response_hours, contract_reference")
    .eq("user_id", tenant.userId)
    .eq("customer_phone", callerNumber)
    .order("scheduled_datetime", { ascending: false })
    .limit(1);

  const latestJob = pastJobs?.[0];
  const parts: string[] = [];

  if (latestJob?.customer_type === "commercial") {
    parts.push(
      `This caller is a COMMERCIAL account${
        latestJob.contract_reference ? ` (contract/reference: ${latestJob.contract_reference})` : ""
      }.`,
    );
    if (latestJob.sla_response_hours) {
      parts.push(
        `They have a contracted ${latestJob.sla_response_hours}-hour response SLA — treat scheduling for this call as priority and don't offer a slower timeline than that without flagging it.`,
      );
    }
  } else if (latestJob?.customer_type === "residential") {
    parts.push("This caller is a residential customer — standard scheduling and pricing applies.");
  }

  if (tenant.commercialSlaPolicy) {
    parts.push(`Business policy for commercial/SLA accounts: ${tenant.commercialSlaPolicy}`);
  }

  return parts.join(" ");
}

// ---------------------------------------------------------------------------
// assistant-request — Vapi calls this right as the call starts, BEFORE the
// assistant says anything, letting the server return per-call overrides.
//
// We do NOT reconstruct the whole assistant config here — voice, tone, and
// the base system prompt still live on the assistant itself in the Vapi
// dashboard. We only inject one template variable, `caller_context`, which
// the business's system prompt should reference (e.g. include the line
// "Caller info: {{caller_context}}" in the prompt). That keeps the blast
// radius small: if this lookup is slow or fails, the call still proceeds.
//
// Note: assistant-request events typically won't carry call.assistantId yet
// (that's literally what we're being asked to supply) — resolveTenant
// already falls back to phoneNumberId in that case, so no change needed
// there.
//
// NOT LIVE-VERIFIED — same caveat as the file header: re-check the current
// `assistant-request` response shape (`assistantId` + `assistantOverrides.
// variableValues`) against Vapi's docs before relying on this in
// production, and specifically confirm what an empty `{}` response does
// when no tenant matches — it should fall back to a default assistant on
// the phone number, but that must be verified, since a wrong shape here
// could drop the call instead of just skipping personalization.
// ---------------------------------------------------------------------------

async function handleAssistantRequest(admin: SupabaseClient, message: VapiMessage, requestId: string) {
  const tenant = await resolveTenant(admin, message, requestId);

  if (!tenant || !tenant.assistantId) {
    logEvent("assistant_request_no_tenant", requestId, {});
    return jsonResponse({});
  }
  const blockDecision = await checkInboundBlock(
    admin,
    tenant.userId,
    message.call?.customer?.number ?? null,
    message.call?.phoneNumber?.number ?? null,
  );
  if (blockDecision.blocked) {
    logEvent("assistant_request_caller_blocked", requestId, { user_id: tenant.userId, reason: blockDecision.reason });
    return jsonResponse({ error: "Caller blocked." });
  }
  // Hard stop before the AI connects. past_due is intentionally allowed
  // (grace period); only suspended/canceled cut service and avoid Vapi/LLM cost.
  if (tenant.isSuspended) {
    logEvent("assistant_request_account_suspended", requestId, { user_id: tenant.userId });
    // No assistantId → Vapi must not attach the live AI assistant.
    // Phone numbers must use Server URL for assistant selection (not a
    // static assistantId on the number), otherwise this gate is bypassed.
    return jsonResponse({
      error: "Account suspended. AI call answering is disabled until billing is restored.",
    });
  }

  const callerNumber = message.call?.customer?.number ?? null;
  // Free-plan inbound minute allowance. Default mode is SHADOW (never alters the call; logs would_block in the
  // background). Fail-open on any error/timeout. On-call / escalation numbers and VIP customers are never blocked.
  // Runs only once the owner is known and the call can still be redirected (here, before the AI connects).
  {
    const gate = await runInboundAllowanceGate(
      admin as unknown as FraudDb,
      {
        userId: tenant.userId,
        requestId,
        callId: message.call?.id ?? null,
        callerNumber,
        forwardingNumber: tenant.forwardingNumber,
        priorityNumbers: [
          ...(tenant.onCallSchedule ?? []).map((e) => e.phone),
          ...(tenant.escalationRules ?? []).map((r) => r.target),
        ],
        source: "vapi-webhook",
      },
      {
        enforcementMode: async () => {
          const { data } = await admin.from("fraud_settings").select("enforcement_mode").eq("id", true).maybeSingle();
          return (data as { enforcement_mode?: string } | null)?.enforcement_mode ?? null;
        },
        isVipCaller: async () => {
          if (!callerNumber) return false;
          const { data } = await admin
            .from("customers")
            .select("id")
            .eq("user_id", tenant.userId)
            .eq("phone", callerNumber)
            .or("lifecycle_stage.eq.vip,tags.cs.{VIP}")
            .limit(1);
          return Array.isArray(data) && data.length > 0;
        },
        plan: async () => {
          const { data } = await admin.from("profiles").select("plan").eq("id", tenant.userId).maybeSingle();
          return (data as { plan?: string } | null)?.plan ?? null;
        },
      },
    );
    logEvent("assistant_request_inbound_gate", requestId, { user_id: tenant.userId, reason: gate.reason, mode: gate.mode, latency_ms: gate.latencyMs });
    if (gate.action === "respond") {
      return jsonResponse(gate.response);
    }
  }
  // Owner's overage cap: forward to a person instead of adding billable AI minutes. Fails open.
  if (
    await overageCapReached(admin, tenant.userId, {
      forwardingNumber: tenant.forwardingNumber,
      callerNumber,
      priorityNumbers: [
        ...(tenant.onCallSchedule ?? []).map((e) => e.phone),
        ...(tenant.escalationRules ?? []).map((r) => r.target),
      ],
    })
  ) {
    logEvent("assistant_request_overage_cap", requestId, { user_id: tenant.userId });
    return jsonResponse({ destination: { type: "number", number: tenant.forwardingNumber, message: "Connecting you to our team." } });
  }
  // Published call-routing flow BEFORE the AI answers (flags call_routing_runtime + call_routing_live + call_routing_preai,
  // all off by default). Only a human destination changes anything: the call is forwarded and the AI is skipped (Vapi
  // assistant-request `destination`; Vapi allows 7.5 s, evaluation is capped at 800 ms). Time-based rules only: nothing is
  // known about the caller yet. Account suspension, caller blocks and the inbound allowance above always run first.
  {
    const preAiFlags = createFlagEvaluator({ rpc: admin.rpc.bind(admin) });
    const routed = await evaluatePreAiRouting(
      {
        admin,
        isOn: (key, tenantId) => preAiFlags.isOn(key, tenantId, false),
        log: (event, data) => logEvent(event, requestId, data),
      },
      {
        tenantId: tenant.userId,
        vapiCallId: message.call?.id ?? null,
        businessHours: (tenant.businessHours ?? null) as RuntimeInput["businessHours"],
        holidays: tenant.holidays,
        emergency: false,
        language: "",
        legacy: { source: "none", number: null },
      },
    );
    if (routed.applied && routed.destination) {
      logEvent("assistant_request_routed_to_human", requestId, { user_id: tenant.userId, routing_mode: routed.mode });
      return jsonResponse({ destination: { type: "number", number: routed.destination.number, message: routed.destination.message } });
    }
  }
  try {
    const { level } = await effectiveLevel(admin, tenant.userId);
    const ladderRoute = level > 0 ? ladderResponse(level, await loadLadderRouting(admin, tenant.userId)) : null;
    if (ladderRoute) {
      logEvent("assistant_request_degraded", requestId, { user_id: tenant.userId, level });
      return jsonResponse(ladderRoute);
    }
  } catch (err) {
    logError("ladder_lookup_failed_open", requestId, err, {});
  }
  const identity = await lookupCallerIdentity(admin, tenant.userId, { phone: callerNumber });
  const callerContext = mergeCallerContext(
    await buildCallerContextVariable(admin, tenant, callerNumber),
    buildIdentityContext(identity),
  );
  const customerTypeContext = await buildCustomerTypeContextVariable(admin, tenant, callerNumber);
  const surgeContext = buildSurgeContextVariable(tenant);
  const afterHoursContext = buildAfterHoursContextVariable(tenant, new Date());
  const customerMemoryContext = await buildCustomerMemoryContextVariable(admin, tenant, callerNumber);
  const voiceLanguage = await resolveVoiceLanguage(admin, tenant.userId, callerNumber, tenant.assistantName);
  const interpSettings = await loadInterpreterSettings(admin, tenant.userId); // null when the feature is off; never throws
  let firstMessageText: string | null = voiceLanguage.firstMessage;
  if (interpSettings) {
    const interpLang = normalizeInterpLang(voiceLanguage.language);
    if (interpLang && interpSettings.languages.includes(interpLang)) {
      const { data: prof } = await admin.from("profiles").select("company_name").eq("id", tenant.userId).maybeSingle();
      const custom = customGreeting(interpSettings, interpLang, (prof?.company_name as string | null) ?? null, tenant.assistantName);
      if (custom) firstMessageText = custom;
    }
  }
  const serviceAreaContext = await buildServiceAreaContextVariable(admin, tenant);
  const incidentContext = await buildIncidentVoiceContext(admin, tenant.userId);
  const disclosurePlan = await planDisclosure(admin, { userId: tenant.userId, vapiCallId: message.call?.id ?? null, callerLanguage: voiceLanguage.language });
  let planGreeting: string | null = firstMessageText;
  if (!planGreeting && (voiceLanguage.language == null || voiceLanguage.language === "en")) {
    try {
      const { data: gp } = await admin.from("profiles").select("company_name").eq("id", tenant.userId).maybeSingle();
      const company = ((gp?.company_name as string | null) ?? "").trim();
      if (company) planGreeting = tenant.assistantName ? `Thanks for calling ${company}, this is ${tenant.assistantName}.` : `Thanks for calling ${company}.`;
    } catch (err) {
      console.error("[call-start] greeting lookup failed:", err);
    }
  }
  const callStart = buildCallStartPlan({
    aiDisclosureText: disclosurePlan?.text ?? null,
    language: voiceLanguage.language,
    callerNumber,
    businessCountry: tenant.regional.country,
    greeting: planGreeting,
    gateMode: parseGateMode(Deno.env.get("CALL_RECORDING_GATE_MODE")),
  });
  runInBackground(recordCallStartPlan(admin, { userId: tenant.userId, vapiCallId: message.call?.id ?? null, plan: callStart, businessCountry: tenant.regional.country }));
  // Voice Platform: "" for home-services accounts (and on any error), so existing prompts are unaffected.
  const verticalContext = await loadVerticalContext(admin, tenant.userId, tenant.voiceAssistantId ?? null);
    // Voice brand: single-source persona block ("" on any error → prompt unchanged).
  let vocabTrade = "general";
  let voicePersonaContext = "";
  try {
    const { data: bp } = await admin.from("business_profile").select("primary_industry").eq("user_id", tenant.userId).maybeSingle();
    vocabTrade = resolveTrade((bp as { primary_industry?: string | null } | null)?.primary_industry);
    voicePersonaContext = buildVoicePersonaContext({
      trade: resolveTrade((bp as { primary_industry?: string | null } | null)?.primary_industry),
      assistantName: tenant.assistantName ?? undefined,
    });
  } catch (err) {
    console.error("[voice-persona] failed, continuing without it:", err);
  }
  // Fair Sale conduct rules bind the assistant on every call, even if the persona block failed above.
  voicePersonaContext = voicePersonaContext ? `${voicePersonaContext}\n\n${FAIR_SALE_AGENT_RULES}` : FAIR_SALE_AGENT_RULES;
  // Cloned voice (owner-selected, consented, ready) or {} => the assistant's own voice. Never throws.
  const voiceOverride = await loadVoiceOverride(admin, tenant.userId);
  logEvent("assistant_request_resolved", requestId, {
    user_id: tenant.userId,
    caller_known: callerContext.startsWith("Returning caller"),
    surge_mode_active: tenant.surgeModeEnabled,
    after_hours: afterHoursContext.length > 0,
  });

  // Voice picker: Voice Platform (API-created) assistants keep the voice configured on the assistant itself.
  const tenantVoice = tenant.voiceAssistantId ? undefined : resolveVapiVoice(tenant.assistantVoice);
  // Per-tenant prompt canary: placed in the assistant prompt as {{security_ref}}; seeing it in a transcript = prompt leak.
  let securityRef = "";
  try {
    const sec = Deno.env.get("VOICE_OTP_HMAC_SECRET") ?? "";
    if (sec.length >= 32) securityRef = (await promptCanaries(sec, tenant.userId, Date.now()))[0] ?? "";
  } catch {
    securityRef = "";
  }
const callScriptsContext = await buildCallScriptsContextVariable(admin, tenant.userId, message.call?.id ?? null, afterHoursContext.length > 0);
  // Trade vocabulary (published glossary for this trade + locale). "" when TRADE_VOCAB_ENABLED is not "true", nothing is published, or on any error.
  const tradeVocabularyContext = await loadTradeVocabularyContext(admin as unknown as VocabDb, { trade: vocabTrade, locale: tenant.regional.locale });
  const sharedVariableValues = {
    security_ref: securityRef,
    caller_context: callerContext,
    customer_type_context: customerTypeContext,
    surge_context: surgeContext,
    after_hours_context: afterHoursContext,
    recording_consent_context: [recordingConsentContext, regionalConsentContext].filter(Boolean).join(" "),
    customer_memory_context: customerMemoryContext,
    language_context: voiceLanguage.context,
service_area_context: [serviceAreaContext, buildRegionalVoiceContext(tenant.regional), incidentContext].filter(Boolean).join(" "),
    vertical_context: verticalContext,
    voice_persona: voicePersonaContext,
     ai_disclosure: disclosurePlan?.text ?? "",
    interpreter_context: buildInterpreterContext(interpSettings),
    trade_vocabulary: tradeVocabularyContext,
  };
  // Per-call duration cap (PLAN_LIMITS[plan].maxCallSeconds). Applied only when fraud_settings.outbound_guard_mode =
  // 'enforce'; in shadow it is logged. An unreadable plan applies nothing (fail open: never cut live calls short on a hiccup).
  const durationCap = await resolveInboundCap(asFraudDb(admin), tenant.userId);
  if (durationCap && !durationCap.enforce) logEvent("inbound_duration_cap_shadow", requestId, { user_id: tenant.userId, would_cap_seconds: durationCap.seconds });
  const maxDurationOverride = durationCap?.enforce ? { maxDurationSeconds: durationCap.seconds } : {};


  if (tenant.agentOrchestrationEnabled) {
    logEvent("assistant_request_squad_mode", requestId, { user_id: tenant.userId });
    return jsonResponse({
      squad: applyPlanToSquad(buildAgentSquad(tenant.assistantId, tenant.assistantName, sharedVariableValues, voiceOverride.voice, tenantVoice), callStart),
    });
  }

  return jsonResponse({
    assistantId: tenant.assistantId,
    assistantOverrides: {
    ...maxDurationOverride,
    ...(tenantVoice ? { voice: tenantVoice } : {}),
          ...voiceOverride,
      variableValues: sharedVariableValues,
      ...(firstMessageText
        ? { firstMessage: disclosurePlan ? `${disclosurePlan.text} ${firstMessageText}` : firstMessageText }
        : {}),
    },
  });
}
// ---------------------------------------------------------------------------
// Surge Mode — when a business owner flips this on (storm/heat-wave call
// spikes), inject guidance into the assistant's system prompt via the
// `surge_context` template variable (see handleAssistantRequest below).
// Returns "" when surge mode is off, so {{surge_context}} in the prompt
// just renders empty and changes nothing.
// ---------------------------------------------------------------------------

function buildSurgeContextVariable(tenant: TenantContext): string {
  if (!tenant.surgeModeEnabled) {
    return "";
  }
  const parts: string[] = ["SURGE MODE IS ACTIVE."];
  if (tenant.surgeModePriority) {
    parts.push(`Prioritize calls about: ${tenant.surgeModePriority}.`);
  }
  if (tenant.surgeModeMessage) {
    parts.push(`Mention to callers: "${tenant.surgeModeMessage}"`);
  }
  if (tenant.surgeMaxBookingsPerDay) {
    parts.push(
      `Today's booking capacity is limited to ${tenant.surgeMaxBookingsPerDay} jobs — if a caller can't be booked today because capacity is full, offer the next available day instead.`,
    );
  }
  return parts.join(" ");
}

// ---------------------------------------------------------------------------
// On-call schedule resolution — picks whoever is on duty right now from
// business_profile.on_call_schedule, so emergency calls route to a rotating
// on-call person (or a different weekend number) instead of one fixed
// technician. See the migration comment for the exact jsonb shape.
//
// All matching below runs in the Edge Function runtime's local time
// (typically UTC). If a business operates in a different timezone, the
// weekday/day-of-month boundaries will be off by the UTC offset — worth
// adding a per-business timezone column if that turns out to matter.
// ---------------------------------------------------------------------------

interface OnCallRule {
  type: "weekday" | "even_odd" | "date_range";
  days?: number[];
  parity?: "even" | "odd";
  start?: string;
  end?: string;
}

interface OnCallEntry {
  id?: string;
  label?: string;
  phone?: string;
  rule?: OnCallRule;
}

function resolveOnCallTarget(schedule: OnCallEntry[] | null, instant: Date, timezone?: string | null): string | null {
  const now = timezone ? wallClockAsUtc(timezone, instant) : instant; // the schedule is written in the business's local days/dates
  if (!schedule || schedule.length === 0) return null;

  for (const entry of schedule) {
    if (!isValidE164(entry.phone)) continue;
    const rule = entry.rule;
    if (!rule) continue;

    if (rule.type === "weekday" && Array.isArray(rule.days) && rule.days.includes(now.getUTCDay())) {
      return entry.phone;
    }
    if (rule.type === "even_odd" && rule.parity) {
      const isEven = now.getUTCDate() % 2 === 0;
      if ((rule.parity === "even") === isEven) return entry.phone;
    }
    if (rule.type === "date_range" && rule.start && rule.end) {
      const todayStr = now.toISOString().slice(0, 10);
      if (todayStr >= rule.start && todayStr <= rule.end) return entry.phone;
    }
  }

  return null;
}
// ---------------------------------------------------------------------------
// After-hours fee disclosure — computes whether a given moment (either
// "right now" for the live call, or a proposed booking time) falls
// outside the business's configured hours, so the fee can be disclosed
// BEFORE booking rather than surprising the customer on the invoice.
//
// All matching runs in the Edge Function runtime's local time (typically
// UTC). If a business operates in a different timezone, the open/close
// boundaries will be off by the UTC offset — same caveat as the on-call
// schedule above; worth adding a per-business timezone column if that
// turns out to matter in practice.
// ---------------------------------------------------------------------------

interface DayHours {
  open?: string;
  close?: string;
  closed?: boolean;
}

type BusinessHoursMap = Partial<Record<"mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun", DayHours>>;

interface HolidayEntry {
  id?: string;
  date?: string;
  label?: string;
  message?: string;
}

function isAfterHoursAt(
  businessHours: BusinessHoursMap | null,
  holidays: HolidayEntry[] | null,
  checkTime: Date,
  timezone?: string | null,
): boolean {
  return isAfterHoursInZone(businessHours, holidays, checkTime, timezone);
}

  if (!businessHours) return false; // no hours configured — don't guess a fee applies

  const dayKey = DAY_KEYS[checkTime.getUTCDay()];
  const hours = businessHours[dayKey];
  if (!hours || hours.closed || !hours.open || !hours.close) {
    return true;
  }

  const minutesNow = checkTime.getUTCHours() * 60 + checkTime.getUTCMinutes();
  const [openH, openM] = hours.open.split(":").map(Number);
  const [closeH, closeM] = hours.close.split(":").map(Number);
  return minutesNow < openH * 60 + openM || minutesNow >= closeH * 60 + closeM;
}

function buildAfterHoursContextVariable(tenant: TenantContext, now: Date): string {
  if (!tenant.afterHoursFee) return "";
  if (!isAfterHoursAt(tenant.businessHours, tenant.holidays, now, tenant.timezone)) return "";
  return (
    tenant.afterHoursFeeNote ??
    `This call is happening after hours. Let the caller know a ${spokenMoney(Math.round(Number(tenant.afterHoursFee) * 100), tenant.regional.currency, tenant.regional.locale)} after-hours fee applies before confirming any booking.`
  );
}
async function handleTransferDestinationRequest(
function routingSources(admin: SupabaseClient): RoutingSources {
  return {
    async loadConfig(userId) {
      const { data, error } = await admin
        .from("call_routing_configs")
        .select("published, live_mode")
        .eq("account_owner_id", userId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data ? { published: data.published, live_mode: data.live_mode } : null;
    },
    async loadMembers(userId) {
      const { data, error } = await admin.from("team_members").select("id, member_phone").eq("account_owner_id", userId);
      if (error) throw new Error(error.message);
      return (data ?? []).map((m: { id: string; member_phone: string | null }) => ({ id: m.id, phone: m.member_phone?.trim() || null }));
    },
  };
}
  admin: SupabaseClient,
  message: VapiMessage,
  requestId: string,
) {
  const tenant = await resolveTenant(admin, message, requestId);

  if (!tenant) {
    logEvent("transfer_no_tenant", requestId, {});
    // Safe, controlled failure: no destination we can vouch for exists, so
    // we don't guess a number. Vapi's assistant will hear this back and can
    // apologize / take a message instead of silently failing.
    return jsonResponse({ error: "No matching business configuration found for this call." }, 200);
  }
  if (tenant.isSuspended) {
    logEvent("transfer_account_suspended", requestId, { user_id: tenant.userId });
    return jsonResponse(
      { error: "Account suspended. Transfers are disabled until billing is restored." },
      200,
    );
  }

  // If the calling assistant already has emergency context flagged for this
  // call (set via the flag_emergency_call tool earlier in the same call),
  // prefer a configured emergency escalation target over the general
  // forwarding number.
  const vapiCallId = message.call?.id;
  let emergencyTarget: string | null = null;

  let humanTransferTarget: string | null = null;
  let callIsEmergency = false;
  let callLanguage = "";
  let isEmergencyCall = false;
  let planned: Awaited<ReturnType<typeof planTransfer>> = null;
  let isEmergencyCall = false;
  let humanRequested = false;

  if (vapiCallId) {
    const { data: callRow } = await admin
      .from("calls")
    .select("id, is_emergency, human_transfer_requested, caller_name, summary")
      .eq("vapi_call_id", vapiCallId)
      .eq("user_id", tenant.userId)
      .maybeSingle();
    callIsEmergency = Boolean(callRow?.is_emergency);
    callLanguage = typeof callRow?.detected_language === "string" ? callRow.detected_language : "";
    if (callRow?.is_emergency) {
    isEmergencyCall = Boolean(callRow?.is_emergency);
      isEmergencyCall = true;
      emergencyTarget =
      resolveOnCallTarget(tenant.onCallSchedule, new Date(), tenant.timezone)
        findEscalationTarget(tenant.escalationRules, "emergency");
    }
       if (callRow?.human_transfer_requested) {
      humanTransferTarget = findEscalationTarget(tenant.escalationRules, "human_request");
    }

    // Warm transfer to the on-call person. WARM_TRANSFER_ON_CALL: unset/off = legacy behaviour only,
    // shadow = plan + ledger row but answer with the legacy result, on = answer with the plan.
    const rollout = await resolveRollout(tenant.userId, Deno.env.get("WARM_TRANSFER_ON_CALL"), (key, tenantId) =>
      createFlagEvaluator({ rpc: admin.rpc.bind(admin) }).isOn(key, tenantId, false));
    if (rollout !== "off") {
      planned = await planTransfer(admin, {
        userId: tenant.userId,
        vapiCallId,
        callId: typeof callRow?.id === "string" ? callRow.id : null,
        isEmergency: Boolean(callRow?.is_emergency),
        humanRequested: Boolean(callRow?.human_transfer_requested),
        legacySchedule: tenant.onCallSchedule,
        emergencyRule: findEscalationTarget(tenant.escalationRules, "emergency"),
        humanRequestRule: findEscalationTarget(tenant.escalationRules, "human_request"),
        forwardingNumber: tenant.forwardingNumber,
        callerName: typeof callRow?.caller_name === "string" ? callRow.caller_name : null,
        summary: typeof callRow?.summary === "string" ? callRow.summary : null,
        rollout,
        now: new Date(),
      });
    }
  }

  const legacyDestination = emergencyTarget ?? humanTransferTarget ?? tenant.forwardingNumber;

  // Published call-routing flow (language / department / hours). live_mode 'off' (default), no published flow, a
  // timeout or any error all return resolution === null, and the legacy chain above is used exactly as before.
  const routing = await resolveLiveTransfer(createSupabaseRoutingPorts(admin), {
    userId: tenant.userId,
    vapiCallId: vapiCallId ?? null,
    now: new Date(),
    businessHours: tenant.businessHours as unknown as RoutingBusinessHours | null,
    holidays: tenant.holidays,
    emergency: isEmergencyCall,
    humanRequested,
    legacyEmergencyTarget: Boolean(emergencyTarget),
    legacyNumber: isValidE164(legacyDestination) ? legacyDestination : null,
    loadHints: () => loadRoutingHints(admin, tenant.userId, vapiCallId ?? null, message.call?.customer?.number ?? null),
  });
  if (routing.error) logEvent("transfer_routing_fallback_legacy", requestId, { user_id: tenant.userId, error: routing.error });
  const routingResolution = routing.resolution;
  if (routingResolution?.source === "config_no_transfer") {
    logEvent("transfer_routing_no_transfer", requestId, { user_id: tenant.userId, kind: routingResolution.kind });
    return jsonResponse(
      {
        error: routingResolution.kind === "voicemail"
          ? "Nobody is available to take this call live right now. Take a detailed message and tell the caller someone will call back."
          : "A live transfer is not needed for this request. Keep helping the caller yourself, and offer to take a message or schedule a callback.",
      },
      200,
    );
  }
  const routedNumber = routingResolution?.source === "config" ? routingResolution.number : null;
  // Custom call routing (after-hours rules). Fails open: any problem => mode "off" => existing behaviour.
  // shadow = decide + log only; live = the decision may pick the number. The existing emergency target always wins.
  const routing = await routeTransfer(routingSources(admin), {
    userId: tenant.userId,
    businessHours: tenant.businessHours,
    holidays: tenant.holidays,
    emergency: isEmergencyCall,
    now: new Date(),
    killed: Deno.env.get("CALL_ROUTING_LIVE_DISABLED") === "1",
  });
  if (routing.failed) logEvent("call_routing_failed_open", requestId, { user_id: tenant.userId });
  const legacyNumber = emergencyTarget ?? humanTransferTarget ?? tenant.forwardingNumber;
  if (routing.mode !== "off" && routing.summary) {
    logEvent("call_routing_decision", requestId, {
      user_id: tenant.userId,
      mode: routing.mode,
      would_change: routing.number !== null && routing.number !== legacyNumber,
      decision: routing.summary,
    });
  }

  const { pick, skippedSelf } = pickTransferDestination(
    [
      { kind: "emergency", number: emergencyTarget },
      { kind: "human_rule", number: humanTransferTarget },
      { kind: "forwarding_number", number: tenant.forwardingNumber },
    ],
    message.call?.customer?.number ?? null,
  );
  if (skippedSelf) logEvent("transfer_skipped_caller_number", requestId, { user_id: tenant.userId });

  if (vapiCallId) {
    // Best effort and time-boxed: recording which target was used must never delay or block a transfer.
    try {
      await Promise.race([
        admin
          .from("calls")
          .update({ transfer_destination_kind: pick?.kind ?? "unavailable", transfer_destination_resolved_at: new Date().toISOString() })
          .eq("vapi_call_id", vapiCallId)
          .eq("user_id", tenant.userId),
        new Promise((resolve) => setTimeout(resolve, 800)),
      ]);
    } catch { /* never block a transfer */ }
  }

  if (!pick) {
    logEvent("transfer_no_valid_number", requestId, { user_id: tenant.userId });
    return jsonResponse(
      { error: "This business has not configured a valid forwarding number yet." },
      200,
    );
  }

  logEvent("transfer_resolved", requestId, {
    user_id: tenant.userId,
    kind: pick.kind,
    used_emergency_target: pick.kind === "emergency",
    used_human_transfer_target: pick.kind === "human_rule",
  });

  return jsonResponse({
    destination: {
      type: "number",
      number: pick.number,
      message: pick.kind === "emergency"
        ? "This is an emergency — connecting you now, please hold."
        : pick.kind === "human_rule"
          ? "Connecting you with a team member now, please hold."
          : "One moment, connecting you now.",
    },
  });
}
  if (planned && !planned.shadow) {
    logEvent("transfer_resolved", requestId, {
      user_id: tenant.userId,
      source: planned.candidate.source,
      mode: planned.mode,
    });
    return jsonResponse({ destination: planned.destination });
  }
  
  logEvent("transfer_resolved", requestId, {
    user_id: tenant.userId,
    used_emergency_target: Boolean(emergencyTarget),
    used_human_transfer_target: Boolean(humanTransferTarget),
    routing_mode: routed.mode,
    routing_applied: routed.applied,
    routing_mode: routing.mode,
    used_routing_flow: Boolean(routedNumber),
  });

  return jsonResponse({
    destination: {
      type: "number",
      number: destinationNumber,
      message: routedNumber
        ? "One moment, connecting you with the right person now."
        : emergencyTarget
        ? "This is an emergency — connecting you now, please hold."
        : humanTransferTarget
          ? "Connecting you with a team member now, please hold."
          : "One moment, connecting you now.",
    },
  });
}

// ---------------------------------------------------------------------------
// tool-calls
// ---------------------------------------------------------------------------

/**
 * Voice-security ports (gate, step-up verification, audit, kill switch). Returns null when VOICE_OTP_HMAC_SECRET is
 * missing/short: the caller then fails CLOSED (only the safety tools stay available).
 */
function getVoiceSecurity(admin: SupabaseClient) {
  const secret = Deno.env.get("VOICE_OTP_HMAC_SECRET") ?? "";
  if (secret.length < 32) {
    console.error(JSON.stringify({ event: "voice_security_secret_missing" }));
    return null;
  }
  // Optional risk-tier overrides (tighten-only; invalid JSON is rejected and the built-in defaults stay in force).
  const tiers = loadTierConfig(Deno.env.get("VOICE_RISK_TIERS_JSON"));
  if (tiers.warnings.length) console.error(JSON.stringify({ event: "voice_risk_tiers_config", rejected: tiers.rejected, warnings: tiers.warnings }));
  return createSupabasePorts(admin, {
    secret,
    tierConfig: tiers.config,
    scanInjection: (t) => {
      const s = scanPromptInjection(t);
      return { score: s.score, rules: s.rules };
    },
    // OTPs are only useful immediately: a quiet-hours deferral counts as "not sent".
    sendSms: async (tenantId, to, body, customerId) => {
      const r = await sendCompliantSms(admin, tenantId, to, body, { purpose: "service", customerId, source: "voice_step_up", onQuiet: "caller" });
      return r.ok && !r.deferred;
    },
  });
}

function parseToolArguments(raw: unknown): Record<string, unknown> {
  if (raw == null) return {};
  if (typeof raw === "object") return raw as Record<string, unknown>;
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw);
    } catch {
      return {};
    }
  }
  return {};
}

async function toolLookupCustomer(
  admin: SupabaseClient,
  tenant: TenantContext,
  args: Record<string, unknown>,
  callerNumber: string | null,
): Promise<string> {
  const phone = (typeof args.phone === "string" && args.phone.trim()) || callerNumber;
  if (!phone) {
    return "No phone number was provided, so I can't look up this customer.";
  }

  // Knowledge Graph — Customer × Equipment × Job × Call. Resolve the
  // customer record for this phone (if any) so Sarah can reference
  // specific units, not just job-level warranty text.
  const identity = await lookupCallerIdentity(admin, tenant.userId, {
    phone,
    email: typeof args.email === "string" ? args.email : null,
    address: typeof args.address === "string" ? args.address : null,
    name: typeof args.name === "string" ? args.name : null,
  });
  const identityId = identity.band === "high" && !identity.conflict ? identity.customerId : null;
  const { data: exactRecord } = identityId
    ? { data: null }
    : await admin.from("customers").select("id").eq("user_id", tenant.userId).eq("phone", phone).maybeSingle();
  const customerRecord = identityId ? { id: identityId } : exactRecord;

  const { data: equipmentOnFile } = customerRecord
    ? await admin
        .from("equipment")
        .select("equipment_type, make, model, install_date, warranty_expires_at, warranty_notes, status")
        .eq("user_id", tenant.userId)
        .eq("customer_id", customerRecord.id)
        .eq("status", "active")
        .order("created_at", { ascending: false })
        .limit(5)
    : { data: null as { equipment_type: string; make: string | null; model: string | null; install_date: string | null; warranty_expires_at: string | null; warranty_notes: string | null; status: string }[] | null };

  const { data: pastCalls, error: callsError } = await admin
    .from("calls")
    .select("caller_name, summary, call_datetime, status")
    .eq("user_id", tenant.userId)
    .eq("caller_phone", phone)
    .order("call_datetime", { ascending: false })
    .limit(3);

  const { data: pastJobs, error: jobsError } = await admin
    .from("jobs")
    .select("customer_name, service_type, job_status, scheduled_datetime, warranty_expires_at, warranty_notes, customer_type, sla_response_hours, contract_reference")
    .eq("user_id", tenant.userId)
    .eq("customer_phone", phone)
    .order("scheduled_datetime", { ascending: false })
    .limit(3);

  if (callsError || jobsError) {
    return "I couldn't reach the customer records system right now.";
  }

  if ((!pastCalls || pastCalls.length === 0) && (!pastJobs || pastJobs.length === 0)&& (!equipmentOnFile || equipmentOnFile.length === 0) && !identityId) {
    return "This looks like a new customer — no prior calls or jobs on file.";
  }

  const parts: string[] = [];
  const identityNote = buildIdentityContext(identity);
  if (identityNote) parts.push(identityNote);
  if (pastCalls && pastCalls.length > 0) {
    const latest = pastCalls[0];
    parts.push(
      `Returning caller${latest.caller_name ? ` (${latest.caller_name})` : ""}, last called ${new Date(
        latest.call_datetime,
      ).toDateString()}${latest.summary ? `: ${latest.summary}` : "."}`,
    );
  }
  if (pastJobs && pastJobs.length > 0) {
    const latestJob = pastJobs[0];
    parts.push(
      `Most recent job: ${latestJob.service_type ?? "service"} (${latestJob.job_status})${
        latestJob.scheduled_datetime ? ` on ${new Date(latestJob.scheduled_datetime).toDateString()}` : ""
      }.`,
    );

    if (latestJob.warranty_expires_at) {
      const warrantyDate = new Date(latestJob.warranty_expires_at);
      const stillCovered = warrantyDate.getTime() >= Date.now();
      parts.push(
        stillCovered
          ? `This job is still under warranty until ${warrantyDate.toDateString()}${
              latestJob.warranty_notes ? ` (${latestJob.warranty_notes})` : ""
            } — check with the caller whether the new issue is related before quoting a repair charge.`
          : `That job's warranty expired ${warrantyDate.toDateString()}, so a new visit for it would not be covered.`,
      );
    }
    if (latestJob.customer_type === "commercial") {
      parts.push(
        `This is a COMMERCIAL account${
          latestJob.contract_reference ? ` (contract/reference: ${latestJob.contract_reference})` : ""
        }.`,
      );
      if (latestJob.sla_response_hours) {
        parts.push(
          `Contracted SLA: respond within ${latestJob.sla_response_hours} hours — treat this as priority.`,
        );
      }
    } else if (latestJob.customer_type === "residential") {
      parts.push("This is a residential customer — standard scheduling and pricing applies.");
    }
  }

  if (equipmentOnFile && equipmentOnFile.length > 0) {
    for (const eq of equipmentOnFile) {
      const label = [eq.make, eq.model].filter(Boolean).join(" ") || eq.equipment_type;
      const installNote = eq.install_date ? `, installed ${new Date(eq.install_date).toDateString()}` : "";
      let warrantyNote = "";
      if (eq.warranty_expires_at) {
        const warrantyDate = new Date(eq.warranty_expires_at);
        warrantyNote =
          warrantyDate.getTime() >= Date.now()
            ? ` — still under warranty until ${warrantyDate.toDateString()}${eq.warranty_notes ? ` (${eq.warranty_notes})` : ""}`
            : ` — warranty expired ${warrantyDate.toDateString()}`;
      }
      parts.push(
        `On file: ${eq.equipment_type} (${label})${installNote}${warrantyNote}. Confirm with the caller this is the unit they mean before assuming.`,
      );
    }
  }

  // Membership upsell hook — see 20260912060000_quote_followups_and_financing.sql
  // and MembershipsPage.tsx. This is what actually lets Sarah know a caller's
  // membership status instead of just showing it in the dashboard.
  const { data: existingMembership } = await admin
    .from("memberships")
    .select("status, plan:membership_plans(name)")
    .eq("user_id", tenant.userId)
    .eq("customer_phone", phone)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (existingMembership) {
    const planName = (existingMembership as { plan?: { name?: string } | null }).plan?.name ?? "a membership plan";
    if (existingMembership.status === "active") {
      parts.push(`This customer already has an active membership (${planName}) — no need to pitch one.`);
    } else if (existingMembership.status === "offered") {
      parts.push(`This customer was previously offered ${planName} but hasn't started it — a good moment to follow up on that.`);
    }
  } else {
    const { data: activePlans } = await admin
      .from("membership_plans")
      .select("name")
      .eq("user_id", tenant.userId)
      .eq("active", true)
      .limit(1);
    if (activePlans && activePlans.length > 0) {
      parts.push(`This customer has no membership on file — "${activePlans[0].name}" is available to offer if it fits the call.`);
    }
  }

  return parts.join(" ");
}

// ---------------------------------------------------------------------------
// Server-side technician suggestion — a lightweight port of
// src/lib/dispatch.ts's suggestTechnicians() ranking (skill match +
// remaining capacity that day), so a hint can be attached to the job the
// moment Sarah books it over the phone.
//
// This writes only an informational `dispatch_note` — never
// `assigned_technician_id`. That column means a HUMAN has committed the
// job to a technician and drives the Dispatch Board's "unassigned jobs"
// queue (see DispatchBoardPage.tsx); writing to it here would silently
// skip human review. The Dispatch Board's own live ranking stays the
// real source of truth — this is just a head start for whoever opens it.
//
// Deliberately conservative: if nobody has this exact service_type listed
// in their `skills`, we return null rather than guessing at a "closest"
// match, since a wrong guess in a dispatch note is worse than no note.
// ---------------------------------------------------------------------------

async function suggestTechnicianNote(
  admin: SupabaseClient,
  tenant: TenantContext,
  serviceType: string | null,
  scheduledDatetime: string | null,
  tz = "UTC",
): Promise<string | null> {
  if (!serviceType) return null;

  const { data: technicians } = await admin
    .from("team_members")
    .select("id, member_name, member_email, skills, max_jobs_per_day")
    .eq("account_owner_id", tenant.userId)
    .eq("role", "technician")
    .eq("invite_status", "active")
    .eq("dispatch_enabled", true);

  if (!technicians || technicians.length === 0) return null;

  const skilled = technicians.filter((t) => Array.isArray(t.skills) && t.skills.includes(serviceType));
  if (skilled.length === 0) return null;

  let dayStart: Date | null = null;
  let dayEnd: Date | null = null;
  if (scheduledDatetime) {
    const bounds = localDayBoundsUtc(Date.parse(scheduledDatetime), tz);
    dayStart = new Date(bounds.startMs);
    dayEnd = new Date(bounds.endMs);
  }

  let best: { name: string; load: number; capacity: number } | null = null;

  for (const tech of skilled) {
    let load = 0;
    if (dayStart && dayEnd) {
      const { count } = await admin
        .from("jobs")
        .select("id", { count: "exact", head: true })
        .eq("user_id", tenant.userId)
        .eq("assigned_technician_id", tech.id)
        .gte("scheduled_datetime", dayStart.toISOString())
        .lt("scheduled_datetime", dayEnd.toISOString());
      load = count ?? 0;
    }
    const capacity = tech.max_jobs_per_day || 6;
    if (load >= capacity) continue;
    if (!best || capacity - load > best.capacity - best.load) {
      best = { name: tech.member_name ?? tech.member_email, load, capacity };
    }
  }

  if (!best) return null;
  return `Suggested technician: ${best.name} (skill match: ${serviceType}, ${best.load}/${best.capacity} jobs that day). A human dispatcher should confirm before assigning.`;
}

async function toolBookAppointment(
  admin: SupabaseClient,
  tenant: TenantContext,
  args: Record<string, unknown>,
  vapiCallId: string | undefined,
  callerNumber: string | null,
  toolCallId?: string,
): Promise<string> {
  const customerName = typeof args.customer_name === "string" ? args.customer_name.trim() : "";
  if (!customerName) {
    return "I need the customer's name before I can book this appointment.";
  }

  // A time the caller gives without an offset is the BUSINESS's local time, never the server's.
  const tz = await loadTenantTimezone(admin, tenant.userId);
  const rawWhen = typeof args.scheduled_datetime === "string" ? args.scheduled_datetime.trim() : "";
  const scheduledMs = rawWhen ? parseCallerDatetime(rawWhen, tz) : null;
  if (rawWhen && scheduledMs === null) {
    return "That appointment date/time isn't valid — confirm the exact day AND time of day with the customer, then send it as e.g. 2026-12-10T14:00:00 (local time).";
  }
  if (scheduledMs !== null && scheduledMs < Date.now() - 60_000) {
    return "That time is in the past — ask the customer for a future date and time.";
  }
  const scheduledDatetime = scheduledMs === null ? null : new Date(scheduledMs).toISOString();

  if (tenant.surgeModeEnabled && tenant.surgeMaxBookingsPerDay && scheduledDatetime) {
    const bounds = localDayBoundsUtc(Date.parse(scheduledDatetime), tz);
    const dayStart = new Date(bounds.startMs);
    const dayEnd = new Date(bounds.endMs);

    const { count } = await admin
      .from("jobs")
      .select("id", { count: "exact", head: true })
      .eq("user_id", tenant.userId)
      .gte("scheduled_datetime", dayStart.toISOString())
      .lt("scheduled_datetime", dayEnd.toISOString());

    if ((count ?? 0) >= tenant.surgeMaxBookingsPerDay) {
      return `Surge mode is active and today's booking capacity (${tenant.surgeMaxBookingsPerDay}) is already full — offer the customer the next available day instead of booking this one.`;
    }
  }
  // Service-area gate — enforced here (not just in the prompt) so a skipped
  // check_service_area call can never book an out-of-area job. Fails OPEN.
  const addressArg = typeof args.address === "string" ? args.address.trim() : "";
  const serviceAreas = await loadTenantServiceAreas(admin, tenant.userId);
  if (serviceAreas.areas.length > 0 && !addressArg) {
    return "I need the full service address, including the ZIP or postal code, before I can book this appointment.";
  }
  const areaVerdict = await evaluateAddress(serviceAreas, addressArg || null);
  if (areaVerdict.status === "out_of_area") {
    return outOfAreaInstruction(serviceAreas.settings);
  }
  const matchedArea = areaVerdict.status === "in_area" ? areaVerdict.area : null;
  const areaQuote = matchedArea ? computeAreaQuote(matchedArea, 0) : null;
  const areaNote = matchedArea
    ? [
        `Service area: ${matchedArea.name}`,
        areaQuote && areaQuote.travelFeeCents > 0 ? `travel fee ${formatCents(areaQuote.travelFeeCents)}` : null,
        matchedArea.surge_enabled && computeAreaQuote(matchedArea, 10000).surgeApplied ? `surge ${matchedArea.surge_multiplier}x active` : null,
      ]
        .filter(Boolean)
        .join(" · ")
    : areaVerdict.status === "unknown"
      ? "Service area: unverified — confirm coverage with the customer"
      : null;
  const serviceType = typeof args.service_type === "string" ? args.service_type : null;

  // Replay first: a redelivered tool call must get the answer the first delivery got. Judging it against the
  // capacity guard would compare the booking with its own job and tell the caller the slot is taken.
  if (vapiCallId && toolCallId) {
    const replayed = await findVoiceBookedJob(admin, tenant.userId, `${vapiCallId}:${toolCallId}`);
    if (replayed) return bookedMessage(customerName, replayed.scheduled_datetime, tz);
  }

  // Make sure the call row exists (jobs.call_id) WITHOUT marking it booked yet: status flips only after the job is saved.
  let callId: string | null = null;
  if (vapiCallId) {
    const callRow = await upsertCallRow(admin, tenant, vapiCallId, {}, "tool-book-appointment");
    callId = callRow?.id ?? null;
  }

  // Duplicate delivery / model retry of the same booking (new tool call id): return the existing booking, never a second job.
  if (callId) {
    const { data: existingJobs } = await admin
      .from("jobs")
      .select("id, customer_name, scheduled_datetime")
      .eq("user_id", tenant.userId)
      .eq("call_id", callId);
    const dup = findDuplicateBooking(existingJobs ?? [], { customerName, scheduledDatetime });
    if (dup) return bookedMessage(customerName, dup.scheduled_datetime, tz);
  }

  // Capacity guard: refuse a time the engine would not offer; an offered time pre-assigns the technician
  // so jobs_no_double_booking protects that technician's own calendar. Fails OPEN to legacy inside the helper.
  const capacityGuard = await voiceBookingGuard(admin, tenant.userId, {
    serviceType,
    address: addressArg || null,
    scheduledDatetime,
  });
  if (capacityGuard.mode === "blocked") return capacityGuard.message;
  // AI commit controls: above the owner's thresholds the assistant may not promise this visit; a human decides.
  const heldBooking = await holdBookingIfNeeded(admin, {
    userId: tenant.userId,
    startsAt: scheduledDatetime,
    durationMinutes: capacityGuard.mode === "ok" ? capacityGuard.durationMinutes : null,
    correlationId: `${vapiCallId ?? crypto.randomUUID()}:book:${toolCallId ?? `${scheduledDatetime}:${customerName.toLowerCase()}`}`,
    context: {
      customer_name: customerName,
      phone: (typeof args.phone === "string" && args.phone.trim()) || callerNumber || null,
      address: addressArg || null,
      service_type: serviceType,
      requested_time: scheduledDatetime,
    },
  });
  if (heldBooking !== null) return heldBooking;
  const suggestedNote = await suggestTechnicianNote(admin, tenant, serviceType, scheduledDatetime, tz);
  const incidentNote = await getBookingIncidentNote(admin, tenant.userId, vapiCallId ?? null);
  const dispatchNote = [suggestedNote, areaNote, incidentNote].filter(Boolean).join(" | ") || null;

  const jobPayload = {
    user_id: tenant.userId,
    call_id: callId,
    customer_name: customerName,
    customer_phone: (typeof args.phone === "string" && args.phone.trim()) || callerNumber || null,
    service_type: serviceType,
    address: typeof args.address === "string" ? args.address : null,
    scheduled_datetime: scheduledDatetime,
    job_status: "scheduled",
    dispatch_note: dispatchNote,
    ...(vapiCallId && toolCallId ? { voice_idempotency_key: `${vapiCallId}:${toolCallId}` } : {}),
      ...(capacityGuard.mode === "ok" ? { assigned_technician_id: capacityGuard.technicianId, duration_minutes: capacityGuard.durationMinutes } : {}),
  };

  const { data: job, error: jobError } = await admin
    .from("jobs")
    .insert(jobPayload)
    .select("id, scheduled_datetime, service_type, address")
    .maybeSingle();

  if (jobError?.code === "23505" && typeof jobPayload.voice_idempotency_key === "string") {
    const { data: replayed } = await admin
      .from("jobs")
      .select("scheduled_datetime")
      .eq("user_id", tenant.userId)
      .eq("voice_idempotency_key", jobPayload.voice_idempotency_key)
      .maybeSingle();
    return replayed?.scheduled_datetime
      ? `Booked for ${customerName} on ${new Date(replayed.scheduled_datetime).toLocaleString()}.`
      : `Booked for ${customerName}. Exact time still needs to be confirmed.`;
  }
  if (jobError?.code === "23P01") {
    return "That time is already booked on the schedule — offer the customer a different time slot.";
  }

  if (jobError || !job) {
    console.error(JSON.stringify({ event: "book_appointment_insert_failed", code: jobError?.code ?? null, error: jobError?.message ?? "no row returned" }));
    return "I wasn't able to save this appointment due to a system error — please have the office confirm it manually.";
  }

  if (vapiCallId) await upsertCallRow(admin, tenant, vapiCallId, { status: "booked" }, "tool-book-appointment");
  await linkJobToIncidentContact(admin, tenant.userId, vapiCallId ?? null, job.id);
  
  await syncJobToExternalProviders(admin, tenant.userId, {
    id: job.id,
    customerName,
    customerPhone: jobPayload.customer_phone,
    serviceType: job.service_type,
    address: job.address,
    scheduledDatetime: job.scheduled_datetime,
  });

  const baseMessage = bookedMessage(customerName, job.scheduled_datetime, tz);

  const feeNotice: string[] = [];
  if (areaQuote && areaQuote.travelFeeCents > 0) feeNotice.push(`a ${formatCents(areaQuote.travelFeeCents)} travel fee applies`);
  if (matchedArea && matchedArea.surge_enabled && computeAreaQuote(matchedArea, 10000).surgeApplied) {
    feeNotice.push(`pricing is ${matchedArea.surge_multiplier}x the standard rate right now`);
  }
  const pricingNote = feeNotice.length > 0 ? ` Make sure the customer knows: ${feeNotice.join(" and ")}.` : "";

  const { data: profile } = await admin
    .from("business_profile")
    .select("ai_dispatch_enabled")
    .eq("user_id", tenant.userId)
    .maybeSingle();

  if (profile?.ai_dispatch_enabled && capacityGuard.mode !== "ok") {
    // Prefer a technician who covers this area (primary first, then least-loaded).
    if (matchedArea) {
      const preferredId = await pickAreaTechnician(
        admin,
        tenant.userId,
        areaTechnicians(serviceAreas, matchedArea.id),
        job.scheduled_datetime,
      );
      if (preferredId) {
        const { data: areaAssign } = await admin.rpc("assign_technician_to_job", { p_job_id: job.id, p_technician_id: preferredId });
        const assigned = areaAssign as { status?: string; technician_name?: string | null } | null;
        if (assigned?.status === "assigned" && assigned.technician_name) {
          return `${baseMessage} Assigned to ${assigned.technician_name}.${pricingNote}`;
        }
      }
    }

    const assignment = await assignBestTechnician(admin, tenant.userId, job);

    if (assignment.technicianName) {
      return `${baseMessage} Assigned to ${assignment.technicianName}.${pricingNote}`;
    }
  }

  return `${baseMessage}${pricingNote}`;
}

async function toolCheckWeather(args: Record<string, unknown>): Promise<string> {
/**
 * Public entry for the book_appointment voice tool. If anything throws AFTER the job row was written (call status,
 * incident link, CRM push, dispatch), the caller is in fact booked: answer from the stored job instead of "system error",
 * so the model neither apologises for a booking that exists nor re-books it.
 */
async function toolBookAppointment(
  admin: SupabaseClient,
  tenant: TenantContext,
  args: Record<string, unknown>,
  vapiCallId: string | undefined,
  callerNumber: string | null,
  toolCallId?: string,
): Promise<string> {
  try {
    return await toolBookAppointmentInner(admin, tenant, args, vapiCallId, callerNumber, toolCallId);
  } catch (error) {
    const customerName = typeof args.customer_name === "string" ? args.customer_name.trim() : "";
    const recovered = vapiCallId && toolCallId && customerName
      ? await recoverBookedAfterFailure(admin, tenant.userId, { key: `${vapiCallId}:${toolCallId}`, customerName })
      : null;
    console.error(JSON.stringify({ event: "book_appointment_exception", recovered: recovered !== null, error: error instanceof Error ? error.message : String(error) }));
    if (recovered !== null) return recovered;
    throw error;
  }
}
  const location = typeof args.location === "string" ? args.location.trim() : "";
  if (!location) {
    return "I need a city or zip code to check the weather.";
  }

  try {
    // Open-Meteo: free, keyless, no account required — a real lookup, not a
    // simulated one. (If Vireek later wants a branded/paid provider, swap
    // this block; no other part of the file depends on it.)
    const geoRes = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?count=1&language=en&format=json&name=${encodeURIComponent(location)}`,
    );
    if (!geoRes.ok) throw new Error(`geocoding_http_${geoRes.status}`);
    const geo = await geoRes.json();
    const place = geo?.results?.[0];
    if (!place) {
      return `I couldn't find a location matching "${location}".`;
    }

    const forecastRes = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m,weather_code,wind_speed_10m&temperature_unit=fahrenheit`,
    );
    if (!forecastRes.ok) throw new Error(`forecast_http_${forecastRes.status}`);
    const forecast = await forecastRes.json();
    const current = forecast?.current;
    if (!current) {
      return `I found ${place.name} but couldn't get current conditions right now.`;
    }

    return `Current conditions near ${place.name}: ${Math.round(current.temperature_2m)}°F, wind ${Math.round(
      current.wind_speed_10m,
    )} mph.`;
  } catch (error) {
    console.error(JSON.stringify({ event: "check_weather_failed", error: error instanceof Error ? error.message : String(error) }));
    return "I couldn't reach the weather service right now — I'll continue without that information.";
  }
}
// ---------------------------------------------------------------------------
// lookup_price — feature 45, "Live Price Book". Lets the assistant quote a
// real, tenant-configured price during the call instead of guessing or
// promising to "have someone call back with pricing."
// ---------------------------------------------------------------------------

/** Flatten the string values of tool arguments (max `depth` levels deep) for the deterministic safety rules. */
function collectToolStrings(v: unknown, depth: number): string[] {
  if (typeof v === "string") return [v.slice(0, 600)];
  if (depth < 0 || v === null || typeof v !== "object") return [];
  return Object.values(v as Record<string, unknown>).slice(0, 40).flatMap((x) => collectToolStrings(x, depth - 1));
}

async function tryPricePolicyReply(
  admin: SupabaseClient,
  tenant: TenantContext,
  query: string,
  args: Record<string, unknown>,
  vapiCallId: string | undefined,
): Promise<string | null> {
  // Price-First Playbook: if the owner defined a price policy for this service, ONLY the policy may be spoken.
  const policyState = await resolveJurisdictionState(admin, tenant.userId, {
    explicitState: typeof args.state === "string" ? args.state : null,
    address: typeof args.address === "string" ? args.address : null,
  });
  const found = await lookupPolicyReply(admin, tenant.userId, query, "voice", policyState, new Set(), true);
  if (found.kind === "error") {
    // A policy can be stricter than the price book, so never fall through to the price book on error.
    return "I couldn't reach the price list right now \u2014 let the caller know a team member will confirm pricing.";
  }
  if (found.kind === "matched") {
    await logPolicyLookup(admin, tenant.userId, vapiCallId ?? null, query, found);
    if (vapiCallId) {
      await recordPlaybookEvents(admin, tenant.userId, "voice", vapiCallId, [
        { stage: "price_asked", service_key: found.policy.service_key },
        { stage: "answer_given", service_key: found.policy.service_key, mode_used: found.reply.answer.mode_used, downgraded_reason: found.reply.answer.downgraded_reason },
      ]);
    }
    if (found.reply.answer.downgraded_reason === "region_unknown") {
      return "Ask the caller for the ZIP code or state of the service address, then call lookup_price again with that state. Do not mention any dollar amount until then.";
    }
    return `Say this to the caller in your own natural voice. You may rephrase, but never change, add or round any dollar amount, and keep the fee and inclusions: "${found.reply.text}"\n${found.guidance}`;
  }
  return null;
}
async function toolLookupPrice(
  admin: SupabaseClient,
  tenant: TenantContext,
  args: Record<string, unknown>,
  vapiCallId: string | undefined,
): Promise<string> {
  const query = typeof args.service === "string" ? args.service.trim() : "";
  if (!query) {
    return "I need to know which service they're asking about before I can quote a price.";
  }
  const policyReply = await tryPricePolicyReply(admin, tenant, query, args, vapiCallId);
  if (policyReply !== null) return policyReply;
    // A caller already classified as an AI agent must go through agent_quote (rate limits, never-discuss, per-service
  // quotable flags). Without this, lookup_price would be a side door around every agent control.
  if (vapiCallId) {
    const { data: sess } = await admin.from("agent_caller_sessions").select("kind").eq("user_id", tenant.userId).eq("vapi_call_id", vapiCallId).maybeSingle();
    if (sess?.kind === "ai_agent" && (await loadAgentSettings(admin, tenant.userId)).enabled) {
      return "This caller is an AI agent. Use agent_quote for pricing instead of lookup_price.";
    }
  }
  // Vertical AI: deterministic, grounded price resolution (see _shared/vertical-ai/pricing.ts). The model only
  // chooses among candidates built from this tenant's own price_book_items; it never computes an amount.
  return await lookupPriceDeterministic(admin, null, {
    userId: tenant.userId,
    query,
    afterHours: isAfterHoursAt(tenant.businessHours, tenant.holidays, new Date(), tenant.timezone),
    afterHoursFee: tenant.afterHoursFee,
    resolveState: () => resolveJurisdictionState(admin, tenant.userId, {
      explicitState: typeof args.state === "string" ? args.state : null,
      address: typeof args.address === "string" ? args.address : null,
    }),
    emergency: false,
    vapiCallId: vapiCallId ?? null,
    commitGate: (maxCents) => holdPriceQuoteIfNeeded(admin, {
      userId: tenant.userId,
      amountCents: maxCents,
      correlationId: `${vapiCallId ?? crypto.randomUUID()}:price:${query.toLowerCase().slice(0, 80)}:${maxCents}`,
      context: { service: query.slice(0, 120) },
    }),
  });
}
async function toolFlagEmergencyCall(
  admin: SupabaseClient,
  tenant: TenantContext,
  args: Record<string, unknown>,
  vapiCallId: string | undefined,
  callerNumber: string | null,
  callerName: string | null,
): Promise<string> {
  const reason = typeof args.reason === "string" ? args.reason : typeof args.description === "string" ? args.description : null;

  const escalationTarget = findEscalationTarget(tenant.escalationRules, "emergency");

  const patch: Record<string, unknown> = {
    is_emergency: true,
  };
  // Merge-only: a null here would overwrite what an earlier event stored (caller name, summary), and status must not
  // be reset: calls.status defaults to 'new_lead' on first insert, so a call that is already 'booked' stays 'booked'.
  if (callerNumber) patch.caller_phone = callerNumber;
  if (callerName) patch.caller_name = callerName;
  if (reason) patch.summary = reason;
  if (escalationTarget) {
    patch.escalated_to = escalationTarget;
    patch.escalated_at = new Date().toISOString();
  }

  const callRow = await upsertCallRow(admin, tenant, vapiCallId, patch, "tool-flag-emergency");

  if (!callRow) {
    // Even if the DB write failed, tell the assistant to keep treating this
    // as an emergency in-conversation — never let a persistence failure
    // silently downgrade emergency handling.
    return "This has been treated as an emergency. Please connect the caller to the on-call number immediately regardless of system status.";
  }
  if (!callRow) {
    ...
    return "This has been treated as an emergency. Please connect the caller to the on-call number immediately regardless of system status.";
  }
  // Inserting/updating `calls.is_emergency = true` fires the existing
  // `trigger_notify_emergency_call` trigger (see
  // 20260831090000_notifications_and_audit_log.sql), which creates the
  // dashboard/notification-center alert — we don't duplicate that logic here.
  return escalationTarget
    ? "Emergency flagged and the on-call contact will be notified. Please transfer the caller now."
    : "Emergency flagged. This business has no dedicated emergency contact configured, so please transfer to the main forwarding number now.";
}
// ---------------------------------------------------------------------------
// request_human_transfer — caller explicitly asks for a live person,
// independent of flag_emergency_call (no emergency implied). Mirrors the
// is_emergency pattern: sets a flag on the calls row, which
// handleTransferDestinationRequest then checks to pick the right
// escalation target (falls back to the general forwarding number if no
// "human_request" rule is configured).
// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// pitch_membership / record_membership_decision — AI upsell during the
// call. membership_plans / memberships already existed (dashboard CRUD +
// funnel tracking with status offered/active/cancelled) — this is the
// only piece that was missing: something that actually offers it live.
// ---------------------------------------------------------------------------

async function toolPitchMembership(
  admin: SupabaseClient,
  tenant: TenantContext,
  callerNumber: string | null,
  callerName: string | null,
): Promise<string> {
  const { data: plans, error } = await admin
    .from("membership_plans")
    .select("id, name, price_cents, billing_interval, benefits")
    .eq("user_id", tenant.userId)
    .eq("active", true)
    .limit(2);

  if (error) {
    return "I couldn't reach the membership plan details right now — don't pitch a plan on this call.";
  }
  if (!plans || plans.length === 0) {
    return "This business doesn't have a membership plan configured — nothing to offer.";
  }

  const plan = plans[0];
  const dollars = (plan.price_cents / 100).toFixed(plan.price_cents % 100 === 0 ? 0 : 2);
  const interval = plan.billing_interval === "yearly" ? "year" : "month";
  const benefitsLine = plan.benefits?.length ? ` Includes: ${plan.benefits.join(", ")}.` : "";

  if (callerNumber) {
    await admin.from("memberships").insert({
      user_id: tenant.userId,
      plan_id: plan.id,
      customer_name: callerName || "Caller",
      customer_phone: callerNumber,
      status: "offered",
    });
  }

  return `Pitch this to the caller: the ${plan.name} is $${dollars}/${interval}.${benefitsLine} Ask if they'd like to sign up right now.`;
}

async function toolRecordMembershipDecision(
  admin: SupabaseClient,
  tenant: TenantContext,
  args: Record<string, unknown>,
  callerNumber: string | null,
): Promise<string> {
  const accepted = args.accepted === true || args.accepted === "true";
  if (!callerNumber) {
    return "No caller phone number on this call, so I can't record a membership decision.";
  }

  const { data: offer } = await admin
    .from("memberships")
    .select("id")
    .eq("user_id", tenant.userId)
    .eq("customer_phone", callerNumber)
    .eq("status", "offered")
    .order("offered_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!offer) {
    return "No pending membership offer found for this caller to update.";
  }

  if (accepted) {
    await admin.from("memberships").update({ status: "active", started_at: new Date().toISOString() }).eq("id", offer.id);
    return "Recorded — the caller signed up for the membership. Thank them and let them know a confirmation will follow.";
  }

  return "Recorded that the caller wasn't ready to sign up today. The offer stays on file in case they change their mind.";
}
async function toolCheckBillingStatus(
  admin: SupabaseClient,
  tenant: TenantContext,
  callerNumber: string | null,
): Promise<string> {
  if (!callerNumber) {
    return "I don't have a phone number for this caller, so I can't look up billing.";
  }

  const { data: jobs, error } = await admin
    .from("jobs")
    .select("service_type, invoice_amount, invoice_status, scheduled_datetime")
    .eq("user_id", tenant.userId)
    .eq("customer_phone", callerNumber)
    .order("created_at", { ascending: false })
    .limit(3);

  if (error) {
    return "I couldn't reach the billing system right now — let the caller know a team member will follow up.";
  }
  if (!jobs || jobs.length === 0) {
    return "No jobs or invoices are on file for this phone number.";
  }

  const unpaid = jobs.filter((j) => j.invoice_status !== "paid" && j.invoice_amount != null);
  if (unpaid.length === 0) {
    return "Every invoice on file for this caller is already marked paid — nothing outstanding.";
  }

  const lines = unpaid.map(
    (j) =>
      `${j.service_type ?? "Service"}: $${Number(j.invoice_amount).toFixed(2)} (${j.invoice_status === "sent" ? "invoice sent, unpaid" : "not yet invoiced"})`,
  );
  return `Here's what's outstanding: ${lines.join("; ")}.`;
}

// ---------------------------------------------------------------------------
// reschedule_appointment — lets the caller move their own upcoming job
// without a human. Clears assigned_technician_id rather than trying to
// re-assign automatically — there's no AI Dispatcher yet (separate
// feature), so an unassigned job after a reschedule is meant to surface
// on the Dispatch Board for a human to re-assign.
// ---------------------------------------------------------------------------
async function toolSaveCustomerMemory(
  admin: SupabaseClient,
  tenant: TenantContext,
  args: Record<string, unknown>,
  callerNumber: string | null,
  vapiCallId: string | undefined,
): Promise<string> {
  if (!callerNumber) {
    return "I don't have a phone number for this caller, so I can't save this to their record.";
  }
  const fact = typeof args.fact === "string" ? args.fact.trim() : null;
  const category = typeof args.category === "string" ? args.category : "note";
  if (!fact) {
    return "No fact was provided to remember.";
  }

  let callId: string | null = null;
  if (vapiCallId) {
    // calls rows are keyed by vapi_call_id everywhere else in this file (see upsertCallRow).
    const { data: callRow } = await admin
      .from("calls")
      .select("id")
      .eq("user_id", tenant.userId)
      .eq("vapi_call_id", vapiCallId)
      .maybeSingle();
    callId = callRow?.id ?? null;
  }

  await saveCustomerMemoryFact(admin, tenant.userId, callerNumber, fact, category, "ai_tool", callId);
  return "Got it, I've made a note of that on their record for next time.";
}

async function toolRescheduleAppointment(
  admin: SupabaseClient,
  tenant: TenantContext,
  args: Record<string, unknown>,
  callerNumber: string | null,
): Promise<string> {
  if (!callerNumber) {
    return "I don't have a phone number for this caller, so I can't find their appointment.";
  }

  const tz = await loadTenantTimezone(admin, tenant.userId);
  const newMs = parseCallerDatetime(args.new_datetime, tz);
  const newDatetime = newMs === null ? null : new Date(newMs);
  if (!newDatetime) {
    return "That doesn't look like a valid date/time — ask the caller for a specific day and time and try again.";
  }
  if (newDatetime.getTime() < Date.now()) {
    return "That time is in the past — ask the caller for a future date and time.";
  }

  const { data: job, error: findError } = await admin
    .from("jobs")
    .select("id, service_type")
    .eq("user_id", tenant.userId)
    .eq("customer_phone", callerNumber)
    .eq("job_status", "scheduled")
    .gte("scheduled_datetime", new Date().toISOString())
    .order("scheduled_datetime", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (findError) {
    return "I couldn't reach the scheduling system right now — let the caller know a team member will follow up.";
  }
  if (!job) {
    return "No upcoming appointment was found for this phone number to reschedule.";
  }

  const { error: updateError } = await admin
    .from("jobs")
    .update({ scheduled_datetime: newDatetime.toISOString(), assigned_technician_id: null })
    .eq("id", job.id);
  if (updateError?.code === "23P01") {
    return "That time is already booked on the schedule — offer the caller a different time.";
  }
  if (updateError) {
    return "Something went wrong moving the appointment — let the caller know a team member will confirm manually.";
  }

  return `Done — the ${job.service_type ?? "appointment"} is now scheduled for ${newDatetime.toLocaleString()}. Let the caller know the technician assignment will be confirmed before then.`;
}
async function toolRequestHumanTransfer(
  admin: SupabaseClient,
  tenant: TenantContext,
  args: Record<string, unknown>,
  vapiCallId: string | undefined,
  callerNumber: string | null,
  callerName: string | null,
): Promise<string> {
  const reason = typeof args.reason === "string" ? args.reason : null;

  const escalationTarget = findEscalationTarget(tenant.escalationRules, "human_request");

  const { pick } = pickTransferDestination(
    [
      { kind: "human_rule", number: findEscalationTarget(tenant.escalationRules, "human_request") },
      { kind: "forwarding_number", number: tenant.forwardingNumber },
    ],
    callerNumber,
  );

  const callRow = await upsertCallRow(
    admin,
    tenant,
    vapiCallId,
    buildHumanTransferPatch({ reason: args.reason, callerNumber, callerName }),
    "tool-request-human-transfer",
  );

  if (!callRow) {
    return pick
      ? "Understood — please connect the caller to a live person now regardless of system status."
      : humanTransferToolReply(null);
  }
  // Hand the call to escalate-emergency once (EMERGENCY_AUTO_ESCALATE=on; claim in calls.emergency_dispatched_at).
  // Never blocks or breaks the tool reply: waitUntil when the runtime has it, otherwise a short timeout inside.
  {
    const run = dispatchEmergencyEscalation(createEscalationDeps(admin, (k) => Deno.env.get(k)), {
      call_id: callRow.id,
      user_id: tenant.userId,
      ...(callerNumber ? { caller_phone: callerNumber } : {}),
      ...(callerName ? { caller_name: callerName } : {}),
      ...(reason ? { summary: reason, issue_description: reason } : {}),
      ...(escalationTarget ? { contact_phone: escalationTarget } : {}),
    }).then((r) => { if (r !== "disabled") logEvent("emergency_auto_escalation", vapiCallId ?? "", { user_id: tenant.userId, result: r }); }).catch(() => {});
    const rt = (globalThis as { EdgeRuntime?: { waitUntil(p: Promise<unknown>): void } }).EdgeRuntime;
    if (rt?.waitUntil) rt.waitUntil(run); else await run;
  }
  return humanTransferToolReply(pick);
}
  // Optional routing hints from the voice agent. Untrusted: cleaned and capped here, capped again by the DB CHECK, and
  // only ever used to select among the account's own languages and departments. Absent args leave the patch unchanged.
  const routingHint = (v: unknown, max: number): string | null => {
    if (typeof v !== "string") return null;
    // eslint-disable-next-line no-control-regex
    const t = v.normalize("NFKC").replace(/[\u0000-\u001F\u007F\u200B-\u200F\u2028-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
    return t === "" ? null : t;
  };
  const languageHint = routingHint(args.caller_language, 60);
  const departmentHint = routingHint(args.department, 80);
  if (languageHint) patch.routing_language_hint = languageHint;
  if (departmentHint) patch.routing_department_hint = departmentHint;
  
  const callRow = await upsertCallRow(admin, tenant, vapiCallId, patch, "tool-request-human-transfer");

  if (!callRow) {
    return "Understood — please connect the caller to a live person now regardless of system status.";
  }

  return escalationTarget
    ? "Got it — connecting the caller to a live team member now."
    : "Got it — this business has no dedicated live-transfer number configured, so please connect the caller to the main forwarding number now.";
}
// request_text_followup — accessibility fallback: ONE fixed templated text to the caller's OWN caller-ID number.
// Relay calls: the caller ID belongs to the relay provider, so we never text it and ask for the caller's own number.
async function toolRequestTextFollowup(
  admin: SupabaseClient,
  tenant: TenantContext,
  args: Record<string, unknown>,
  vapiCallId: string | undefined,
  callerNumber: string | null,
): Promise<string> {
  const relay = args.relay_call === true;
  const decision = decideTextFallback({ callerNumber, mode: relay ? "relay" : "patient", textPreferred: true, hearingOrSpeechDisclosed: false, recognitionMisses: 0 });
  if (decision.channel === "ask_for_text_number") {
    return "Don't text the number this call came from. Say: \"To send a text, what number should I use? It can be the caller's own mobile.\" Then book or record the callback using that number with book_appointment, and confirm it back digit by digit.";
  }
  if (decision.channel !== "caller_id_sms" || !callerNumber) {
    return "Texting isn't needed right now. Carry on with the call.";
  }
  const { data: prof } = await admin.from("profiles").select("company_name").eq("id", tenant.userId).maybeSingle();
  const businessName = (prof?.company_name as string | null) ?? tenant.assistantName ?? "the business";
  const body = renderScript("sms_accessibility_followup", { business_name: businessName }).text;
  const r = await sendCompliantSms(admin, tenant.userId, callerNumber, body, {
    purpose: "service",
    source: "voice_accessibility_text_followup",
    dedupeKey: vapiCallId ? `a11y-text:${vapiCallId}` : undefined,
  });
  if (r.ok) {
    return r.deferred
      ? "The text is queued and will arrive shortly. Tell the caller a text is on its way and they can reply to it, then ask what they need, one thing at a time."
      : "The text was sent. Tell the caller to check their messages and reply there, and that you will also keep helping on this call if they like.";
  }
  if (r.reason === "OPTED_OUT") {
    return "This number has opted out of texts, so don't send one. Offer to have the office call back or to connect a team member, and carry on helping on this call.";
  }
  return "Texting isn't available from this line right now. Say: \"I can't send texts from this line right now. I can have the office call you back, or connect you to someone.\" Then offer a callback or a transfer.";
}
async function buildServiceAreaContextVariable(admin: SupabaseClient, tenant: TenantContext): Promise<string> {
  const { areas } = await loadTenantServiceAreas(admin, tenant.userId);
  if (areas.length === 0) return "";
  return "SERVICE AREA RULES: This business only serves specific areas. Before booking any appointment, get the full street address including the ZIP or postal code, then call the check_service_area tool and follow its instructions exactly. Never promise service to an address the tool says is outside the area. If the tool reports a travel fee or surge pricing, tell the caller before they confirm.";
}

function outOfAreaInstruction(settings: ServiceAreaSettingsRow | null): string {
  const reply = outOfAreaReply(settings);
  const mode = settings?.out_of_area_mode ?? "waitlist";
  if (mode === "transfer") {
    return `OUTSIDE SERVICE AREA — do NOT book. Say: "${reply}" Then call request_human_transfer so a team member can decide on an exception.`;
  }
  if (mode === "waitlist") {
    return `OUTSIDE SERVICE AREA — do NOT book. Say: "${reply}" Collect their name and best callback number, thank them, and end the call politely.`;
  }
  return `OUTSIDE SERVICE AREA — do NOT book. Say: "${reply}" Then offer to help if they have another address inside the service area.`;
}

async function toolCheckServiceArea(admin: SupabaseClient, tenant: TenantContext, args: Record<string, unknown>): Promise<string> {
  const address = typeof args.address === "string" ? args.address.trim() : "";
  if (!address) {
    return "I need the caller's full street address, including the ZIP or postal code, before I can check whether we serve their area.";
  }
  const serviceAreas = await loadTenantServiceAreas(admin, tenant.userId);
  const verdict = await evaluateAddress(serviceAreas, address);

  if (verdict.status === "no_areas_configured") {
    return "This business has no service-area restrictions — the address is fine. Continue booking.";
  }
  if (verdict.status === "out_of_area") {
    return outOfAreaInstruction(serviceAreas.settings);
  }
  if (verdict.status === "unknown") {
    return "I couldn't verify this address against the service area (a ZIP or postal code is missing or the address couldn't be located). Ask the caller to confirm the ZIP / postal code. If it still can't be verified, continue booking and tell them the office will confirm coverage.";
  }

  const area = verdict.area;
  const parts = [`The address is inside our service area (${area.name}). Continue booking.`];
  const quote = computeAreaQuote(area, 0);
  if (quote.travelFeeCents > 0) parts.push(`A ${formatCents(quote.travelFeeCents)} travel fee applies — tell the caller before they confirm.`);
  if (area.surge_enabled && computeAreaQuote(area, 10000).surgeApplied) {
    parts.push(`Surge pricing is active in this area (${area.surge_multiplier}x the standard rate) — tell the caller before they confirm.`);
  }
  return parts.join(" ");
}

async function toolAgentCaller(
  admin: SupabaseClient,
  tenant: TenantContext,
  tool: string,
  args: Record<string, unknown>,
  vapiCallId: string | undefined,
  callerNumber: string | null,
  callerName: string | null,
): Promise<string> {
  if (!vapiCallId) return "Continue as for a human caller.";
  try {
    const settings = await loadAgentSettings(admin, tenant.userId);
    const { data: prof } = await admin.from("profiles").select("company_name").eq("id", tenant.userId).maybeSingle();
    const currency = tenant.regional.currency;
    const ctx: CallContext = {
      settings,
      businessName: (prof?.company_name as string | null) ?? tenant.assistantName ?? "the business",
      currency,
      format: currency === "USD" ? undefined : (cents) => spokenMoney(cents, currency, tenant.regional.locale),
    };
    const callRow = await upsertCallRow(admin, tenant, vapiCallId, {}, "tool-agent-caller");
    const ports = await buildPorts({ admin, userId: tenant.userId, vapiCallId, callerNumber, ctx, callId: callRow?.id ?? null });
    switch (tool) {
      case "identify_caller_type": {
        const text = await identifyCaller(ports, ctx, args);
        const st = await ports.loadState();
        if (st.detection && callRow) {
          await admin.from("calls").update({ caller_kind: st.detection.kind, caller_kind_confidence: st.detection.confidence, agent_platform_claimed: st.detection.platformClaimed }).eq("id", callRow.id).eq("user_id", tenant.userId);
        }
        return text;
      }
      case "agent_quote": {
        const r = await agentQuote(ports, ctx, args);
        if (r.emergency) {
          const flagged = await toolFlagEmergencyCall(admin, tenant, { reason: "Emergency wording from an AI agent caller" }, vapiCallId, callerNumber, callerName);
          return `${r.text} ${flagged}`;
        }
        return r.text;
      }
      case "agent_hold_slot":
        return await agentHold(ports, ctx, args);
      default:
        return await agentSummaryChannel(ports, ctx, args);
    }
  } catch (error) {
    console.error(JSON.stringify({ event: "agent_caller_tool_failed", tool, error: error instanceof Error ? error.message : String(error) }));
    return "Continue as for a human caller; a team member will follow up.";
  }
}
async function handleToolCalls(admin: SupabaseClient, message: VapiMessage, requestId: string) {
  const tenant = await resolveTenant(admin, message, requestId);
  const toolCalls = message.toolCalls ?? message.toolCallList ?? [];

  if (!tenant) {
    logEvent("tool_calls_no_tenant", requestId, {});
    const results = toolCalls.map((tc) => ({
      toolCallId: tc.id ?? tc.toolCallId ?? "",
      result: "This call could not be matched to a business account, so no action was taken.",
    }));
    return jsonResponse({ results });
  }

  if (tenant.isSuspended) {
    logEvent("tool_calls_account_suspended", requestId, { user_id: tenant.userId });
    const results = toolCalls.map((tc) => ({
      toolCallId: tc.id ?? tc.toolCallId ?? "",
      result: "This account is suspended. No actions can be taken until billing is restored.",
    }));
    return jsonResponse({ results });
  }
  const vapiCallId = message.call?.id;
  const callerNumber = message.call?.customer?.number ?? null;
  const callerName = message.call?.customer?.name ?? null;
  const vs = getVoiceSecurity(admin);
  const callRef = {
    callId: vapiCallId ?? null,
    kind: deriveCallKind((message.call as { type?: unknown } | undefined)?.type),
    callerNumber,
    dialedNumberId: message.call?.phoneNumberId ?? null,
  };

  const traceCtx = vapiCallId ? { userId: tenant.userId, vapiCallId, traceId: await deriveTraceId(vapiCallId) } : null;

  const results = await Promise.all(
    toolCalls.map(async (tc) => {
      const toolStartedAt = Date.now();
      let toolThrew = false;
      const toolCallId = tc.id ?? tc.toolCallId ?? "";
      const name = tc.function?.name ?? "";
       const rawArgs = parseToolArguments(tc.function?.arguments);
      let args = rawArgs;

      logEvent("tool_call_received", requestId, { user_id: tenant.userId, tool: name });

      let result: string;
      let gate: Extract<GateResult, { allow: true }> | null = null;
      // Vertical AI: deterministic emergency override. Pure rules, no LLM: it still fires if every model provider is
      // down and even if the voice-security gate below denies the tool. It flags the call (if the model has not
      // already) and prepends the safety instruction to whatever the tool returns.
      let emergencyPrefix = "";
      if (name !== "flag_emergency_call" && name !== "request_human_transfer") {
        try {
          const callText = collectToolStrings(rawArgs, 2).join(". ");
          if (callText) {
            const outdoorTempF = await outdoorTempForRules({ admin, tenantId: tenant.userId, callId: vapiCallId ?? null, log: (e, d) => logEvent(e, requestId, d) }, callText, Deno.env.get("VOICE_WEATHER_URGENCY"));
            const ov = await applyEmergencyOverride(admin, traceCtx ?? null, callText, {
              isAlreadyFlagged: async () => {
                if (!vapiCallId) return false;
                const { data: cr } = await admin.from("calls").select("is_emergency").eq("vapi_call_id", vapiCallId).eq("user_id", tenant.userId).maybeSingle();
                return cr?.is_emergency === true;
              },
              flag: () => toolFlagEmergencyCall(admin, tenant, { reason: "Emergency detected by deterministic safety rules" }, vapiCallId, callerNumber, callerName),
            }, { source: `tool:${name}`, outdoorTempF });
            if (ov) emergencyPrefix = `SAFETY OVERRIDE: ${ov.spoken}`;
          }
        } catch { /* the override must never break a tool call */ }
      }
      try {
        // Voice-security gate: tool arguments are attacker-influenced (see docs/security/voice-threat-model.md).
        if (!vs) {
          if (name !== "flag_emergency_call" && name !== "request_human_transfer") {
            logEvent("voice_security_unavailable", requestId, { tool: name });
            return { toolCallId, result: "This action isn't available right now. Tell the caller the office will follow up, and offer a transfer to a team member." };
          }
        } else {
          const g = await guardToolCall(vs, { tenantId: tenant.userId, tool: name, rawArgs, call: callRef });
          if (!g.allow) {
            logEvent("tool_call_denied", requestId, { tool: name, code: g.code });
            return { toolCallId, result: emergencyPrefix ? `${emergencyPrefix}\n${g.spoken}` : g.spoken };
          }
          gate = g;
          args = g.args;
        }
        switch (name) {
          case "lookup_customer":
            result = gate?.minimal
              ? "The caller is recognized by caller ID only. Do not read back any account details. Ask how you can help; for account-specific requests call request_verification first."
              : await toolLookupCustomer(admin, tenant, args, callerNumber);
            break;
          case "check_availability":
            result = await voiceCheckAvailability(admin, tenant.userId, args);
            break;
          case "book_appointment": {
            // Audit row + owner policy (migration 20281116000000). Infrastructure failure fails OPEN (see voiceGovernance.ts).
            const gov = await governVoiceTool(admin, {
              tool: name,
              tenantId: tenant.userId,
              vapiCallId: vapiCallId ?? null,
              correlationId: `${vapiCallId ?? "no-call"}:${toolCallId || crypto.randomUUID()}`,
              payload: {
                customer_name: typeof args.customer_name === "string" ? args.customer_name : null,
                phone: (typeof args.phone === "string" && args.phone) || callerNumber || null,
                service_type: typeof args.service_type === "string" ? args.service_type : null,
                requested_time: typeof args.scheduled_datetime === "string" ? args.scheduled_datetime : null,
              },
              log: (e, f) => logEvent(e, requestId, f),
            });
            if (!gov.allow) { result = gov.spoken; break; }
            result = await toolBookAppointment(admin, tenant, args, vapiCallId, callerNumber, toolCallId);
            if (gov.logId) runInBackground(recordVoiceToolOutcome(admin, gov.logId, isBookingSuccess(result)));
            break;
          }
          case "check_weather":
            result = await voiceCheckWeather(
              { admin, tenantId: tenant.userId, callId: vapiCallId ?? null, log: (e, d) => logEvent(e, requestId, d), allowOpenMeteo: Deno.env.get("VOICE_WEATHER_OPEN_METEO") === "on" },
              args,
            );
            break;
          case "check_service_area":
            result = await toolCheckServiceArea(admin, tenant, args);
            break;
          case "check_area_incident":
            result = await getAreaGuidance(admin, {
              userId: tenant.userId,
              address: typeof args.address === "string" ? args.address.slice(0, 300) : null,
              postalCode: typeof args.zip === "string" ? args.zip.slice(0, 12) : null,
              symptomText: typeof args.problem === "string" ? args.problem : "",
              vapiCallId: vapiCallId ?? null,
              callerPhone: callerNumber,
            });
            break;
          case "lookup_price":
            result = await toolLookupPrice(admin, tenant, args, vapiCallId);
            break;
          case "flag_emergency_call":
            result = await toolFlagEmergencyCall(admin, tenant, args, vapiCallId, callerNumber, callerName);
            break;
          case "request_human_transfer":
            result = await toolRequestHumanTransfer(admin, tenant, args, vapiCallId, callerNumber, callerName);
            break;
          case "pitch_membership":
            result = await toolPitchMembership(admin, tenant, callerNumber, callerName);
            break;
          case "record_membership_decision":
            result = await toolRecordMembershipDecision(admin, tenant, args, callerNumber);
            break;
          case "check_billing_status":
            result = await toolCheckBillingStatus(admin, tenant, callerNumber);
            break;
          case "reschedule_appointment":
            result = await toolRescheduleAppointment(admin, tenant, args, callerNumber);
            break;
          case "capture_insurance_claim":
            result = await toolCaptureInsuranceClaim(admin, tenant, args, vapiCallId, callerNumber, callerName);
            break;
          case "save_customer_memory":
            result = await toolSaveCustomerMemory(admin, tenant, args, callerNumber, vapiCallId);
            break;
          case "collect_card_payment":
            result = await toolCollectCardPayment(admin, tenant, args, vapiCallId, callerNumber);
            break;
          case "search_knowledge":
            result = await toolSearchKnowledge(admin, tenant, args, null, vapiCallId ?? null);
            break;
          case "identify_caller_type":
          case "agent_quote":
          case "agent_hold_slot":
          case "agent_send_summary":
            result = await toolAgentCaller(admin, tenant, name, args, vapiCallId, callerNumber, callerName);
            break;
          case "request_text_followup":
            result = await toolRequestTextFollowup(admin, tenant, args, vapiCallId, callerNumber);
            break;
          case "capture_lead":
            await upsertCallRow(admin, tenant, vapiCallId, { caller_phone: callerNumber }, requestId);
            result = await toolCaptureLead(admin, tenant.userId, vapiCallId, args);
            break;
          case "capture_vertical_intake":
            result = await captureVerticalIntake(admin, { userId: tenant.userId, voiceAssistantId: tenant.voiceAssistantId ?? null, vapiCallId, outdoorTempF: await outdoorTempForRules({ admin, tenantId: tenant.userId, callId: vapiCallId ?? null, log: (e, d) => logEvent(e, requestId, d) }, collectToolStrings(args, 2).join(". "), Deno.env.get("VOICE_WEATHER_URGENCY")) }, args);
            break;
          case "fair_sale_check":
            result = await toolFairSaleCheck(admin, tenant.userId, args, vapiCallId, callerNumber);
            break;
          case "fair_sale_trusted_contact":
            result = await toolFairSaleTrustedContact(admin, tenant.userId, args, vapiCallId, callerNumber);
            break;
           case "request_verification":
            result = vs ? await requestVerification(vs, tenant.userId, callRef) : "Verification isn't available on this call.";
            break;
          case "request_callback":
            result = vs
              ? await requestCallback(vs, tenant.userId, callRef, {
                  for_action: typeof args.for_action === "string" ? args.for_action : undefined,
                  reason: typeof args.reason === "string" ? args.reason : undefined,
                })
              : "A callback can't be arranged from this call. Tell the caller the office will follow up.";
            break;
          case "verify_caller":
            result = vs
              ? await completeVerification(vs, tenant.userId, callRef, {
                  code: typeof args.code === "string" ? args.code : undefined,
                  zip: typeof args.zip === "string" ? args.zip : undefined,
                  street_number: typeof args.street_number === "string" ? args.street_number : undefined,
                  last_name: typeof args.last_name === "string" ? args.last_name : undefined,
                })
              : "Verification isn't available on this call.";
            break;
          default:
            logEvent("tool_call_unknown", requestId, { tool: name });
            result = `Tool "${name}" is not implemented by this webhook.`;
        }
      } catch (error) {
        void recordOutcome(admin, { providerId: "tools", capability: "tools", ok: false, errorCode: "tool_exception", userId: tenant.userId });
        toolThrew = true;
        logError("tool_call_failed", requestId, error, { tool: name });
        result = "Something went wrong handling this action — please continue the call and have the office follow up.";
      }

      // Output filter: canaries, secrets, other people's PII, and (below step-up) sensitive account data never reach the model.
      if (vs && gate) {
        result = await finalizeToolResult(vs, { tenantId: tenant.userId, tool: name, rawArgs, call: callRef }, gate, result);
      }
      if (traceCtx) {
        const outcome = classifyToolResult(result, toolThrew);
        runInBackground(recordTraceEvent(admin, traceCtx, {
          kind: "tool", name, toolCallId, ok: outcome === "ok", durationMs: Date.now() - toolStartedAt,
          attrs: { outcome, booked: name === "book_appointment" && isBookingSuccess(result) },
        }));
      }
      // Traces above classify the raw result ("Booked for …"); the safety prefix is added only to what the model hears.
      return { toolCallId, result: withSafety(result) };
    }),
  );

  return jsonResponse({ results });
}

// ---------------------------------------------------------------------------
// call lifecycle events (status-update, end-of-call-report, hang, etc.)
// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// Call source attribution — looks up which tracking number was dialed (see
// call_tracking_numbers / calls.source_channel in
// 20260913040000_call_attribution.sql), so a call from a Google Business
// Profile listing can be told apart from one dialed off the website, a
// print ad, etc. Multiple tracking numbers can all route to the SAME Vapi
// assistant (that's the point — one AI, several numbers), so this is
// intentionally separate from resolveTenant's assistant/business lookup.
// Returns null for any number that isn't registered — existing
// single-number accounts see no behavior change.
// ---------------------------------------------------------------------------

async function resolveCallSource(admin: SupabaseClient, phoneNumberId: string | undefined): Promise<string | null> {
  if (!phoneNumberId) return null;
  const { data } = await admin
    .from("call_tracking_numbers")
    .select("source")
    .eq("vapi_phone_number_id", phoneNumberId)
    .maybeSingle();
  return data?.source ?? null;
}

// ---------------------------------------------------------------------------
// capture_insurance_claim — for restoration businesses (water/fire/storm
// damage), most jobs run through the customer's insurance rather than
// out-of-pocket. Lets Sarah collect the claim basics during the call and
// hand them to the office's claims workflow. Inserts into
// `insurance_claims`, which fires the SAME dispatch_customer_webhook()
// trigger already used for calls/leads/jobs (see
// 20260913050000_insurance_claims.sql) — this function does not send
// email/SMS itself, it relies entirely on that existing delivery path.
// ---------------------------------------------------------------------------

async function toolCollectCardPayment(
  admin: any, tenant: { userId: string }, args: Record<string, unknown>,
  vapiCallId: string | undefined, callerNumber: string | null | undefined,
): Promise<string> {
  const FALLBACK = "I can't take card details securely on this call. Tell the caller the office will text them a secure payment link. Never ask for card numbers aloud.";
  if (!vapiCallId) return FALLBACK;
  try {
    const ports = await buildPorts(admin);
    let jobId = typeof args.job_id === "string" && UUID_RE.test(args.job_id) ? args.job_id : null;
    if (jobId) {
      // A model-supplied job id must belong to this tenant AND to the caller's number (no paying/probing someone else's invoice).
      const callerLast10 = (callerNumber ?? "").replace(/\D/g, "").slice(-10);
      const { data: own } = await admin.from("jobs").select("customer_phone").eq("id", jobId).eq("user_id", tenant.userId).maybeSingle();
      const ownLast10 = ((own as { customer_phone: string | null } | null)?.customer_phone ?? "").replace(/\D/g, "").slice(-10);
      if (!own || callerLast10.length !== 10 || ownLast10 !== callerLast10) {
        return "I couldn't match that invoice to this caller. Offer a secure payment link sent to the number on file.";
      }
    }
    if (!jobId) {
      const last10 = (callerNumber ?? "").replace(/\D/g, "").slice(-10);
      if (last10.length !== 10) return "I couldn't tell which invoice to pay. Ask the caller for the job, or offer a secure payment link.";
      const { data: jobs } = await admin.from("jobs").select("id, customer_phone").eq("user_id", tenant.userId)
        .gt("invoice_amount", 0).neq("invoice_status", "paid").order("created_at", { ascending: false }).limit(10);
      const open: string[] = [];
      for (const j of (jobs ?? []) as Array<{ id: string; customer_phone: string | null }>) {
        if ((j.customer_phone ?? "").replace(/\D/g, "").slice(-10) === last10 && (await ports.db.getBalanceCents(j.id)) > 0) open.push(j.id);
      }
      if (open.length === 0) return "There is no open balance for this caller. Tell them nothing is due.";
      if (open.length > 1) return "The caller has several open invoices. Offer a secure payment link instead of guessing.";
      jobId = open[0];
    }
    const r = await startPhonePayment(ports, { userId: tenant.userId, jobId, vapiCallId, channel: "ai_agent", actorId: null });
    if (r.ok) return "Secure payment line started. Say nothing about card details. The call is being moved to the keypad line.";
    if (r.code === "already_in_progress") return "A secure payment is already in progress. Wait quietly.";
    return FALLBACK;
  } catch {
    return FALLBACK;
  }
}

async function toolCaptureInsuranceClaim(
  admin: SupabaseClient,
  tenant: TenantContext,
  args: Record<string, unknown>,
  vapiCallId: string | undefined,
  callerNumber: string | null,
  callerName: string | null,
): Promise<string> {
  const customerName =
    (typeof args.customer_name === "string" && args.customer_name.trim()) || callerName || null;

  let callId: string | null = null;
  if (vapiCallId) {
    const { data: existingCall } = await admin
      .from("calls")
      .select("id")
      .eq("vapi_call_id", vapiCallId)
      .eq("user_id", tenant.userId)
      .maybeSingle();
    callId = existingCall?.id ?? null;
  }

  const claimPayload = {
    user_id: tenant.userId,
    call_id: callId,
    customer_name: customerName,
    customer_phone: (typeof args.phone === "string" && args.phone.trim()) || callerNumber || null,
    insurance_company: typeof args.insurance_company === "string" ? args.insurance_company : null,
    policy_number: typeof args.policy_number === "string" ? args.policy_number : null,
    claim_number: typeof args.claim_number === "string" ? args.claim_number : null,
    date_of_loss: typeof args.date_of_loss === "string" ? args.date_of_loss : null,
    damage_type: typeof args.damage_type === "string" ? args.damage_type : null,
    adjuster_name: typeof args.adjuster_name === "string" ? args.adjuster_name : null,
    adjuster_phone: typeof args.adjuster_phone === "string" ? args.adjuster_phone : null,
    notes: typeof args.notes === "string" ? args.notes : null,
    status: "new",
  };

  const { error } = await admin.from("insurance_claims").insert(claimPayload);

  if (error) {
    return "I wasn't able to save the insurance details right now — please let the office know this is an insurance claim so they can follow up manually.";
  }

  return "Got it — I've logged this as an insurance claim for our claims team to follow up on.";
}
function mapEndedReasonToOutboundStatus(endedReason: string | undefined, durationSeconds: number | null): string {
  const r = (endedReason ?? "").toLowerCase();
  if (r.includes("voicemail")) return "voicemail_left";
  if (r.includes("no-answer") || r.includes("did-not-answer") || r.includes("busy")) return "no_answer";
  if (durationSeconds && durationSeconds > 5) return "connected";
  return "no_answer";
}

async function updateOutboundCallStatus(admin: SupabaseClient, outboundCallId: string, message: VapiMessage) {
  if (message.type !== "end-of-call-report") return; // ignore intermediate status-update events for outbound rows

  let durationSeconds = message.durationSeconds ?? null;
  if (durationSeconds == null && message.call?.startedAt && message.call?.endedAt) {
    const started = Date.parse(message.call.startedAt);
    const ended = Date.parse(message.call.endedAt);
    if (!Number.isNaN(started) && !Number.isNaN(ended) && ended >= started) {
      durationSeconds = Math.round((ended - started) / 1000);
    }
  }

  await admin
    .from("outbound_calls")
    .update({
      status: mapEndedReasonToOutboundStatus(message.endedReason, durationSeconds),
      outcome_notes: message.summary ?? message.analysis?.summary ?? message.endedReason ?? null,
    })
    .eq("id", outboundCallId);
/**
 * Settles the fraud-guard reservation of an OUTBOUND call from Vapi's end-of-call report: records the real duration and
 * refunds the unused worst-case reservation. The reservation was linked to this Vapi call id by attachCallRef at dial
 * time; calls without a reservation (inbound, legacy) are a harmless no-op. Idempotent, never throws.
 */
async function settleReservationFromReport(admin: SupabaseClient, message: VapiMessage): Promise<void> {
  const id = message.call?.id;
  if (!id) return;
  let seconds = message.durationSeconds ?? null;
  if (seconds == null && message.call?.startedAt && message.call?.endedAt) {
    const d = (Date.parse(message.call.endedAt) - Date.parse(message.call.startedAt)) / 1000;
    if (Number.isFinite(d) && d >= 0) seconds = Math.round(d);
  }
  // A call that ended without ever connecting has no timestamps: settle as 0 s so the whole reservation is released.
  await settleCall(asFraudDb(admin), id, seconds ?? 0);
}
}

async function handleCallLifecycleEvent(admin: SupabaseClient, message: VapiMessage, requestId: string) {
  // Missed-Call Audit test calls are handled by their own pipeline and are not tenant calls.
  if (await handleAuditWebhookEvent(message)) return jsonResponse({ received: true });
  if (message.type === "end-of-call-report") await settleReservationFromReport(admin, message);
  if (message.type === "end-of-call-report") await recordAttemptOutcome(admin, message);
  const tenant = await resolveTenant(admin, message, requestId);
  if (!tenant) {
    logEvent("lifecycle_event_no_tenant", requestId, { type: message.type });
    // 200, not an error: Vapi doesn't need to retry an event we simply
    // can't attribute to a tenant (e.g. a stale/demo assistant id).
    return jsonResponse({ received: true });
  }

  const vapiCallId = message.call?.id;
  const callerNumber = message.call?.customer?.number ?? null;
  const callerName = message.call?.customer?.name ?? null;
  const trackingSource = await resolveCallSource(admin, message.phoneNumber?.id);
  if (message.type === "end-of-call-report" && vapiCallId) {
    await recordTransferOutcome(admin, tenant.userId, vapiCallId, message.endedReason);
  }

  // Idempotency + dead-letter for end-of-call-report (table voice_webhook_events; fails open if unavailable).
  const ledger = supabaseLedgerStore(admin);
  let ledgerClaim: Awaited<ReturnType<typeof claimEvent>> | null = null;
  if (message.type === "end-of-call-report" && vapiCallId) {
    ledgerClaim = await claimEvent(ledger, { userId: tenant.userId, vapiCallId, eventType: "end-of-call-report" });
    if (ledgerClaim.decision !== "process") {
      logEvent("end_of_call_report_skipped", requestId, { reason: ledgerClaim.decision });
      return jsonResponse({ received: true, duplicate: true });
    }
  }

  const patch: Record<string, unknown> = {
    caller_phone: callerNumber,
    caller_name: callerName,
    source_channel: trackingSource,
  };

  // Lead source attribution — see 20260912070000_call_source_attribution.sql.
  // Only meaningful if the business has set up additional tracking numbers
  // in Call Sources; otherwise this simply finds nothing and the call shows
  // as unattributed, which is the honest default.
  const dialedPhoneNumberId = message.call?.phoneNumberId ?? message.phoneNumber?.id;

  if (dialedPhoneNumberId) {
    const { data: matchedSource } = await admin
      .from("call_sources")
      .select("label")
      .eq("user_id", tenant.userId)
      .eq("vapi_phone_number_id", dialedPhoneNumberId)
      .maybeSingle();

    if (matchedSource?.label) {
      patch.source_label = matchedSource.label;
    }
  }

  let transcript: string | null = null;
  let leadExtract: unknown = null;
  if (message.type === "end-of-call-report") {
const pciSess = vapiCallId
  ? await admin.from("phone_payment_sessions").select("id").eq("user_id", tenant.userId).eq("vapi_call_id", vapiCallId).limit(1).maybeSingle()
  : { data: null };
const pci = redactCallTranscript(message.transcript ?? message.artifact?.transcript ?? null, { hadCapture: !!pciSess.data });
transcript = pci.text;
      try {
        // Prompt-leak detection: the tenant's prompt canary must never appear in what was said on the call.
        const sec = Deno.env.get("VOICE_OTP_HMAC_SECRET") ?? "";
        if (sec.length >= 32 && transcript) {
          const canaries = await promptCanaries(sec, tenant.userId, Date.now());
          if (canaries.some((c) => transcript?.includes(c))) {
            await getVoiceSecurity(admin)?.audit(tenant.userId, { kind: "prompt_leak_in_transcript", severity: "critical", callId: vapiCallId ?? null, tool: "end_of_call", decision: "info", code: "prompt_canary_in_transcript" });
          }
        }
      } catch (err) {
        console.error("[voice-security] transcript canary scan failed:", err);
      }
      try {
        const turns = extractTurnLatencies(message);
        if (vapiCallId && turns.length) {
          const sm = summarizeLatency(turns);
          await admin.from("voice_call_latency").upsert(
            { user_id: tenant.userId, vapi_call_id: vapiCallId, turn_count: sm.turnCount, p50_ms: sm.p50, p95_ms: sm.p95, max_ms: sm.max, within_budget: sm.withinBudget },
            { onConflict: "user_id,vapi_call_id" },
          );
        }
      } catch (err) {
        console.error("[voice-latency] not recorded:", err);
      }
    const recordingUrl =
      message.recordingUrl ?? message.artifact?.recordingUrl ?? message.artifact?.recording?.stereoUrl ?? null;
    const summary = message.summary ?? message.analysis?.summary ?? null;

    let durationSeconds = message.durationSeconds ?? null;
    if (durationSeconds == null && message.call?.startedAt && message.call?.endedAt) {
      const started = Date.parse(message.call.startedAt);
      const ended = Date.parse(message.call.endedAt);
      if (!Number.isNaN(started) && !Number.isNaN(ended) && ended >= started) {
        durationSeconds = Math.round((ended - started) / 1000);
      }
    }

    const recordingDecision = vapiCallId ? await finalizeCallRecording(admin, { userId: tenant.userId, vapiCallId, message }) : null;
    const keepRecording = recordingDecision ? recordingDecision.storage.storeRecording : true;
    const keepTranscript = recordingDecision ? recordingDecision.storage.storeTranscript : true;
    if (recordingDecision && (!keepRecording || !keepTranscript)) {
      logEvent("call_storage_suppressed", requestId, { recording: !keepRecording, transcript: !keepTranscript, reason: recordingDecision.storage.reason });
    }

    Object.assign(patch, {
      duration_seconds: durationSeconds,
      transcript: keepTranscript ? transcript : null,
        recording_url: pci.spokenCardDetected || !keepRecording ? null : recordingUrl,
        summary: summary ? redactCardData(summary, { strict: true }).text : summary,
        pci_capture_occurred: !!pciSess.data,
        pci_redactions: pci.redactions,
        pci_spoken_card_detected: pci.spokenCardDetected,
    });

    try {
      const reducedId = message.call?.assistantId ? await loadReducedAssistantId(admin, tenant.userId) : null;
      if (reducedId && message.call?.assistantId === reducedId && transcript && detectEmergencyText(transcript).emergency) patch.is_emergency = true;
    } catch (err) {
      logError("reduced_emergency_detect_failed", requestId, err, {});
    }

    // Unit economics: store the provider-reported call cost per component (idempotent, never throws).
    await recordCallCostLines(admin, {
      userId: tenant.userId,
      vapiCallId: vapiCallId ?? null,
      lines: extractVapiCostLines(message),
    });
    
    // Price Book Enforcement — deterministic, no LLM call. Runs whether
    // or not Call Intelligence succeeds.
    if (transcript) {
      const { data: activePriceBook } = await admin
        .from("price_book_items")
        .select("service_name, pricing_model, price_cents, price_max_cents")
        .eq("user_id", tenant.userId)
        .eq("active", true);

      const { data: lookupRows } = await admin
        .from("price_lookup_log")
        .select("query, matched_items")
        .eq("external_call_id", vapiCallId ?? "");

      const lookups: PriceLookupLite[] = (lookupRows ?? []).map((r) => ({
        query: r.query ?? "",
        matched_items: (r.matched_items ?? []) as PriceLookupLite["matched_items"],
      }));

      const feeCents = Math.round(Number(tenant.afterHoursFee ?? 0) * 100);
      const priceCheck = verifyPriceAccuracy(transcript, activePriceBook ?? [], lookups, feeCents > 0 ? [feeCents] : []);
      Object.assign(patch, {
        price_accuracy_status: priceCheck.price_accuracy_status,
        price_accuracy_details: priceCheck.price_accuracy_details,
        price_lookups_performed: priceCheck.price_lookups_performed,
      });
      logEvent("price_accuracy_computed", requestId, {
        status: priceCheck.price_accuracy_status,
        mismatches: priceCheck.price_accuracy_details.length,
      });
    }

    // Call Intelligence — best-effort enrichment, must never block the
    // calls-row upsert below if the AI call is slow or fails.
    if (transcript) {
      const intelligence = await analyzeCallIntelligence(transcript, summary);
      if (intelligence) {
        const { memory_facts, lead, ...intelligenceForCallRow } = intelligence;
        leadExtract = lead;
        Object.assign(patch, intelligenceForCallRow);
        const sentimentGate = await getFeatureGate(admin, tenant.userId, "ai_call_sentiment_text");
        if (!sentimentGate.allowed) delete (patch as Record<string, unknown>).sentiment;
        logEvent("call_intelligence_computed", requestId, {
          call_score: intelligence.call_score,
          sentiment: intelligence.sentiment,
          booking_outcome: intelligence.booking_outcome,
        });

        if (callerNumber && memory_facts.length > 0) {
          for (const fact of memory_facts) {
            await saveCustomerMemoryFact(admin, tenant.userId, callerNumber, fact, "note", "auto_extracted", null);
          }
        }

        if (sentimentGate.allowed && intelligence.sentiment === "negative" && tenant.forwardingNumber) {
          if (await isAutomationEnabled(admin, tenant.userId, "low-csat-auto-escalate")) {
            const recordingNote = patch.recording_url ? `Recording: ${patch.recording_url}` : "No recording available.";
            const alertBody = `Vireek alert: a call just ended with a low satisfaction score (${intelligence.call_score}/10). ${recordingNote}`;
            const alertSms = await sendCompliantSms(admin, tenant.userId, tenant.forwardingNumber, alertBody, {
              purpose: "service",
              source: "low_csat_owner_alert",
              dedupeKey: vapiCallId ? `low-csat:${vapiCallId}` : undefined,
            });
            if (!alertSms.ok) logEvent("low_csat_alert_sms_not_sent", requestId, { reason: alertSms.reason });

            const { data: ownerUser } = await admin.auth.admin.getUserById(tenant.userId);
            if (ownerUser?.user?.email) {
              await sendEmail(
                ownerUser.user.email,
                "Vireek: a call needs your attention",
                `<p>A call just ended with a low satisfaction score (${intelligence.call_score}/10).</p>${patch.recording_url ? `<p><a href="${patch.recording_url}">Listen to the recording</a></p>` : ""}`,
                `A call just ended with a low satisfaction score (${intelligence.call_score}/10). ${recordingNote}`,
              );
            }
          }
        }
      }
    }
  }

  const sealPolicy = message.type === "end-of-call-report" ? await getSealPolicy(admin, tenant.userId).catch(() => null) : null;
  const sealingActive = !!sealPolicy && (sealPolicy.transcripts || sealPolicy.recordings);
  const plainTranscript = typeof patch.transcript === "string" ? patch.transcript : null;
  const plainRecordingUrl = typeof patch.recording_url === "string" ? patch.recording_url : null;
  if (sealingActive && sealPolicy!.transcripts) delete patch.transcript;
  const callRow = await upsertCallRow(admin, tenant, vapiCallId, patch, requestId);
  if (ledgerClaim?.decision === "process") {
    if (!callRow) {
      // The call record could not be saved: keep the minimal facts in the dead-letter ledger and answer 500 so the
      // provider redelivers (200 only once retries are exhausted, to stop the loop). Nothing is silently dropped.
      const { dead } = await failEvent(
        ledger,
        ledgerClaim.id,
        ledgerClaim.attempts,
        "calls upsert failed",
        buildReplayPayload({
          callerPhone: callerNumber,
          callerName,
          durationSeconds: (patch.duration_seconds as number | null | undefined) ?? null,
          summary: typeof patch.summary === "string" ? patch.summary : null,
          endedReason: message.endedReason ?? null,
        }),
      );
      logError("end_of_call_report_persist_failed", requestId, "calls upsert failed", { attempts: ledgerClaim.attempts, dead });
      return dead ? jsonResponse({ received: true, dead_lettered: true }) : jsonResponse({ error: "Failed to persist call" }, 500);
    }
    await completeEvent(ledger, ledgerClaim.id);
  }
  if (callRow && plainRecordingUrl && message.type === "end-of-call-report") {
    // Provider-hosted recording (Vapi): provenance is kept as a sidecar record, not inside the file.
    await recordProvenanceSidecar(admin, tenant.userId, {
      subjectType: "stored_recording",
      subjectRef: `call:${callRow.id}`,
      featureKey: "ai_voice_receptionist",
      provider: "Vapi",
      aiGeneratedAudio: true,
      aiProcessed: true,
    });
  }
    if (message.type === "end-of-call-report" && vapiCallId) {
      try {
        await applySpeedToLeadResult(admin, {
          vapiCallId,
          endedReason: (message.endedReason as string | undefined) ?? null,
          durationSeconds: (patch.duration_seconds as number | null | undefined) ?? null,
          transcript: (transcript as string | null | undefined) ?? null,
          summary: (patch.summary as string | null | undefined) ?? null,
          structured: (message.analysis as { structuredData?: Record<string, unknown> } | undefined)?.structuredData ?? null,
        });
      } catch (err) {
        console.error(JSON.stringify({ event: "stl_apply_result_failed", error: String(err) }));
      }
    }
  if (sealingActive && callRow) {
    const sealed = await sealCallArtifacts(admin, { ownerId: tenant.userId, callId: callRow.id, transcript: plainTranscript, recordingUrl: plainRecordingUrl });
    await admin.from("calls").update({ transcript: sealed.transcript, recording_url: sealed.recording_url }).eq("id", callRow.id);
    if (sealed.problems.length) logError("trust_sealing_problem", requestId, sealed.problems.join("; "));
  }

  // Mass Incident Mode safety net (idempotent on the call id). Uses the SUMMARY only, never Sarah's own safety script.
  if (message.type === "end-of-call-report" && callRow && vapiCallId && typeof patch.summary === "string" && patch.summary.trim()) {
    await ingestIncidentContact(admin, {
      userId: tenant.userId, source: "call", sourceRef: vapiCallId, callId: callRow.id, phone: callerNumber, symptomText: patch.summary,
      isEmergency: patch.is_emergency === true,
    });
  }
  // Call disposition: high-confidence AI tagging (spam / booked / no answer). Never throws.
  if (message.type === "end-of-call-report" && callRow) {
    const tagged = await autoTagCallDisposition(admin, { callId: callRow.id, userId: callRow.user_id });
    if (tagged.tagged) logEvent("call_disposition_auto_tagged", requestId, { outcome: tagged.outcome, task_created: tagged.taskCreated });
    else if (tagged.reason === "rpc_failed" || tagged.reason === "error") logError("call_disposition_auto_tag_failed", requestId, tagged.reason);
  }
  // Lead capture safety net: after disposition tagging so spam is already marked. Idempotent; never throws.
  if (message.type === "end-of-call-report" && callRow && vapiCallId) {
    const captured = await captureLeadAfterCall(admin, {
      userId: tenant.userId,
      vapiCallId,
      callKind: deriveCallKind((message.call as { type?: unknown } | undefined)?.type),
      extracted: leadExtract,
      summary: typeof patch.summary === "string" ? patch.summary : null,
      transcript,
      intent: typeof patch.intent === "string" ? patch.intent : null,
      bookingOutcome: typeof patch.booking_outcome === "string" ? patch.booking_outcome : null,
      leadScore: typeof patch.lead_score === "number" ? patch.lead_score : null,
      durationSeconds: typeof patch.duration_seconds === "number" ? patch.duration_seconds : null,
    });
    logEvent("call_lead_capture", requestId, { status: captured.status, reason: captured.reason ?? null });
  }
  // AI agent callers: classify from the transcript if the tools never ran, send the one-shot summary, tag the call.
  if (message.type === "end-of-call-report" && callRow && vapiCallId) {
    try {
      const settings = await loadAgentSettings(admin, tenant.userId);
      const { data: prof } = await admin.from("profiles").select("company_name").eq("id", tenant.userId).maybeSingle();
      const ctx: CallContext = { settings, businessName: (prof?.company_name as string | null) ?? tenant.assistantName ?? "the business", currency: tenant.regional.currency };
      const ports = await buildPorts({ admin, userId: tenant.userId, vapiCallId, callerNumber, ctx, callId: callRow.id });
      const callerTurns = (transcript ?? "").split("\n").map((l) => l.match(/^\s*(?:user|customer|caller)\s*:\s*(.+)$/i)?.[1] ?? "").filter(Boolean);
      const fin = await finalizeAgentCall(ports, ctx, callerTurns);
      if (fin.kind) {
        await admin.from("calls").update({ caller_kind: fin.kind, caller_kind_confidence: fin.confidence, agent_platform_claimed: fin.platformClaimed }).eq("id", callRow.id).eq("user_id", tenant.userId);
        if (fin.kind === "ai_agent") logEvent("ai_agent_call_finalized", requestId, { summary_sent: fin.summarySent });
      }
    } catch (error) {
      logError("agent_caller_finalize_failed", requestId, error, {});
    }
  }
  // Site Safety Intelligence: hazards the caller volunteered, stored as pending-review facts (never throws).
  if (message.type === "end-of-call-report" && callRow && transcript) {
    const safety = await recordSafetyFactsFromCall(admin, {
      userId: tenant.userId,
      callId: callRow.id,
      transcript: typeof transcript === "string" ? transcript : null,
      summary: typeof patch.summary === "string" ? patch.summary : null,
      callDatetime: (callRow as { call_datetime?: string | null }).call_datetime ?? null,
    });
    if (safety.stored > 0) logEvent("safety_facts_recorded", requestId, { count: safety.stored });
  }
  // Customer language — detected from the caller's own words; only fills an empty preference (never throws).
  if (message.type === "end-of-call-report" && transcript) {
    const detected = await recordLanguageFromCall(admin, { userId: tenant.userId, vapiCallId, callerNumber, transcript });
    if (detected.language) logEvent("caller_language_detected", requestId, { language: detected.language, confidence: detected.confidence });
  }
  // Cross-channel revocation from the call (customer's own lines only). Runs for inbound AND outbound calls; never throws.
  if (message.type === "end-of-call-report" && (typeof transcript === "string" || message.analysis) && callerNumber) {
    try {
      const rev = await recordInboundRevocation({
        ownerId: tenant.userId, channel: "voice", text: typeof transcript === "string" ? transcript : null,
        structured: (message.analysis as { structuredData?: Record<string, unknown> } | undefined)?.structuredData ?? null,
        phoneE164: callerNumber, sourceRef: vapiCallId ?? null, source: "vapi-webhook",
      }, { admin, getEnv: (k) => Deno.env.get(k) });
      if (rev.revoked) logEvent("voice_revocation_detected", requestId, { recorded: rev.recorded, matched: rev.matched });
    } catch (error) {
      logError("voice_revocation_failed", requestId, error, {});
    }
  }
  // Interpreted-call record (original + English lines). Skipped when transcripts are sealed. Never throws.
  if (message.type === "end-of-call-report" && transcript && callRow && vapiCallId && !sealingActive) {
    const settingsForRecord = await loadInterpreterSettings(admin, tenant.userId);
    const rec = await recordAssistantCall(admin, { userId: tenant.userId, vapiCallId, callId: callRow.id, callerNumber, transcript, settings: settingsForRecord });
    if (rec.recorded) logEvent("interpreter_call_recorded", requestId, { language: rec.language });
  }
   if (message.type === "end-of-call-report" && callRow && vapiCallId) {
     try {
       const proof = await recordDisclosureOutcome(admin, {
         userId: tenant.userId, vapiCallId, callId: callRow.id, message, transcript,
         callStartedAt: message.call?.startedAt ?? null,
         durationSeconds: (patch.duration_seconds as number | null | undefined) ?? null,
       });
       if (proof) logEvent("ai_disclosure_recorded", requestId, { status: proof.status });
     } catch (error) {
       logError("ai_disclosure_record_failed", requestId, error, {});
     }
   }
  if (message.type === "end-of-call-report" && callRow && vapiCallId) {
    runInBackground((async () => {
      await recordEndOfCall({
        admin, ctx: { userId: tenant.userId, vapiCallId, traceId: await deriveTraceId(vapiCallId) }, message,
        region: Deno.env.get("SB_REGION") ?? Deno.env.get("DENO_REGION") ?? null, callRowId: callRow.id,
        resolvedOutcome: false, getEnv: (k) => Deno.env.get(k),
      });
      releaseTrace(requestId);
    })());
  }
  logEvent("lifecycle_event_processed", requestId, {
    type: message.type,
    user_id: tenant.userId,
    call_row_found: Boolean(callRow),
  });

  // Promise Tracker — best-effort, must never block the response above.
  if (message.type === "end-of-call-report" && transcript && callRow) {
    try {
      const extracted = await extractPromises(transcript);
      if (extracted.length > 0) {
        const endedAt = message.call?.endedAt ? new Date(message.call.endedAt) : new Date();
        const rows = extracted.map((p) => ({
          user_id: tenant.userId,
          call_id: callRow.id,
          customer_name: callerName,
          customer_phone: callerNumber,
          promise_text: p.promise_text,
          category: p.category,
          due_description: p.due_description,
          due_at: computeDueAt(endedAt, p.due_hours_estimate),
        }));
        await admin.from("promises").insert(rows);
        logEvent("promises_extracted", requestId, { count: rows.length });
      }
    } catch (error) {
      logError("promise_extraction_failed", requestId, error, {});
    }
  }

  return jsonResponse({ received: true });
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

Deno.serve((req: Request) =>
  processWebhook<SupabaseClient, VapiMessage>(req, {
    getEnv: (name) => Deno.env.get(name),
    createAdmin: (url, key) => createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } }),
    newRequestId: () => crypto.randomUUID(),
    logEvent,
    logError,
    logToDb,
    trackLiveCall: (admin, message, requestId) => {
      runInBackground(runPriceGuard(admin, message, requestId, resolveTenant, { getEnv: (n) => Deno.env.get(n), fetch }));
      return trackLiveCallEvent(admin, message, requestId, resolveTenant);
    },
    bindTrace: async (requestId, message) => {
      const callId = message.call?.id;
      if (callId) bindTrace(requestId, await deriveTraceId(callId));
    },
    handlers: {
      assistantRequest: handleAssistantRequest,
      transfer: handleTransferDestinationRequest,
      toolCalls: handleToolCalls,
      lifecycle: handleCallLifecycleEvent,
    },
  }),
);
