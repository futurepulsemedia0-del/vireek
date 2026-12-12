import { describe, expect, it } from "vitest";
import { outdoorTempForRules, voiceCheckWeather } from "./tool.ts";
import { recallCallTemp, type AdminLike } from "./outdoorTemp.ts";

const NOW = Date.parse("2027-01-15T12:30:00Z");
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s });
function mkFetch(tempF: number) {
  const calls: string[] = [];
  const fetchImpl = (async (u: string | URL | Request) => {
    const url = String(u);
    calls.push(url);
    if (url.includes("zippopotam")) return json({ places: [{ "place name": "Duluth", "state abbreviation": "MN", latitude: "46.78", longitude: "-92.10" }] });
    if (url.includes("/points/")) return json({ properties: { forecastHourly: "https://api.weather.gov/gridpoints/DLH/1,1/forecast/hourly" } });
    if (url.includes("forecast/hourly")) return json({ properties: { periods: [{ startTime: "2027-01-15T12:00:00Z", endTime: "2027-01-15T13:00:00Z", temperature: tempF, temperatureUnit: "F", shortForecast: "Clear" }] } });
    return json({ features: [] });
  }) as typeof fetch;
  return { fetchImpl, calls };
}
const mkDeps = (fetchImpl: typeof fetch) => ({ fetchImpl, now: () => NOW, cache: new Map(), sleep: async () => undefined });
const mkAdmin = (zip: string | null): AdminLike => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { weather_zip_code: zip } }) }) }) }) });
function mkLog() { const lines: Array<[string, Record<string, unknown>]> = []; return { lines, log: (e: string, d: Record<string, unknown>) => lines.push([e, d]) }; }

describe("voiceCheckWeather", () => {
  it("answers, remembers the temperature for the call, and logs without the caller's words", async () => {
    const { fetchImpl } = mkFetch(21);
    const { lines, log } = mkLog();
    const out = await voiceCheckWeather({ admin: mkAdmin(null), tenantId: "t1", callId: "call-tool-1", log }, { location: "secret street 55802" }, mkDeps(fetchImpl));
    expect(out).toContain("21°F");
    expect(recallCallTemp("call-tool-1", NOW)).toBe(21);
    expect(JSON.stringify(lines)).not.toContain("secret");
    expect(lines[0][0]).toBe("check_weather");
    expect(lines[0][1]).toMatchObject({ ok: true, cached: false, source: "nws" });
  });

  it("uses the tenant ZIP only when the caller named no place", async () => {
    const { fetchImpl, calls } = mkFetch(30);
    const { log } = mkLog();
    const out = await voiceCheckWeather({ admin: mkAdmin("55802"), tenantId: "t2", callId: null, log }, {}, mkDeps(fetchImpl));
    expect(out).toContain("Duluth, MN");
    expect(calls[0]).toContain("/us/55802");
  });

  it("asks for a ZIP when none is available and makes no network call", async () => {
    const { fetchImpl, calls } = mkFetch(30);
    const { log } = mkLog();
    expect(await voiceCheckWeather({ admin: mkAdmin(null), tenantId: "t3", log }, { location: "Austin" }, mkDeps(fetchImpl))).toContain("5-digit ZIP");
    expect(await voiceCheckWeather({ admin: mkAdmin(null), tenantId: "t3", log }, { location: 42 as unknown as string }, mkDeps(fetchImpl))).toContain("5-digit ZIP");
    expect(calls).toHaveLength(0);
  });

  it("degrades to the safe sentence when the provider fails", async () => {
    const down = (async () => json({}, 500)) as typeof fetch;
    const { lines, log } = mkLog();
    const out = await voiceCheckWeather({ admin: mkAdmin(null), tenantId: "t4", log }, { location: "55802" }, mkDeps(down));
    expect(out).toContain("continue without");
    expect(lines[0][1]).toMatchObject({ ok: false, error: "upstream_failed" });
  });

  it("never throws, even if the admin client does", async () => {
    const boom: AdminLike = { from: () => { throw new Error("x"); } };
    const { fetchImpl } = mkFetch(30);
    const { log } = mkLog();
    expect(typeof (await voiceCheckWeather({ admin: boom, tenantId: "t5", log }, {}, mkDeps(fetchImpl)))).toBe("string");
  });
});

describe("outdoorTempForRules rollout modes", () => {
  const ctx = (log: ReturnType<typeof mkLog>["log"], tenantId: string) => ({ admin: mkAdmin("55802"), tenantId, callId: null, log });
  it("shadow (default) logs but returns null; on returns the value; off does nothing", async () => {
    const { fetchImpl } = mkFetch(12);
    const a = mkLog();
    expect(await outdoorTempForRules(ctx(a.log, "tr-a"), "furnace not working", undefined, mkDeps(fetchImpl))).toBeNull();
    expect(a.lines).toHaveLength(0); // returned before the background lookup finished: the caller is not delayed
    await new Promise((r) => setTimeout(r, 20));
    expect(a.lines[0]).toEqual(["outdoor_temp_for_rules", { mode: "shadow", origin: "tenant_zip", temp_f: 12, applied: false }]);
    const b = mkLog();
    expect(await outdoorTempForRules(ctx(b.log, "tr-b"), "furnace not working", "on", mkDeps(fetchImpl))).toBe(12);
    expect(b.lines[0][1]).toMatchObject({ applied: true });
    const c = mkLog();
    expect(await outdoorTempForRules(ctx(c.log, "tr-c"), "furnace not working", "off", mkDeps(fetchImpl))).toBeNull();
    expect(c.lines).toHaveLength(0);
  });
});
