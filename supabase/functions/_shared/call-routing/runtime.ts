/**
 * Call-routing runtime for the live human-transfer path.
 *
 * Three call stages consult the same published flow:
 *  - `transfer` (vapi-webhook `handleTransferDestinationRequest`): the AI asked to hand the call to a person.
 *  - `pre_ai`   (vapi-webhook `handleAssistantRequest`): before the AI answers. Acts only with `call_routing_preai` too.
 *  - `pbx`      (pbx-voice, destination type `routing`): the owner pointed a PBX line at the flow.
 *
 * Contract:
 *  - flags `call_routing_runtime` (shadow) and `call_routing_live` (act). `live` only counts when `runtime` is also on.
 *  - mode `off`  -> returns immediately, zero queries, legacy behaviour untouched.
 *  - mode `shadow` -> evaluates and records the decision, NEVER changes the destination.
 *  - mode `live` -> may replace the legacy destination, except that a legacy EMERGENCY target (on-call schedule /
 *    emergency escalation rule) always wins: routing can add or redirect human transfers, never weaken the emergency path.
 *  - this function never throws and never takes longer than `timeoutMs`; every failure degrades to "no override".
 *  - only the last 4 digits of a number are ever logged or stored.
 */
import {
  decideRouting,
  normalizeConfig,
  type BusinessHours,
  type RoutingHoliday,
  type RoutingMember,
  type RoutingDecision,
} from './engine.ts';

export const FLAG_RUNTIME = 'call_routing_runtime';
export const FLAG_LIVE = 'call_routing_live';
export const FLAG_PREAI = 'call_routing_preai';
export const DEFAULT_TIMEOUT_MS = 800;

export type RoutingMode = 'off' | 'shadow' | 'live';
export type RoutingStage = 'transfer' | 'pre_ai' | 'pbx';
export type LegacySource = 'emergency' | 'human_request' | 'forwarding' | 'none';

// deno-lint-ignore no-explicit-any
export type AdminLike = { from(table: string): any };

export interface RuntimeDeps {
  admin: AdminLike;
  /** flag_evaluate for the tenant; must resolve false on error (see _shared/flags/flagEval.ts). */
  isOn: (key: string, tenantId: string) => Promise<boolean>;
  now?: () => Date;
  timeoutMs?: number;
  log?: (event: string, data: Record<string, unknown>) => void;
}

export interface RuntimeInput {
  tenantId: string;
  vapiCallId: string | null;
  businessHours: BusinessHours | null;
  holidays: { date?: string; label?: string }[] | null;
  emergency: boolean;
  /** calls.detected_language (name or code); '' when unknown. */
  language: string;
  legacy: { source: LegacySource; number: string | null };
}

export interface RuntimeResult {
  mode: RoutingMode;
  /** Kind of the first reachable step of the flow ('none' when nothing was evaluated). A human step has an applied destination. */
  kind: 'ai' | 'member' | 'department' | 'phone' | 'voicemail' | 'none';
  /** True only when `destination` should replace the legacy destination. */
  applied: boolean;
  destination: { number: string; message: string } | null;
  errorCode: string | null;
}

const last4 = (n: string | null | undefined): string | null => {
  const digits = (n ?? '').replace(/\D/g, '');
  return digits.length >= 4 ? digits.slice(-4) : null;
};

const sameNumber = (a: string | null | undefined, b: string | null | undefined): boolean =>
  !!a && !!b && a.replace(/\s/g, '') === b.replace(/\s/g, '');

class TimeoutError extends Error {
  constructor() {
    super('timeout');
    this.name = 'TimeoutError';
  }
}

