import { describe, expect, it } from "vitest";
import { routeTransfer, type RoutingSources } from "./live.ts";

const PHONE = "+4915112345678";
const HOURS = { mon: { open: "08:00", close: "18:00" }, tue: { open: "08:00", close: "18:00" }, wed: { open: "08:00", close: "18:00" }, thu: { open: "08:00", close: "18:00" }, fri: { open: "08:00", close: "18:00" }, sat: { closed: true }, sun: { closed: true } };
// The flow was saved from a browser in UTC; the business itself is in Berlin.
const published = {
  schemaVersion: 1, timezone: "UTC", departments: [],
  rules: [{ id: "ah", kind: "hours", name: "After hours", enabled: true, hoursState: "closed", target: { kind: "phone", phone: PHONE, ringSeconds: 20 }, overflow: null }],
  fallback: { kind: "ai", ringSeconds: 20 },
};
const src: RoutingSources = { loadConfig: async () => ({ published, live_mode: "live" }), loadMembers: async () => [] };
const base = { userId: "u1", businessHours: HOURS, holidays: [], emergency: false, now: new Date("2026-12-09T17:30:00Z"), killed: false };

describe("business time zone wins over the flow's own zone", () => {
  it("18:30 Berlin is after hours (flow zone UTC would say 17:30 = open)", async () => {
    expect((await routeTransfer(src, { ...base, timezone: "Europe/Berlin" })).number).toBe(PHONE);
  });
  it("without a business time zone the flow's zone is used (unchanged behaviour)", async () => {
    expect((await routeTransfer(src, base)).number).toBeNull();
    expect((await routeTransfer(src, { ...base, timezone: null })).number).toBeNull();
  });
});
