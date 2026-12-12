import { describe, expect, it } from "vitest";
import { hasExplicitOffset, hasTimeOfDay, parseIsoWallClock } from "./datetimeOffset.ts";
import { bookedMessage, findVoiceBookedJob, formatBookedTime, loadTenantTimezone, localDayBoundsUtc, parseCallerDatetime, recoverBookedAfterFailure, wallClockToUtc } from "./voiceBookingSupport.ts";

const NY = "America/New_York";
const BERLIN = "Europe/Berlin";
const TEHRAN = "Asia/Tehran";

describe("datetimeOffset", () => {
  it("detects explicit offsets only on ISO date-times", () => {
    for (const s of ["2026-12-10T14:00:00Z", "2026-12-10T14:00:00+01:00", "2026-12-10T14:00-0500", "2026-12-10 14:00:00.123Z", "2026-12-10T14:00:00+01"]) expect(hasExplicitOffset(s), s).toBe(true);
    for (const s of ["2026-12-10T14:00:00", "2026-12-10", "2026-12-10 14:00", "Dec 10 2026 2pm"]) expect(hasExplicitOffset(s), s).toBe(false);
  });
  it("a bare date's day number is not an offset", () => expect(hasExplicitOffset("2026-12-10")).toBe(false));
  it("splits wall clock fields; date-only is not a wall clock", () => {
    expect(parseIsoWallClock("2026-12-10T14:05")).toEqual({ y: 2026, m: 12, d: 10, h: 14, mi: 5, s: 0 });
    expect(parseIsoWallClock("2026-12-10 14:05:09.5")).toEqual({ y: 2026, m: 12, d: 10, h: 14, mi: 5, s: 9 });
    expect(parseIsoWallClock("2026-12-10")).toBeNull();
  });
  it("time of day", () => {
    expect(hasTimeOfDay("December 10 2026 2pm")).toBe(true);
    expect(hasTimeOfDay("December 10 2026")).toBe(false);
  });
});

describe("parseCallerDatetime", () => {
  it("wall clock is read in the business zone (winter, New York = UTC-5)", () => {
    expect(new Date(parseCallerDatetime("2026-12-10T14:00:00", NY)!).toISOString()).toBe("2026-12-10T19:00:00.000Z");
  });
  it("wall clock in summer uses DST offset", () => {
    expect(new Date(parseCallerDatetime("2026-07-10T14:00:00", NY)!).toISOString()).toBe("2026-07-10T18:00:00.000Z");
  });
  it("Berlin and a non-whole-hour zone (Tehran, UTC+3:30, no DST)", () => {
    expect(new Date(parseCallerDatetime("2026-12-10T14:00", BERLIN)!).toISOString()).toBe("2026-12-10T13:00:00.000Z");
    expect(new Date(parseCallerDatetime("2026-12-10T14:00", TEHRAN)!).toISOString()).toBe("2026-12-10T10:30:00.000Z");
  });
  it("an explicit offset wins over the business zone", () => {
    expect(new Date(parseCallerDatetime("2026-12-10T14:00:00+01:00", NY)!).toISOString()).toBe("2026-12-10T13:00:00.000Z");
    expect(new Date(parseCallerDatetime("2026-12-10T14:00:00Z", TEHRAN)!).toISOString()).toBe("2026-12-10T14:00:00.000Z");
  });
  it("rejects bare dates, junk, impossible dates, non-strings and over-long input", () => {
    for (const v of ["2026-12-10", "tomorrow", "", "   ", "2026-02-30T10:00", "2026-13-01T10:00", "2026-12-10T25:00", "2026-12-10T10:60", 42, null, undefined, "2026-12-10T14:00:00" + "x".repeat(40)]) {
      expect(parseCallerDatetime(v, NY), String(v)).toBeNull();
    }
  });
  it("rejects a time skipped by the spring DST jump (02:30 on 2026-03-08 in New York)", () => {
    expect(parseCallerDatetime("2026-03-08T02:30:00", NY)).toBeNull();
    expect(parseCallerDatetime("2026-03-08T03:30:00", NY)).not.toBeNull();
  });
  it("fall-back repeated hour resolves to one deterministic instant", () => {
    const a = parseCallerDatetime("2026-11-01T01:30:00", NY);
    expect(a).not.toBeNull();
    expect(parseCallerDatetime("2026-11-01T01:30:00", NY)).toBe(a);
  });
  it("non-ISO text without a zone is re-read in the business zone; with a zone hint it is kept as parsed", () => {
    const local = parseCallerDatetime("December 10, 2026 2:00 PM", NY)!;
    expect(new Date(local).toISOString()).toBe("2026-12-10T19:00:00.000Z");
    expect(parseCallerDatetime("December 10, 2026 2:00 PM UTC", NY)).toBe(Date.parse("December 10, 2026 2:00 PM UTC"));
    expect(parseCallerDatetime("December 10, 2026", NY)).toBeNull();
  });
  it("invalid zone falls back to UTC rather than throwing", () => {
    expect(new Date(parseCallerDatetime("2026-12-10T14:00", "Not/AZone")!).toISOString()).toBe("2026-12-10T14:00:00.000Z");
  });
});

describe("wallClockToUtc", () => {
  it("leap day only in leap years", () => {
    expect(wallClockToUtc({ y: 2028, m: 2, d: 29, h: 9, mi: 0, s: 0 }, NY)).not.toBeNull();
    expect(wallClockToUtc({ y: 2027, m: 2, d: 29, h: 9, mi: 0, s: 0 }, NY)).toBeNull();
  });
});

