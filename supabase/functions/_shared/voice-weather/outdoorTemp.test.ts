import { describe, expect, it } from "vitest";
import { needsOutdoorTemp, outdoorTempMode, recallCallTemp, rememberCallTemp, resolveOutdoorTempF, tenantWeatherZip, type AdminLike } from "./outdoorTemp.ts";
import { classifyUrgency } from "../vertical-ai/emergencyRules.ts";

const NOW = Date.parse("2027-01-15T12:30:00Z");
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s });
const hourly = (t: number) => ({ properties: { periods: [{ startTime: "2027-01-15T12:00:00Z", endTime: "2027-01-15T13:00:00Z", temperature: t, temperatureUnit: "F" }] } });

function weatherFetch(tempF: number) {
  const calls: string[] = [];
  const fetchImpl = (async (u: string | URL | Request) => {
    const url = String(u);
    calls.push(url);
    if (url.includes("zippopotam")) return json({ places: [{ "place name": "Duluth", "state abbreviation": "MN", latitude: "46.78", longitude: "-92.10" }] });
    if (url.includes("/points/")) return json({ properties: { forecastHourly: "https://api.weather.gov/gridpoints/DLH/1,1/forecast/hourly" } });
    if (url.includes("forecast/hourly")) return json(hourly(tempF));
    return json({ features: [] });
  }) as typeof fetch;
  return { fetchImpl, calls };
}

function admin(zip: unknown, opts: { throws?: boolean } = {}) {
  const counter = { n: 0 };
  const a: AdminLike = {
    from: (table: string) => {
      expect(table).toBe("business_profile");
      counter.n++;
      return { select: () => ({ eq: () => ({ maybeSingle: async () => { if (opts.throws) throw new Error("db down"); return { data: { weather_zip_code: zip } }; } }) }) };
    },
  };
  return { a, counter };
}
const wdeps = (fetchImpl: typeof fetch) => ({ fetchImpl, now: () => NOW, cache: new Map(), sleep: async () => undefined });

describe("mode and gate", () => {
  it("defaults to shadow and only accepts off/on explicitly", () => {
    expect(outdoorTempMode(undefined)).toBe("shadow");
    expect(outdoorTempMode("ON")).toBe("on");
    expect(outdoorTempMode(" off ")).toBe("off");
    expect(outdoorTempMode("yes")).toBe("shadow");
  });
  it("only temperature-relevant text triggers a lookup", () => {
    expect(needsOutdoorTemp("my furnace is not working")).toBe(true);
    expect(needsOutdoorTemp("la calefacción no funciona")).toBe(true);
    expect(needsOutdoorTemp("what is the price of a drain cleaning")).toBe(false);
    expect(needsOutdoorTemp("")).toBe(false);
  });
});

describe("call memory", () => {
  it("expires after an hour and ignores bad input", () => {
    const store = new Map();
    rememberCallTemp("c1", 20, NOW, store);
    rememberCallTemp(null, 20, NOW, store);
    rememberCallTemp("c2", Number.NaN, NOW, store);
    expect(recallCallTemp("c1", NOW + 1000, store)).toBe(20);
    expect(recallCallTemp("c2", NOW, store)).toBeNull();
    expect(recallCallTemp("c1", NOW + 61 * 60_000, store)).toBeNull();
  });
});

describe("tenantWeatherZip", () => {
  it("caches per tenant and rejects malformed ZIPs", async () => {
    const { a, counter } = admin("55802");
    const store = new Map();
    expect(await tenantWeatherZip(a, "t1", NOW, store)).toBe("55802");
    expect(await tenantWeatherZip(a, "t1", NOW + 1000, store)).toBe("55802");
    expect(counter.n).toBe(1);
    expect(await tenantWeatherZip(admin("5580; x").a, "t2", NOW, store)).toBeNull();
  });
  it("returns null on a database error", async () => {
    expect(await tenantWeatherZip(admin("55802", { throws: true }).a, "t3", NOW, new Map())).toBeNull();
  });
});

describe("resolveOutdoorTempF", () => {
  it("does nothing (no DB, no network) when off or when the text is not temperature-related", async () => {
    const { fetchImpl, calls } = weatherFetch(10);
    const { a, counter } = admin("55802");
    expect(await resolveOutdoorTempF({ admin: a, tenantId: "t-a", text: "furnace out", mode: "off" }, wdeps(fetchImpl))).toBeNull();
    expect(await resolveOutdoorTempF({ admin: a, tenantId: "t-a", text: "book me for tuesday", mode: "on" }, wdeps(fetchImpl))).toBeNull();
    expect(calls).toHaveLength(0);
    expect(counter.n).toBe(0);
  });
  it("prefers the reading made earlier in the same call", async () => {
    const { fetchImpl, calls } = weatherFetch(10);
    rememberCallTemp("call-x", 25, NOW);
    const r = await resolveOutdoorTempF({ admin: admin("55802").a, tenantId: "t-b", callId: "call-x", text: "no heat", mode: "on" }, wdeps(fetchImpl));
    expect(r).toEqual({ tempF: 25, origin: "call" });
    expect(calls).toHaveLength(0);
  });
  it("falls back to the tenant ZIP", async () => {
    const { fetchImpl } = weatherFetch(18);
    const r = await resolveOutdoorTempF({ admin: admin("55802").a, tenantId: "t-c", callId: "none", text: "no heat", mode: "shadow" }, wdeps(fetchImpl));
    expect(r).toEqual({ tempF: 18, origin: "tenant_zip" });
  });
  it("returns null with no ZIP, on upstream failure, and when the DB throws", async () => {
    const ok = weatherFetch(18).fetchImpl;
    expect(await resolveOutdoorTempF({ admin: admin(null).a, tenantId: "t-d", text: "no heat", mode: "on" }, wdeps(ok))).toBeNull();
    const down = (async () => json({}, 500)) as typeof fetch;
    expect(await resolveOutdoorTempF({ admin: admin("55802").a, tenantId: "t-e", text: "no heat", mode: "on" }, wdeps(down))).toBeNull();
    expect(await resolveOutdoorTempF({ admin: admin("55802", { throws: true }).a, tenantId: "t-f", text: "no heat", mode: "on" }, wdeps(ok))).toBeNull();
  });
});

describe("integration with the deterministic emergency rules", () => {
  it("a 20°F reading turns 'furnace not working' into an emergency; 60°F does not", () => {
    expect(classifyUrgency({ text: "furnace is not working", outdoorTempF: 20 }).urgency).toBe("emergency");
    expect(classifyUrgency({ text: "furnace is not working", outdoorTempF: 60 }).urgency).toBe("urgent");
    expect(classifyUrgency({ text: "furnace is not working", outdoorTempF: null }).urgency).toBe("urgent");
  });
});
