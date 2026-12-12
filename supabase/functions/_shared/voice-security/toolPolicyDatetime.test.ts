import { describe, expect, it } from "vitest";
import { sanitizeArgs, TOOL_CATALOG } from "./toolPolicy.ts";

const spec = TOOL_CATALOG.book_appointment.args;
const now = Date.parse("2026-12-10T16:00:00Z"); // 11:00 in New York
const run = (v: string) => sanitizeArgs(spec, { scheduled_datetime: v }, now);

describe("toolPolicy datetime: wall-clock vs absolute", () => {
  it("a same-day wall-clock time west of UTC is not mistaken for the past (3pm New York = 20:00Z)", () => {
    // Parsed as UTC this would be 15:00Z, an hour BEFORE now; the gate must not reject it.
    expect(run("2026-12-10T15:00:00").args.scheduled_datetime).toBe("2026-12-10T15:00:00");
  });
  it("an absolute time in the past is still rejected", () => {
    expect(run("2026-12-10T15:00:00Z").invalid).toContain("scheduled_datetime");
    expect(run("2026-12-10T15:00:00-05:00").args.scheduled_datetime).toBe("2026-12-10T15:00:00-05:00");
  });
  it("a wall-clock time more than the widest real offset in the past is rejected", () => {
    expect(run("2026-12-09T01:00:00").invalid).toContain("scheduled_datetime");
  });
  it("far future and junk remain rejected for both forms", () => {
    expect(run("2030-01-01T10:00:00").invalid).toContain("scheduled_datetime");
    expect(run("2030-01-01T10:00:00Z").invalid).toContain("scheduled_datetime");
    expect(run("not a time").invalid).toContain("scheduled_datetime");
  });
});
