import { describe, expect, it } from "vitest";
import { isAfterHoursInZone, type BusinessHoursLike } from "./afterHours.ts";

const HOURS: BusinessHoursLike = Object.fromEntries(["mon", "tue", "wed", "thu", "fri"].map((d) => [d, { open: "09:00", close: "17:00" }]));

describe("with a business time zone", () => {
  it("Friday 08:30 Chicago (14:30Z) is after hours; the UTC reading (14:30) would say open", () => {
    expect(isAfterHoursInZone(HOURS, null, new Date("2026-12-11T14:30:00Z"), "America/Chicago")).toBe(true);
    expect(isAfterHoursInZone(HOURS, null, new Date("2026-12-11T14:30:00Z"), null)).toBe(false);
  });
  it("Friday 17:30 Chicago (23:30Z) is after hours; Friday 16:59 is not", () => {
    expect(isAfterHoursInZone(HOURS, null, new Date("2026-12-11T23:30:00Z"), "America/Chicago")).toBe(true);
    expect(isAfterHoursInZone(HOURS, null, new Date("2026-12-11T22:59:00Z"), "America/Chicago")).toBe(false);
  });
  it("weekday comes from the zone: Saturday 03:00Z is still Friday evening in Chicago", () => {
    expect(isAfterHoursInZone(HOURS, null, new Date("2026-12-12T03:00:00Z"), "America/Chicago")).toBe(true); // Fri 21:00 after close
    expect(isAfterHoursInZone({ fri: { open: "09:00", close: "23:00" } }, null, new Date("2026-12-12T03:00:00Z"), "America/Chicago")).toBe(false);
  });
  it("holiday is matched on the local date", () => {
    const hol = [{ date: "2026-12-25" }];
    expect(isAfterHoursInZone(HOURS, hol, new Date("2026-12-25T03:00:00Z"), "America/Chicago")).toBe(true); // 24 Dec 21:00 local: after close, not the holiday
    expect(isAfterHoursInZone({ thu: { open: "00:00", close: "23:59" }, fri: { open: "00:00", close: "23:59" } }, hol, new Date("2026-12-25T03:00:00Z"), "America/Chicago")).toBe(false);
    expect(isAfterHoursInZone({ thu: { open: "00:00", close: "23:59" }, fri: { open: "00:00", close: "23:59" } }, hol, new Date("2026-12-25T16:00:00Z"), "America/Chicago")).toBe(true);
  });
  it("DST: Monday 9 Mar 2026 13:30Z is 08:30 CDT (closed), 14:30Z is 09:30 CDT (open)", () => {
    expect(isAfterHoursInZone(HOURS, null, new Date("2026-03-09T13:30:00Z"), "America/Chicago")).toBe(true);
    expect(isAfterHoursInZone(HOURS, null, new Date("2026-03-09T14:30:00Z"), "America/Chicago")).toBe(false);
  });
  it("an invalid zone name degrades to UTC instead of throwing", () => {
    expect(isAfterHoursInZone(HOURS, null, new Date("2026-12-11T14:30:00Z"), "Not/AZone")).toBe(false);
  });
});

describe("kept semantics", () => {
  it("no hours configured -> no after-hours fee", () => {
    expect(isAfterHoursInZone(null, null, new Date("2026-12-11T03:00:00Z"), "America/Chicago")).toBe(false);
  });
  it("closed or missing day -> after hours", () => {
    expect(isAfterHoursInZone({ fri: { closed: true } }, null, new Date("2026-12-11T16:00:00Z"), null)).toBe(true);
    expect(isAfterHoursInZone({ mon: { open: "09:00", close: "17:00" } }, null, new Date("2026-12-11T16:00:00Z"), null)).toBe(true);
    expect(isAfterHoursInZone({ fri: { open: "", close: "" } }, null, new Date("2026-12-11T16:00:00Z"), null)).toBe(true);
  });
  it("UTC path (no zone) matches the previous implementation on its own terms", () => {
    expect(isAfterHoursInZone(HOURS, null, new Date("2026-12-11T09:00:00Z"), undefined)).toBe(false);
    expect(isAfterHoursInZone(HOURS, null, new Date("2026-12-11T08:59:00Z"), undefined)).toBe(true);
    expect(isAfterHoursInZone(HOURS, [{ date: "2026-12-11" }], new Date("2026-12-11T12:00:00Z"), undefined)).toBe(true);
  });
  it("malformed times are not treated as after hours (no fee on bad data)", () => {
    expect(isAfterHoursInZone({ fri: { open: "xx", close: "yy" } }, null, new Date("2026-12-11T12:00:00Z"), null)).toBe(false);
  });
});

describe("shift past midnight (18:00 -> 02:00), evaluated on the configured weekday", () => {
  const night: BusinessHoursLike = { fri: { open: "18:00", close: "02:00" } };
  const at = (hhmm: string) => new Date(`2026-12-11T${hhmm}:00Z`); // a Friday, UTC path
  it("open from 18:00 to 02:00, closed in between", () => {
    expect(isAfterHoursInZone(night, null, at("23:00"), null)).toBe(false);
    expect(isAfterHoursInZone(night, null, at("18:00"), null)).toBe(false);
    expect(isAfterHoursInZone(night, null, at("01:59"), null)).toBe(false);
    expect(isAfterHoursInZone(night, null, at("02:00"), null)).toBe(true);
    expect(isAfterHoursInZone(night, null, at("10:00"), null)).toBe(true);
    expect(isAfterHoursInZone(night, null, at("17:59"), null)).toBe(true);
  });
});
