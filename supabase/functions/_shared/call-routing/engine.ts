// supabase/functions/_shared/call-routing/engine.ts
//
// Live decision engine for the published call-routing flow (call_routing_configs.published).
// Pure TypeScript: no Deno APIs, no network, no `@/` imports, so it runs in Edge Functions, in vitest and in
// `node --experimental-strip-types --test`.
//
// Semantics are a deliberate port of src/lib/callRouting.ts (simulateCall / isOpenAt / wallClockNow /
// normalizeConfig). The rules run top to bottom, the first enabled rule that matches wins, and the chain is
// rule target -> rule overflow -> account fallback -> voicemail. Change both files together.
//
// Differences from the simulator that are intentional and live-only:
//   - a human target is only "reachable" when its number is valid E.164 (the transfer endpoint rejects anything else);
//   - language names, native names and ISO codes are compared through one canonical key;
//   - free text from the model (department hint) only ever selects an EXISTING department; it never creates a target.

import { LANGUAGE_META, SUPPORTED_LANGUAGES } from "../i18n/languages.ts";

export type RuleKind = "emergency" | "holiday" | "hours" | "language" | "department";
export type TargetKind = "ai" | "member" | "department" | "phone" | "voicemail";
export type RingStrategy = "simultaneous" | "sequential";

export interface RoutingTarget {
  kind: TargetKind;
  memberId?: string;
  departmentId?: string;
  phone?: string;
  ringSeconds: number;
}

export interface RoutingRule {
  id: string;
  kind: RuleKind;
  name: string;
  enabled: boolean;
  languages: string[];
  departmentId: string | null;
  hoursState: "open" | "closed";
  target: RoutingTarget;
  overflow: RoutingTarget | null;
}

export interface RoutingDepartment {
  id: string;
  name: string;
  memberIds: string[];
  ringStrategy: RingStrategy;
}

export interface CallRoutingConfig {
  schemaVersion: 1;
  timezone: string;
  departments: RoutingDepartment[];
  rules: RoutingRule[];
  fallback: RoutingTarget;
  voicemail: { greeting: string; transcribe: boolean };
}

export interface RoutingMember {
  id: string;
  phone: string | null;
  languages: string[];
}

export type BusinessHours = Record<string, { open?: string; close?: string; closed?: boolean }>;

export interface RoutingData {
  businessHours: BusinessHours | null;
  /** YYYY-MM-DD closure dates in the business time zone. */
  holidayDates: string[];
  members: RoutingMember[];
}

export interface LiveFacts {
  now: Date;
  /** ISO code, English name, native name or free text as heard/stored. null = unknown. */
  language: string | null;
  emergency: boolean;
  /** UNTRUSTED model/caller text. Only ever matched against existing department ids/names. */
  departmentHint: string | null;
}

export type Candidate =
  | { kind: "dial"; stage: "rule" | "overflow" | "fallback"; phone: string; memberId: string | null; departmentId: string | null }
  | { kind: "ai"; stage: "rule" | "overflow" | "fallback" }
  | { kind: "voicemail"; stage: "rule" | "overflow" | "fallback" | "voicemail" };

export interface TraceStep {
  ruleId: string;
  kind: RuleKind;
  status: "matched" | "not_matched" | "skipped" | "disabled";
}

export interface RoutingDecision {
  matchedRuleId: string | null;
  matchedRuleKind: RuleKind | null;
  languageKey: string | null;
  departmentId: string | null;
  /** First reachable stop of the chain. Always defined: the chain ends in ai or voicemail. */
  chosen: Candidate;
  /** Whole ordered chain (bounded), kept for audit and for transfer plans that can ring in sequence. */
  chain: Candidate[];
  trace: TraceStep[];
}

export const MAX_RULES = 30;
export const MAX_DEPARTMENTS = 15;
export const MIN_RING_SECONDS = 5;
export const MAX_RING_SECONDS = 60;
export const DEFAULT_RING_SECONDS = 20;
export const MAX_CHAIN = 40;
export const E164_PATTERN = /^\+[1-9]\d{7,14}$/;
const DAY_KEYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;

// ---------------------------------------------------------------------------------------------
// Language key
// ---------------------------------------------------------------------------------------------

const EXTRA_ALIASES: Record<string, string> = {
  chinese: "zh", mandarin: "zh", "simplified chinese": "zh",
  farsi: "fa", persian: "fa",
  portuguese: "pt", italian: "it",
};