describe("localDayBoundsUtc", () => {
  it("a normal New York day is 24h and starts at local midnight", () => {
    const { startMs, endMs } = localDayBoundsUtc(Date.parse("2026-12-10T19:00:00Z"), NY);
    expect(new Date(startMs).toISOString()).toBe("2026-12-10T05:00:00.000Z");
    expect(endMs - startMs).toBe(24 * 3600_000);
  });
  it("23-hour spring-forward day and 25-hour fall-back day", () => {
    const spring = localDayBoundsUtc(Date.parse("2026-03-08T15:00:00Z"), NY);
    expect((spring.endMs - spring.startMs) / 3600_000).toBe(23);
    const fall = localDayBoundsUtc(Date.parse("2026-11-01T15:00:00Z"), NY);
    expect((fall.endMs - fall.startMs) / 3600_000).toBe(25);
  });
  it("an instant late in the local evening belongs to that local day, not the next UTC day", () => {
    const ms = Date.parse("2026-12-11T03:30:00Z"); // 22:30 on Dec 10 in New York
    const { startMs, endMs } = localDayBoundsUtc(ms, NY);
    expect(ms >= startMs && ms < endMs).toBe(true);
    expect(new Date(startMs).toISOString()).toBe("2026-12-10T05:00:00.000Z");
  });
  it("east-of-UTC zone: early local morning is still the local day", () => {
    const ms = Date.parse("2026-12-09T23:30:00Z"); // 00:30 Dec 10 Berlin
    const { startMs } = localDayBoundsUtc(ms, BERLIN);
    expect(new Date(startMs).toISOString()).toBe("2026-12-09T23:00:00.000Z");
  });
});

describe("messages", () => {
  it("formats in the business zone, not the server's", () => {
    expect(formatBookedTime(Date.parse("2026-12-10T19:00:00Z"), NY)).toMatch(/2:00\s?PM/);
    expect(formatBookedTime(Date.parse("2026-12-10T19:00:00Z"), BERLIN)).toMatch(/8:00\s?PM/);
  });
  it("keeps the 'Booked for ' prefix the observability classifier depends on", () => {
    expect(bookedMessage("Ann", "2026-12-10T19:00:00Z", NY)).toMatch(/^Booked for Ann on /);
    expect(bookedMessage("Ann", null, NY)).toBe("Booked for Ann. Exact time still needs to be confirmed.");
    expect(bookedMessage("Ann", "garbage", NY)).toBe("Booked for Ann. Exact time still needs to be confirmed.");
  });
});

// ---- tiny fake admin client ----
function fakeAdmin(handlers: { business_profile?: () => { data: unknown; error: unknown }; jobs?: () => { data: unknown; error: unknown } }) {
  const calls: { table: string; eq: [string, unknown][] }[] = [];
  const client = {
    from(table: string) {
      const rec = { table, eq: [] as [string, unknown][] };
      calls.push(rec);
      const q = {
        select() { return q; },
        eq(c: string, v: unknown) { rec.eq.push([c, v]); return q; },
        maybeSingle: async () => (handlers as Record<string, () => unknown>)[table]?.() ?? { data: null, error: null },
      };
      return q;
    },
  };
  return { admin: client as never, calls };
}

describe("db helpers", () => {
  it("loadTenantTimezone validates and falls back to UTC on error or garbage", async () => {
    expect(await loadTenantTimezone(fakeAdmin({ business_profile: () => ({ data: { timezone: NY }, error: null }) }).admin, "u1")).toBe(NY);
    expect(await loadTenantTimezone(fakeAdmin({ business_profile: () => ({ data: { timezone: "Mars/Base" }, error: null }) }).admin, "u1")).toBe("UTC");
    expect(await loadTenantTimezone(fakeAdmin({ business_profile: () => ({ data: null, error: { message: "boom" } }) }).admin, "u1")).toBe("UTC");
  });
  it("findVoiceBookedJob is tenant-scoped and keyed", async () => {
    const f = fakeAdmin({ jobs: () => ({ data: { id: "j1", scheduled_datetime: "2026-12-10T19:00:00Z" }, error: null }) });
    expect(await findVoiceBookedJob(f.admin, "tenantA", "call:tool")).toEqual({ id: "j1", scheduled_datetime: "2026-12-10T19:00:00Z" });
    expect(f.calls[0].eq).toEqual([["user_id", "tenantA"], ["voice_idempotency_key", "call:tool"]]);
    expect(await findVoiceBookedJob(fakeAdmin({ jobs: () => ({ data: null, error: { message: "x" } }) }).admin, "t", "k")).toBeNull();
  });
  it("recoverBookedAfterFailure answers 'Booked' only if the job exists and never throws", async () => {
    const ok = fakeAdmin({ jobs: () => ({ data: { id: "j1", scheduled_datetime: "2026-12-10T19:00:00Z" }, error: null }), business_profile: () => ({ data: { timezone: NY }, error: null }) });
    expect(await recoverBookedAfterFailure(ok.admin, "t", { key: "c:t", customerName: "Ann" })).toMatch(/^Booked for Ann on .*2:00\s?PM/);
    expect(await recoverBookedAfterFailure(fakeAdmin({}).admin, "t", { key: "c:t", customerName: "Ann" })).toBeNull();
    const throwing = { from() { throw new Error("db down"); } } as never;
    expect(await recoverBookedAfterFailure(throwing, "t", { key: "c:t", customerName: "Ann" })).toBeNull();
  });
});
