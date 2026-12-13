import { describe, expect, it } from "vitest";
import { isAfterHoursInZone, wallClockAsUtc } from "./hours.ts";

const H = {
  mon: { open: "08:00", close: "18:00" }, tue: { open: "08:00", close: "18:00" }, wed: { open: "08:00", close: "18:00" },
  thu: { open: "08:00", close: "18:00" }, fri: { open: "08:00", close: "18:00" }, sat: { closed: true }, sun: { closed: true },
};

describe("wallClockAsUtc", () => {
  it("exposes the local day/date through UTC getters", () => {
    const d = wallClockAsUtc("Europe/Berlin", new Date("2026-12-09T23:30:00Z")); // Berlin: Thu 00:30
    expect([d.getUTCDay(), d.toISOString().slice(0, 10), d.getUTCHours(), d.getUTCMinutes()]).toEqual([4, "2026-12-10", 0, 30]);
  });
  it("returns the instant unchanged for an invalid zone", () => {
    const i = new Date("2026-12-09T23:30:00Z");
    expect(wallClockAsUtc("Nope/Nope", i)).toBe(i);
  });
});

describe("isAfterHoursInZone (AC1)", () => {
  it("18:30 Berlin is after hours although 17:30 UTC would look open", () => {
    expect(isAfterHoursInZone(H, [], new Date("2026-12-09T17:30:00Z"), "Europe/Berlin")).toBe(true);
    expect(isAfterHoursInZone(H, [], new Date("2026-12-09T17:30:00Z"), "UTC")).toBe(false);
  });
  it("holiday is matched on the local date", () => {
    const allDay = Object.fromEntries(["sun", "mon", "tue", "wed", "thu", "fri", "sat"].map((d) => [d, { open: "00:00", close: "24:00" }]));
    const instant = new Date("2026-12-09T12:00:00Z"); // Auckland (UTC+13): Thu 2026-12-10 01:00
    expect(isAfterHoursInZone(allDay, [{ date: "2026-12-10" }], instant, "Pacific/Auckland")).toBe(true);
    expect(isAfterHoursInZone(allDay, [{ date: "2026-12-10" }], instant, "UTC")).toBe(false);
  });
  it("no hours configured is never after hours", () => {
    expect(isAfterHoursInZone(null, [], new Date("2026-12-09T03:00:00Z"), "UTC")).toBe(false);
    expect(isAfterHoursInZone({}, [], new Date("2026-12-09T03:00:00Z"), "UTC")).toBe(false);
  });
  it("overnight shift is open after midnight (legacy code reported after hours)", () => {
    expect(isAfterHoursInZone({ mon: { open: "18:00", close: "02:00" } }, [], new Date("2026-12-08T01:00:00Z"), "UTC")).toBe(false);
  });
});
