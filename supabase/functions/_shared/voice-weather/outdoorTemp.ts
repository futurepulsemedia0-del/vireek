// supabase/functions/_shared/voice-weather/outdoorTemp.ts
//
// Feeds the outdoor temperature into the deterministic emergency rules (classifyUrgency({ outdoorTempF })).
// Before this module nothing in vapi-webhook ever set outdoorTempF, so "furnace not working" at 20°F was
// only an emergency if the caller happened to say it was cold.
//
// Order of evidence: (1) a check_weather reading made earlier in THIS call (best effort: per-isolate memory),
// (2) the tenant's business_profile.weather_zip_code. Never the caller's words, never a network call unless the
// text is temperature-relevant, and never an exception.
//
// Rollout: VOICE_WEATHER_URGENCY = "off" | "shadow" (default) | "on". In shadow the temperature is computed and
// logged by the caller but NOT passed to the rules, so behaviour is unchanged until it is switched on.

import { lookupWeather, type WeatherDeps } from "./weather.ts";

export type OutdoorTempMode = "off" | "shadow" | "on";
export type AdminLike = { from: (table: string) => any }; // deno-lint-ignore no-explicit-any

export function outdoorTempMode(raw: string | undefined | null): OutdoorTempMode {
  const v = (raw ?? "").trim().toLowerCase();
  return v === "off" || v === "on" ? v : "shadow";
}

const TEMP_RELEVANT = /\b(?:heat(?:ing|er)?|furnace|boiler|no heat|a\/?c|air ?con(?:ditioner|ditioning)?|cool(?:ing)?|hvac|thermostat|freez(?:e|ing)|frozen|pipes?|hot|cold|calefaccion|calefacci[oó]n|aire|frio|fr[ií]o|calor)\b/i;

/** Cheap gate so ordinary tool calls (booking, price lookup, ...) never trigger a weather fetch. */
export function needsOutdoorTemp(text: string): boolean {
  return typeof text === "string" && text.length > 0 && TEMP_RELEVANT.test(text);
}

// ---- per-call memory (check_weather -> later tool calls in the same call) ----
const CALL_TTL_MS = 60 * 60_000;
const CALL_MAX = 500;
const callTemps = new Map<string, { tempF: number; at: number }>();

export function rememberCallTemp(callId: string | null | undefined, tempF: number, nowMs: number = Date.now(), store = callTemps): void {
  if (!callId || !Number.isFinite(tempF)) return;
  if (store.size >= CALL_MAX) store.delete(store.keys().next().value as string);
  store.set(callId, { tempF, at: nowMs });
}

export function recallCallTemp(callId: string | null | undefined, nowMs: number = Date.now(), store = callTemps): number | null {
  if (!callId) return null;
  const v = store.get(callId);
  if (!v) return null;
  if (nowMs - v.at > CALL_TTL_MS) { store.delete(callId); return null; }
  return v.tempF;
}

// ---- tenant ZIP (cached so a busy call does not query business_profile on every tool call) ----
const ZIP_TTL_MS = 10 * 60_000;
const ZIP_MAX = 500;
const tenantZips = new Map<string, { zip: string | null; at: number }>();

export async function tenantWeatherZip(admin: AdminLike, tenantId: string, nowMs: number = Date.now(), store = tenantZips): Promise<string | null> {
  const hit = store.get(tenantId);
  if (hit && nowMs - hit.at < ZIP_TTL_MS) return hit.zip;
  let zip: string | null = null;
  try {
    const { data } = await admin.from("business_profile").select("weather_zip_code").eq("user_id", tenantId).maybeSingle();
    const z = typeof data?.weather_zip_code === "string" ? data.weather_zip_code.trim() : "";
    zip = /^[0-9]{5}$/.test(z) ? z : null;
  } catch { zip = null; }
  if (store.size >= ZIP_MAX) store.delete(store.keys().next().value as string);
  store.set(tenantId, { zip, at: nowMs });
  return zip;
}

export interface OutdoorTempInput { admin: AdminLike; tenantId: string; callId?: string | null; text: string; mode: OutdoorTempMode }
export interface OutdoorTempResult { tempF: number; origin: "call" | "tenant_zip" }

/** Never throws; returns null when mode is off, the text is not temperature-relevant, or no evidence is available. */
export async function resolveOutdoorTempF(input: OutdoorTempInput, deps: WeatherDeps = {}): Promise<OutdoorTempResult | null> {
  try {
    if (input.mode === "off" || !needsOutdoorTemp(input.text)) return null;
    const now = deps.now ?? Date.now;
    const fromCall = recallCallTemp(input.callId, now());
    if (fromCall !== null) return { tempF: fromCall, origin: "call" };
    const zip = await tenantWeatherZip(input.admin, input.tenantId, now());
    if (!zip) return null;
    const r = await lookupWeather(zip, { deadlineMs: 1500 }, deps);
    return r.ok ? { tempF: r.weather.tempF, origin: "tenant_zip" } : null;
  } catch {
    return null;
  }
}