export async function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new TimeoutError()), ms);
  });
  try {
    return await Promise.race([work, timeout]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

export async function resolveRoutingMode(
  deps: Pick<RuntimeDeps, 'isOn' | 'timeoutMs'>,
  tenantId: string,
  stage: RoutingStage = 'transfer',
): Promise<RoutingMode> {
  // A slow or failing flag service must never slow down or break the legacy path: it means "off".
  try {
    return await withTimeout(
      (async (): Promise<RoutingMode> => {
        if (!(await deps.isOn(FLAG_RUNTIME, tenantId))) return 'off';
        if (!(await deps.isOn(FLAG_LIVE, tenantId))) return 'shadow';
        // Taking over a call before the AI answers is a bigger step than choosing a transfer target: separate opt-in.
        if (stage === 'pre_ai' && !(await deps.isOn(FLAG_PREAI, tenantId))) return 'shadow';
        return 'live';
      })(),
      deps.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    );
  } catch {
    return 'off';
  }
}

interface Loaded {
  version: number;
  decision: RoutingDecision;
}

async function loadAndDecide(deps: RuntimeDeps, input: RuntimeInput, now: Date): Promise<Loaded | null> {
  const [cfgRes, memRes] = await Promise.all([
    deps.admin.from('call_routing_configs').select('published, published_version').eq('account_owner_id', input.tenantId).maybeSingle(),
    // Only ACTIVE members are dialable; a pending/revoked invite must never receive a live call.
    deps.admin.from('team_members').select('id, member_name, member_email, member_phone').eq('account_owner_id', input.tenantId).eq('invite_status', 'active').limit(500),
  ]);
  if (cfgRes.error) throw new Error('config_query');
  if (memRes.error) throw new Error('members_query');
  const row = cfgRes.data as { published: unknown; published_version: number } | null;
  if (!row || !row.published) return null;
  const config = normalizeConfig(row.published);
  if (!config) return null;

  const members: RoutingMember[] = ((memRes.data ?? []) as { id: string; member_name: string | null; member_email: string; member_phone: string | null }[]).map((m) => ({
    id: m.id,
    name: m.member_name?.trim() || m.member_email,
    phone: m.member_phone?.trim() || null,
  }));
  const holidays: RoutingHoliday[] = (input.holidays ?? [])
    .filter((h): h is { date: string; label?: string } => typeof h?.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(h.date))
    .map((h) => ({ date: h.date, label: h.label?.trim() || 'Holiday' }));

  const decision = decideRouting(config, { businessHours: input.businessHours, holidays, members }, {
    now,
    language: input.language,
    departmentId: null, // the voice call carries no department selection today
    emergency: input.emergency,
  });
  return { version: Number(row.published_version) || 0, decision };
}

export const evaluateRoutedTransfer = (deps: RuntimeDeps, input: RuntimeInput): Promise<RuntimeResult> => evaluateRouting(deps, input, 'transfer');
/** Before the AI answers: no emergency/language/department is known yet, only time-based rules can match. */
export const evaluatePreAiRouting = (deps: RuntimeDeps, input: RuntimeInput): Promise<RuntimeResult> => evaluateRouting(deps, input, 'pre_ai');
/** PBX line destination `routing`. */
export const evaluatePbxRouting = (deps: RuntimeDeps, input: RuntimeInput): Promise<RuntimeResult> => evaluateRouting(deps, input, 'pbx');

const MESSAGE_EMERGENCY = 'This is an emergency — connecting you now, please hold.';
const MESSAGE_DEFAULT = 'Connecting you with a team member now, please hold.';

async function evaluateRouting(deps: RuntimeDeps, input: RuntimeInput, stage: RoutingStage): Promise<RuntimeResult> {
  const log = deps.log ?? (() => {});
  const mode = await resolveRoutingMode(deps, input.tenantId, stage);
  if (mode === 'off') return { mode, kind: 'none', applied: false, destination: null, errorCode: null };

  const started = Date.now();
  const now = (deps.now ?? (() => new Date()))();
  let loaded: Loaded | null = null;
  let errorCode: string | null = null;
  try {
    loaded = await withTimeout(loadAndDecide(deps, input, now), deps.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  } catch (e) {
    errorCode = e instanceof TimeoutError ? 'timeout' : e instanceof Error && /^(config|members)_query$/.test(e.message) ? e.message : 'engine_error';
    log('call_routing_runtime_error', { tenant_id: input.tenantId, stage, code: errorCode });
  }

  if (!loaded && errorCode === null) {
    // No published flow for this account: nothing to compare or apply, and nothing worth logging per call.
    return { mode, kind: 'none', applied: false, destination: null, errorCode: null };
  }

  const human = loaded?.decision.human ?? null;
  const kind = loaded ? (human ? human.kind : loaded.decision.finalKind) : 'none';
  // Only a legacy EMERGENCY transfer target outranks the flow, and only on the transfer stage.
  const emergencyLegacyWins = stage === 'transfer' && input.legacy.source === 'emergency' && !!input.legacy.number;
  const applied = mode === 'live' && !!human && !emergencyLegacyWins && errorCode === null;
  const destination = applied && human
    ? { number: human.number, message: input.emergency ? MESSAGE_EMERGENCY : MESSAGE_DEFAULT }
    : null;
  // "agrees" = the flow would not change what happens today. Transfer: same number as the legacy resolution.
  // pre_ai: today the AI answers, so any human destination is a change. pbx: no legacy behaviour to compare with.
  const agrees = stage === 'pbx'
    ? true
    : stage === 'pre_ai'
      ? !human
      : human
        ? sameNumber(human.number, input.legacy.number)
        : !input.legacy.number || loaded?.decision.finalKind === 'ai' || loaded?.decision.finalKind === 'voicemail';

  await recordDecision(deps, {
    account_owner_id: input.tenantId,
    vapi_call_id: input.vapiCallId,
    mode: mode === 'live' ? 'live' : 'shadow',
    stage,
    config_version: loaded?.version ?? 0,
    matched_rule_id: loaded?.decision.matchedRuleId ?? null,
    decision_kind: kind,
    legacy_source: input.legacy.source,
    applied,
    agrees: errorCode === null && agrees,
    destination_last4: last4(human?.number),
    latency_ms: Date.now() - started,
    error_code: errorCode,
  });

  log('call_routing_runtime_decision', {
    tenant_id: input.tenantId, stage, mode, applied, matched_rule_id: loaded?.decision.matchedRuleId ?? null,
    decision_kind: kind, agrees: errorCode === null && agrees,
  });
  return { mode, kind, applied, destination, errorCode };
}

async function recordDecision(deps: RuntimeDeps, row: Record<string, unknown>): Promise<void> {
  try {
    const { error } = await withTimeout(
      Promise.resolve(deps.admin.from('call_routing_decisions').upsert(row, { onConflict: 'account_owner_id,vapi_call_id,mode,stage', ignoreDuplicates: true })),
      deps.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    );
    if (error) (deps.log ?? (() => {}))('call_routing_decision_log_failed', { code: String((error as { code?: string }).code ?? 'unknown').slice(0, 20) });
  } catch {
    (deps.log ?? (() => {}))('call_routing_decision_log_failed', { code: 'exception' });
  }
}
