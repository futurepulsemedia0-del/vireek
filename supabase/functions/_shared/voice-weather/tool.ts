// supabase/functions/_shared/voice-weather/tool.ts
//
// The two entry points vapi-webhook calls. Kept out of the webhook so the logic is unit-tested and the webhook
// edit stays small.
//
//   voiceCheckWeather     -> the check_weather tool: structured lookup, spoken answer, remembers the temperature
//                            for the rest of the call. Never throws, never logs the caller's words.
//   outdoorTempForRules   -> the value to pass as classifyUrgency({ outdoorTempF }); null unless the rollout mode is "on".

import { lookupWeather, speakWeather, type WeatherDeps } from "./weather.ts";
import { outdoorTempMode, rememberCallTemp, resolveOutdoorTempF, tenantWeatherZip, type AdminLike } from "./outdoorTemp.ts";

export type LogFn = (event: string, data: Record<string, unknown>) => void;

export interface WeatherToolCtx {
  admin: AdminLike;
  tenantId: string;
  callId?: string | null;
  log: LogFn;
  /** Opt-in only; see the licence note in weather.ts. */
  allowOpenMeteo?: boolean;
}

export async function voiceCheckWeather(ctx: WeatherToolCtx, args: Record<string, unknown>, deps: WeatherDeps = {}): Promise<string> {
  const t0 = (deps.now ?? Date.now)();
  try {
    const location = typeof args?.location === "string" ? args.location.trim().slice(0, 120) : "";
    const fallbackZip = location === "" ? await tenantWeatherZip(ctx.admin, ctx.tenantId, t0) : null;
    const r = await lookupWeather(location, { fallbackZip, allowOpenMeteo: ctx.allowOpenMeteo === true }, deps);
    if (r.ok) rememberCallTemp(ctx.callId, r.weather.tempF, t0);
    ctx.log("check_weather", {
      ok: r.ok,
      ...(r.ok ? { cached: r.cached, source: r.weather.source, alerts: r.weather.alerts.length } : { error: r.error }),
      ms: Math.max(0, (deps.now ?? Date.now)() - t0),
    });
    return speakWeather(r);
  } catch {
    ctx.log("check_weather", { ok: false, error: "internal" });
    return speakWeather({ ok: false, error: "upstream_failed" });
  }
}

/**
 * `modeRaw` is Deno.env.get("VOICE_WEATHER_URGENCY").
 *   off    : nothing happens.
 *   shadow : (default) the lookup runs in the background and is logged, the caller is NOT delayed and the value is NOT
 *            used, so behaviour is unchanged. The log line can be lost if the isolate is recycled first.
 *   on     : the temperature (bounded by a 1.5 s deadline) is returned for classifyUrgency({ outdoorTempF }).
 */
export async function outdoorTempForRules(
  ctx: Pick<WeatherToolCtx, "admin" | "tenantId" | "callId" | "log">,
  text: string,
  modeRaw: string | undefined | null,
  deps: WeatherDeps = {},
): Promise<number | null> {
  const mode = outdoorTempMode(modeRaw);
  if (mode === "off") return null;
  const run = async (): Promise<number | null> => {
    const r = await resolveOutdoorTempF({ admin: ctx.admin, tenantId: ctx.tenantId, callId: ctx.callId, text, mode }, deps);
    if (!r) return null;
    ctx.log("outdoor_temp_for_rules", { mode, origin: r.origin, temp_f: Math.round(r.tempF), applied: mode === "on" });
    return mode === "on" ? r.tempF : null;
  };
  if (mode === "shadow") {
    void run().catch(() => undefined);
    return null;
  }
  return await run();
}
