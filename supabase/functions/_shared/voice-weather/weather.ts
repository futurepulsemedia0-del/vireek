// supabase/functions/_shared/voice-weather/weather.ts
//
// Weather lookup for the voice agent's check_weather tool and for the deterministic emergency rules.
// Pure module: no Supabase, no env reads, no console. `fetchImpl`, `now` and the cache are injectable so
// tests never touch the network.
//
// Sources (same free, keyless providers the repo already uses in weather-surge-check and src/lib/safety/heatWeather.ts):
//   ZIP -> lat/lon : api.zippopotam.us
//   conditions     : api.weather.gov (points -> forecastHourly) and alerts/active?point=
// Optional, OFF by default: Open-Meteo for non-ZIP / non-US places (opts.allowOpenMeteo). The repo's own
// data_sources registry flags Open-Meteo's free tier as non-commercial [VERIFY], so it is never used unless a caller opts in.
//
// The NWS hourly value is a FORECAST for the current hour, not a station observation; speak() says "forecast".

import { fetchWithRetry } from "../http/retry.ts";

export type FetchImpl = typeof fetch;

export interface WeatherAlert { event: string; severity: "extreme" | "severe" | "moderate" | "minor" | "unknown" }

export interface WeatherSnapshot {
  tempF: number;
  windMph: number | null;
  rhPct: number | null;
  precipChancePct: number | null;
  shortForecast: string | null;
  alerts: WeatherAlert[];
  /** City/state label from the geocoder; never the caller's raw words. */
  place: string;
  source: "nws" | "open-meteo";
  observedAtMs: number;
}

export type WeatherError = "no_location" | "bad_zip" | "geocode_failed" | "not_found" | "unsupported_region" | "upstream_failed" | "timeout";
export type WeatherResult = { ok: true; weather: WeatherSnapshot; cached: boolean } | { ok: false; error: WeatherError };

export interface WeatherDeps {
  fetchImpl?: FetchImpl;
  now?: () => number;
  /** Shared across calls inside one isolate unless a test passes its own. */
  cache?: Map<string, { at: number; value: WeatherSnapshot }>;
  sleep?: (ms: number) => Promise<void>;
}

export interface WeatherOptions {
  /** Fallback ZIP (the tenant's weather_zip_code) when the caller gave none. */
  fallbackZip?: string | null;
  allowOpenMeteo?: boolean;
  /** Hard ceiling for the whole lookup (voice latency budget). */
  deadlineMs?: number;
}

export const CACHE_TTL_MS = 10 * 60_000;
export const CACHE_MAX = 200;
const PER_REQUEST_TIMEOUT_MS = 1800;
const DEFAULT_DEADLINE_MS = 4000;
const USER_AGENT = "Vireek Voice (voice-weather, support@vireek.com)";
const sharedCache = new Map<string, { at: number; value: WeatherSnapshot }>();

/** First 5-digit US ZIP in free text ("Austin TX 78701", "78701-1234"), or null. */
export function extractZip(text: string): string | null {
  const m = /(?:^|[^0-9])([0-9]{5})(?:-[0-9]{4})?(?![0-9])/.exec(text);
  return m ? m[1] : null;
}

function num(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
}