const ALIASES: Map<string, string> = (() => {
  const m = new Map<string, string>();
  for (const code of SUPPORTED_LANGUAGES) {
    const meta = LANGUAGE_META[code];
    m.set(code, code);
    m.set(meta.name.toLowerCase(), code);
    m.set(meta.nativeName.toLowerCase(), code);
  }
  for (const [k, v] of Object.entries(EXTRA_ALIASES)) m.set(k, v);
  return m;
})();

function clean(value: string, max: number): string {
  return value.normalize("NFKC").replace(/[\u0000-\u001F\u007F\u200B-\u200F\u2028-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

/**
 * Canonical comparison key for a language: "Spanish", "español", "es", "es-MX" -> "es".
 * Unknown 2-3 letter codes stay as themselves ("pt"); other free text is compared as lower-case text.
 * Returns null for empty / non-string input.
 */
export function languageKey(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = clean(raw, 60).toLowerCase();
  if (!s) return null;
  const direct = ALIASES.get(s);
  if (direct) return direct;
  const base = s.split(/[-_]/)[0];
  const viaBase = ALIASES.get(base);
  if (viaBase) return viaBase;
  if (/^[a-z]{2,3}$/.test(base)) return base;
  return s;
}

function nameKey(raw: unknown): string {
  return typeof raw === "string" ? clean(raw, 80).toLowerCase() : "";
}

// ---------------------------------------------------------------------------------------------
// Time (identical to the simulator)
// ---------------------------------------------------------------------------------------------

export function isValidTimezone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export interface WallClock { date: string; time: string }

export function wallClockNow(timezone: string, now: Date): WallClock {
  const zone = isValidTimezone(timezone) ? timezone : "UTC";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
  return { date: `${get("year")}-${get("month")}-${get("day")}`, time: `${get("hour")}:${get("minute")}` };
}

function toMinutes(value: string | undefined): number | null {
  if (!value) return null;
  const m = /^(\d{1,2}):(\d{2})/.exec(value);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 24 || min > 59 || (h === 24 && min > 0)) return null;
  return h * 60 + min;
}

function weekdayOf(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

export function isOpenAt(hours: BusinessHours | null, at: WallClock): { open: boolean; configured: boolean } {
  if (!hours || Object.keys(hours).length === 0) return { open: true, configured: false };
  const cfg = hours[DAY_KEYS[weekdayOf(at.date)]];
  if (!cfg || cfg.closed) return { open: false, configured: true };
  const open = toMinutes(cfg.open);
  const close = toMinutes(cfg.close);
  const now = toMinutes(at.time);
  if (open === null || close === null || now === null || open === close) return { open: false, configured: true };
  const isOpen = close > open ? now >= open && now < close : now >= open || now < close;
  return { open: isOpen, configured: true };
}

// ---------------------------------------------------------------------------------------------
// Normalisation of the jsonb read from the database (never trust it)
// ---------------------------------------------------------------------------------------------

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const asString = (v: unknown, fallback = "", max = 200): string => (typeof v === "string" ? v.slice(0, max) : fallback);
const asStringArray = (v: unknown, max = 50): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").map((x) => x.slice(0, 80)).slice(0, max) : [];

const TARGET_KINDS: readonly TargetKind[] = ["ai", "member", "department", "phone", "voicemail"];
const RULE_KINDS: readonly RuleKind[] = ["emergency", "holiday", "hours", "language", "department"];

function normalizeTarget(raw: unknown, fallbackKind: TargetKind): RoutingTarget {
  const r = isRecord(raw) ? raw : {};
  const kind = TARGET_KINDS.includes(r.kind as TargetKind) ? (r.kind as TargetKind) : fallbackKind;
  const ring = typeof r.ringSeconds === "number" && Number.isFinite(r.ringSeconds) ? Math.round(r.ringSeconds) : DEFAULT_RING_SECONDS;
  const target: RoutingTarget = { kind, ringSeconds: Math.min(MAX_RING_SECONDS, Math.max(MIN_RING_SECONDS, ring)) };
  if (kind === "member") target.memberId = asString(r.memberId, "", 64);
  if (kind === "department") target.departmentId = asString(r.departmentId, "", 64);
  if (kind === "phone") target.phone = asString(r.phone, "", 20);
  return target;
}

/** Strict, deterministic normalisation of a published document. Returns null when it is not an object. */
export function normalizePublishedConfig(raw: unknown): CallRoutingConfig | null {
  if (!isRecord(raw)) return null;
  const tz = asString(raw.timezone, "UTC", 64);
  const departments: RoutingDepartment[] = (Array.isArray(raw.departments) ? raw.departments : [])
    .filter(isRecord)
    .slice(0, MAX_DEPARTMENTS)
    .map((d, i) => ({
      id: asString(d.id, `dept_${i}`, 64),
      name: asString(d.name, "Department", 60),
      memberIds: asStringArray(d.memberIds),
      ringStrategy: d.ringStrategy === "sequential" ? ("sequential" as const) : ("simultaneous" as const),
    }));
  const rules: RoutingRule[] = (Array.isArray(raw.rules) ? raw.rules : [])
    .filter(isRecord)
    .filter((r) => RULE_KINDS.includes(r.kind as RuleKind))
    .slice(0, MAX_RULES)
    .map((r, i) => ({
      id: asString(r.id, `rule_${i}`, 64),
      kind: r.kind as RuleKind,
      name: asString(r.name, String(r.kind), 80),
      enabled: r.enabled !== false,
      languages: asStringArray(r.languages, 20),
      departmentId: typeof r.departmentId === "string" ? r.departmentId : null,
      hoursState: r.hoursState === "open" ? ("open" as const) : ("closed" as const),
      target: normalizeTarget(r.target, "ai"),
      overflow: r.overflow ? normalizeTarget(r.overflow, "voicemail") : null,
    }));
  return {
    schemaVersion: 1,
    timezone: isValidTimezone(tz) ? tz : "UTC",
    departments,
    rules,
    fallback: normalizeTarget(raw.fallback, "ai"),
    voicemail: { greeting: "", transcribe: true },
  };
}

// ---------------------------------------------------------------------------------------------
// Target resolution
// ---------------------------------------------------------------------------------------------

/** Strips display formatting only. Never guesses a country code. Returns null unless the result is valid E.164. */
export function toDialableE164(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.replace(/[\s().-]/g, "");
  return E164_PATTERN.test(s) ? s : null;
}

type Stage = "rule" | "overflow" | "fallback";

function resolveStage(
  target: RoutingTarget,
  stage: Stage,
  config: CallRoutingConfig,
  data: RoutingData,
  langKey: string | null,
): Candidate[] {
  switch (target.kind) {
    case "ai":
      return [{ kind: "ai", stage }];
    case "voicemail":
      return [{ kind: "voicemail", stage }];
    case "phone": {
      const phone = toDialableE164(target.phone);
      return phone ? [{ kind: "dial", stage, phone, memberId: null, departmentId: null }] : [];
    }
    case "member": {
      const m = data.members.find((x) => x.id === target.memberId);
      const phone = m ? toDialableE164(m.phone) : null;
      return m && phone ? [{ kind: "dial", stage, phone, memberId: m.id, departmentId: null }] : [];
    }
    case "department": {
      const d = config.departments.find((x) => x.id === target.departmentId);
      if (!d) return [];
      const seen = new Set<string>();
      const people: { m: RoutingMember; phone: string; affine: boolean }[] = [];
      for (const id of d.memberIds) {
        if (seen.has(id)) continue;
        seen.add(id);
        const m = data.members.find((x) => x.id === id);
        const phone = m ? toDialableE164(m.phone) : null;
        if (!m || !phone) continue;
        people.push({ m, phone, affine: langKey !== null && m.languages.some((l) => languageKey(l) === langKey) });
      }
      // Language affinity only re-orders; it never excludes a reachable colleague. Array.sort is stable.
      const ordered = [...people].sort((a, b) => Number(b.affine) - Number(a.affine));
      return ordered.map((p) => ({ kind: "dial" as const, stage, phone: p.phone, memberId: p.m.id, departmentId: d.id }));
    }
  }
}

function resolveDepartmentHint(config: CallRoutingConfig, hint: string | null): string | null {
  if (!hint) return null;
  const h = clean(hint, 80);
  if (!h) return null;
  const byId = config.departments.find((d) => d.id === h);
  if (byId) return byId.id;
  const key = h.toLowerCase();
  const byName = config.departments.filter((d) => nameKey(d.name) === key);
  return byName.length === 1 ? byName[0].id : null;
}

function sameTarget(a: RoutingTarget, b: RoutingTarget): boolean {
  return a.kind === b.kind && a.memberId === b.memberId && a.departmentId === b.departmentId && a.phone === b.phone;
}

// ---------------------------------------------------------------------------------------------
// Decision
// ---------------------------------------------------------------------------------------------

export function decideRoute(config: CallRoutingConfig, data: RoutingData, facts: LiveFacts): RoutingDecision {
  const at = wallClockNow(config.timezone, facts.now);
  const hoursState = isOpenAt(data.businessHours, at);
  const holiday = data.holidayDates.includes(at.date);
  const langKey = languageKey(facts.language);
  const departmentId = resolveDepartmentHint(config, facts.departmentHint);

  const trace: TraceStep[] = [];
  let matched: RoutingRule | null = null;
  for (const rule of config.rules) {
    if (matched) {
      trace.push({ ruleId: rule.id, kind: rule.kind, status: "skipped" });
      continue;
    }
    if (!rule.enabled) {
      trace.push({ ruleId: rule.id, kind: rule.kind, status: "disabled" });
      continue;
    }
    let ok = false;
    switch (rule.kind) {
      case "emergency":
        ok = facts.emergency;
        break;
      case "holiday":
        ok = holiday;
        break;
      case "hours": {
        const currentlyOpen = hoursState.open && !holiday;
        ok = rule.hoursState === "open" ? currentlyOpen : !currentlyOpen;
        break;
      }
      case "language":
        ok = langKey !== null && rule.languages.some((l) => languageKey(l) === langKey);
        break;
      case "department":
        ok = !!rule.departmentId && rule.departmentId === departmentId;
        break;
    }
    trace.push({ ruleId: rule.id, kind: rule.kind, status: ok ? "matched" : "not_matched" });
    if (ok) matched = rule;
  }

  const stages: { target: RoutingTarget; stage: Stage }[] = [];
  if (matched) {
    stages.push({ target: matched.target, stage: "rule" });
    if (matched.overflow) stages.push({ target: matched.overflow, stage: "overflow" });
  }
  const last = stages[stages.length - 1];
  if (!last || !sameTarget(last.target, config.fallback)) stages.push({ target: config.fallback, stage: "fallback" });

  const chain: Candidate[] = [];
  for (const s of stages) {
    for (const c of resolveStage(s.target, s.stage, config, data, langKey)) {
      if (chain.length < MAX_CHAIN) chain.push(c);
    }
  }
  const tail = chain[chain.length - 1];
  if (!tail || (tail.kind !== "ai" && tail.kind !== "voicemail")) chain.push({ kind: "voicemail", stage: "voicemail" });

  return {
    matchedRuleId: matched?.id ?? null,
    matchedRuleKind: matched?.kind ?? null,
    languageKey: langKey,
    departmentId,
    chosen: chain[0],
    chain,
    trace,
  };
}

// ---------------------------------------------------------------------------------------------
// Combination with the legacy transfer chain (emergency target -> human-request target -> forwarding number)
// ---------------------------------------------------------------------------------------------

export type LiveMode = "off" | "shadow" | "enforce";

export interface LegacyContext {
  /** Number the existing code would dial (already E.164-validated by the caller), or null. */
  legacyNumber: string | null;
  emergency: boolean;
  humanRequested: boolean;
  /** True when the legacy chain has a dedicated emergency target (on-call schedule or an emergency escalation rule). */
  legacyEmergencyTarget: boolean;
}

export type Resolution =
  | { source: "legacy"; number: string | null; reason: "mode_off" | "shadow" | "legacy_emergency_target_wins" | "emergency_needs_emergency_rule" | "no_human_target_for_urgent_call" }
  | { source: "config"; number: string }
  | { source: "config_no_transfer"; kind: "ai" | "voicemail" };

/**
 * Never makes an urgent call worse than today:
 *  - shadow/off: the legacy destination is always used;
 *  - an emergency call keeps the existing on-call / emergency escalation target when one is configured (a real
 *    schedule outranks a static flow target), and otherwise follows the config only through a matched EMERGENCY rule;
 *  - an emergency or explicit human request is never answered with "no transfer"; it falls back to legacy.
 */
export function resolveWithLegacy(mode: LiveMode, decision: RoutingDecision, legacy: LegacyContext): Resolution {
  if (mode === "off") return { source: "legacy", number: legacy.legacyNumber, reason: "mode_off" };
  if (mode === "shadow") return { source: "legacy", number: legacy.legacyNumber, reason: "shadow" };

  const urgent = legacy.emergency || legacy.humanRequested;
  if (legacy.emergency && legacy.legacyEmergencyTarget) {
    return { source: "legacy", number: legacy.legacyNumber, reason: "legacy_emergency_target_wins" };
  }
  if (legacy.emergency && decision.matchedRuleKind !== "emergency") {
    return { source: "legacy", number: legacy.legacyNumber, reason: "emergency_needs_emergency_rule" };
  }
  const chosen = decision.chosen;
  if (chosen.kind === "dial") return { source: "config", number: chosen.phone };
  if (urgent) return { source: "legacy", number: legacy.legacyNumber, reason: "no_human_target_for_urgent_call" };
  return { source: "config_no_transfer", kind: chosen.kind };
}