/** Model/provider text is untrusted: strip control chars, collapse whitespace, cap length. */
export function cleanText(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  const s = v.replace(/[\u0000-\u001f\u007f-\u009f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
  return s === "" ? null : s;
}

function severityOf(v: unknown): WeatherAlert["severity"] {
  const s = typeof v === "string" ? v.toLowerCase() : "";
  return s === "extreme" || s === "severe" || s === "moderate" || s === "minor" ? s : "unknown";
}

const SEVERITY_RANK: Record<WeatherAlert["severity"], number> = { extreme: 0, severe: 1, moderate: 2, minor: 3, unknown: 4 };

/** NWS windSpeed is a string such as "5 mph" or "5 to 10 mph"; returns the upper bound. */
export function parseWindMph(v: unknown): number | null {
  if (typeof v !== "string") return null;
  const nums = v.match(/[0-9]+(?:\.[0-9]+)?/g);
  if (!nums) return null;
  const max = Math.max(...nums.map(Number));
  return Number.isFinite(max) ? Math.round(max) : null;
}

class Deadline {
  constructor(private readonly end: number, private readonly now: () => number) {}
  left(): number { return this.end - this.now(); }
}

async function getJson(url: string, deadline: Deadline, deps: Required<Pick<WeatherDeps, "fetchImpl" | "sleep">>, headers: Record<string, string> = {}): Promise<unknown> {
  const left = deadline.left();
  if (left <= 150) throw Object.assign(new Error("deadline"), { name: "TimeoutError" });
  const res = await fetchWithRetry(
    url,
    { headers },
    { maxAttempts: 2, baseDelayMs: 120, maxDelayMs: 300, timeoutMs: Math.min(PER_REQUEST_TIMEOUT_MS, left) },
    { fetchImpl: deps.fetchImpl, sleep: deps.sleep },
  );
  if (!res.ok) { await res.body?.cancel().catch(() => undefined); throw new Error(`http_${res.status}`); }
  return await res.json();
}

const isTimeout = (e: unknown) => e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");

interface Point { lat: number; lon: number; place: string }

async function geocodeZip(zip: string, d: Deadline, deps: Required<Pick<WeatherDeps, "fetchImpl" | "sleep">>): Promise<Point | "not_found"> {
  let g: { places?: Array<Record<string, unknown>> };
  try {
    g = (await getJson(`https://api.zippopotam.us/us/${encodeURIComponent(zip)}`, d, deps)) as typeof g;
  } catch (e) {
    if (e instanceof Error && e.message === "http_404") return "not_found"; // Zippopotam answers 404 for an unknown ZIP
    throw e;
  }
  const p = g.places?.[0];
  const lat = num(p?.latitude), lon = num(p?.longitude);
  if (!p || lat === null || lon === null) return "not_found";
  const name = cleanText(p["place name"], 60);
  const state = cleanText(p["state abbreviation"], 4);
  return { lat, lon, place: [name, state].filter(Boolean).join(", ") || zip };
}

async function nwsSnapshot(pt: Point, d: Deadline, deps: Required<Pick<WeatherDeps, "fetchImpl" | "sleep" >>, nowMs: number): Promise<WeatherSnapshot> {
  const headers = { "User-Agent": USER_AGENT, Accept: "application/geo+json" };
  const lat = pt.lat.toFixed(4), lon = pt.lon.toFixed(4);
  const points = (await getJson(`https://api.weather.gov/points/${lat},${lon}`, d, deps, headers)) as { properties?: { forecastHourly?: unknown } };
  const hourlyUrl = points.properties?.forecastHourly;
  // The URL comes from a response body: only follow it if it stays on api.weather.gov.
  if (typeof hourlyUrl !== "string" || !/^https:\/\/api\.weather\.gov\//.test(hourlyUrl)) throw new Error("points_shape");

  const [forecast, alertsRaw] = await Promise.all([
    getJson(hourlyUrl, d, deps, headers),
    // Alerts are an enhancement: their failure must not fail the lookup.
    getJson(`https://api.weather.gov/alerts/active?point=${lat},${lon}`, d, deps, headers).catch(() => null),
  ]);
  const periods = ((forecast as { properties?: { periods?: Array<Record<string, unknown>> } }).properties?.periods ?? []);
  const cur = periods.find((p) => {
    const s = typeof p.startTime === "string" ? Date.parse(p.startTime) : NaN;
    const e = typeof p.endTime === "string" ? Date.parse(p.endTime) : NaN;
    return Number.isFinite(s) && Number.isFinite(e) && s <= nowMs && nowMs < e;
  }) ?? periods[0];
  const raw = num(cur?.temperature);
  if (!cur || raw === null) throw new Error("forecast_shape");
  const tempF = cur.temperatureUnit === "C" ? raw * 1.8 + 32 : raw;
  // Reject physically impossible values from a corrupt upstream rather than feed them to safety rules.
  if (tempF < -80 || tempF > 150) throw new Error("temp_out_of_range");

  const features = ((alertsRaw as { features?: Array<{ properties?: Record<string, unknown> }> } | null)?.features ?? []);
  const seen = new Set<string>();
  const alerts: WeatherAlert[] = [];
  for (const f of features) {
    const event = cleanText(f.properties?.event, 80);
    if (!event || seen.has(event)) continue;
    seen.add(event);
    alerts.push({ event, severity: severityOf(f.properties?.severity) });
  }
  alerts.sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]);

  const pop = (cur.probabilityOfPrecipitation as { value?: unknown } | undefined)?.value;
  const rh = (cur.relativeHumidity as { value?: unknown } | undefined)?.value;
  return {
    tempF,
    windMph: parseWindMph(cur.windSpeed),
    rhPct: num(rh),
    precipChancePct: num(pop),
    shortForecast: cleanText(cur.shortForecast, 80),
    alerts: alerts.slice(0, 3),
    place: pt.place,
    source: "nws",
    observedAtMs: nowMs,
  };
}

async function openMeteoSnapshot(query: string, d: Deadline, deps: Required<Pick<WeatherDeps, "fetchImpl" | "sleep">>, nowMs: number): Promise<WeatherSnapshot | "not_found"> {
  const geo = (await getJson(`https://geocoding-api.open-meteo.com/v1/search?count=1&language=en&format=json&name=${encodeURIComponent(query)}`, d, deps)) as { results?: Array<Record<string, unknown>> };
  const p = geo.results?.[0];
  const lat = num(p?.latitude), lon = num(p?.longitude);
  if (!p || lat === null || lon === null) return "not_found";
  const f = (await getJson(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,wind_speed_10m&temperature_unit=fahrenheit&wind_speed_unit=mph`, d, deps)) as { current?: Record<string, unknown> };
  const t = num(f.current?.temperature_2m);
  if (t === null || t < -80 || t > 150) throw new Error("forecast_shape");
  const place = [cleanText(p.name, 60), cleanText(p.admin1, 40)].filter(Boolean).join(", ") || "that location";
  const w = num(f.current?.wind_speed_10m);
  return { tempF: t, windMph: w === null ? null : Math.round(w), rhPct: null, precipChancePct: null, shortForecast: null, alerts: [], place, source: "open-meteo", observedAtMs: nowMs };
}

function remember(cache: NonNullable<WeatherDeps["cache"]>, key: string, value: WeatherSnapshot, at: number): void {
  if (cache.size >= CACHE_MAX) {
    for (const [k, v] of cache) if (at - v.at > CACHE_TTL_MS) cache.delete(k);
    while (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value as string);
  }
  cache.set(key, { at, value });
}

/** Never throws. `location` is the caller's words (already length-capped by toolPolicy). */
export async function lookupWeather(location: string, opts: WeatherOptions = {}, deps: WeatherDeps = {}): Promise<WeatherResult> {
  const now = deps.now ?? Date.now;
  const cache = deps.cache ?? sharedCache;
  const resolved = {
    fetchImpl: deps.fetchImpl ?? fetch,
    sleep: deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms))),
  };
  const startMs = now();
  const deadline = new Deadline(startMs + (opts.deadlineMs ?? DEFAULT_DEADLINE_MS), now);
  const text = typeof location === "string" ? location.trim() : "";
  // The tenant fallback applies only when the caller named no place at all: "weather in Austin" must never be
  // answered with the business's own area.
  const zip = extractZip(text) ?? (text === "" && opts.fallbackZip && /^[0-9]{5}$/.test(opts.fallbackZip) ? opts.fallbackZip : null);

  try {
    if (zip) {
      const key = `zip:${zip}`;
      const hit = cache.get(key);
      if (hit && startMs - hit.at < CACHE_TTL_MS) return { ok: true, weather: hit.value, cached: true };
      const pt = await geocodeZip(zip, deadline, resolved);
      if (pt === "not_found") return { ok: false, error: "bad_zip" };
      const weather = await nwsSnapshot(pt, deadline, resolved, startMs);
      remember(cache, key, weather, startMs);
      return { ok: true, weather, cached: false };
    }
    if (text === "") return { ok: false, error: "no_location" };
    if (!opts.allowOpenMeteo) return { ok: false, error: "unsupported_region" };
    const key = `name:${text.toLowerCase().slice(0, 120)}`;
    const hit = cache.get(key);
    if (hit && startMs - hit.at < CACHE_TTL_MS) return { ok: true, weather: hit.value, cached: true };
    const snap = await openMeteoSnapshot(text, deadline, resolved, startMs);
    if (snap === "not_found") return { ok: false, error: "not_found" };
    remember(cache, key, snap, startMs);
    return { ok: true, weather: snap, cached: false };
  } catch (e) {
    return { ok: false, error: isTimeout(e) ? "timeout" : "upstream_failed" };
  }
}

/** Spoken answer for the model. Plain English: the model re-voices it in the caller's language. */
export function speakWeather(r: WeatherResult): string {
  if (!r.ok) {
    switch (r.error) {
      case "no_location":
      case "unsupported_region":
        return "I need a 5-digit ZIP code to check the weather. Ask the caller for it.";
      case "bad_zip":
      case "not_found":
      case "geocode_failed":
        return "I couldn't find that location. Ask the caller to repeat the ZIP code.";
      default:
        return "I couldn't reach the weather service right now — I'll continue without that information.";
    }
  }
  const w = r.weather;
  const parts = [`Forecast for the current hour near ${w.place}: ${Math.round(w.tempF)}°F`];
  if (w.shortForecast) parts[0] += `, ${w.shortForecast.toLowerCase()}`;
  const extra: string[] = [];
  if (w.windMph !== null) extra.push(`wind up to ${w.windMph} mph`);
  if (w.precipChancePct !== null && w.precipChancePct > 0) extra.push(`${Math.round(w.precipChancePct)}% chance of precipitation`);
  let s = `${parts[0]}${extra.length ? `, ${extra.join(", ")}` : ""}.`;
  if (w.alerts.length) s += ` Active weather alerts: ${w.alerts.map((a) => a.event).join("; ")}.`;
  return s;
}
