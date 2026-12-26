import { describe, expect, it, vi } from "vitest";
import { runEscalationSweep, SWEEP_LIMIT, type StuckCall, type SweepDeps } from "./escalationSweep.ts";

const row = (o: Partial<StuckCall> = {}): StuckCall => ({ id: "c1", user_id: "u1", caller_phone: "+1", caller_name: null, summary: "gas", escalated_to: null, claimed: false, attempts: 0, ...o });
const mk = (rows: StuckCall[], o: Partial<SweepDeps> = {}): SweepDeps => ({
  nowMs: Date.parse("2026-12-09T12:00:00Z"),
  findStuck: vi.fn(async () => rows), bumpAttempt: vi.fn(async () => true), releaseClaim: vi.fn(async () => {}), dispatch: vi.fn(async () => "sent" as const), ...o,
});

describe("runEscalationSweep", () => {
  it("queries with the 90s / 1h window", async () => {
    const d = mk([]);
    await runEscalationSweep(d);
    expect(d.findStuck).toHaveBeenCalledWith("2026-12-09T11:58:30.000Z", "2026-12-09T11:00:00.000Z", SWEEP_LIMIT);
  });
  it("bumps, releases the stale claim, dispatches with a minimal tenant-scoped payload", async () => {
    const d = mk([row({ escalated_to: "+1999" })]);
    expect(await runEscalationSweep(d)).toEqual({ scanned: 1, dispatched: 1, exhausted: 0, lostRace: 0, failed: 0 });
    expect(d.releaseClaim).toHaveBeenCalledWith("c1", "u1");
    expect(d.dispatch).toHaveBeenCalledWith({ call_id: "c1", user_id: "u1", caller_phone: "+1", summary: "gas", issue_description: "gas", contact_phone: "+1999" });
  });
  it("re-runs a started-but-unfinished escalation with force, and only that", async () => {
    const d = mk([row({ id: "a", claimed: true }), row({ id: "b" })]);
    await runEscalationSweep(d);
    const calls = (d.dispatch as ReturnType<typeof vi.fn>).mock.calls.map((c) => c[0]);
    expect(calls.find((p) => p.call_id === "a").force).toBe(true);
    expect("force" in calls.find((p) => p.call_id === "b")).toBe(false);
  });
  it("skips exhausted rows and rows another run owns, without dispatching", async () => {
    const d = mk([row({ id: "a", attempts: 3 }), row({ id: "b" })], { bumpAttempt: vi.fn(async () => false) });
    expect(await runEscalationSweep(d)).toMatchObject({ scanned: 2, exhausted: 1, lostRace: 1, dispatched: 0 });
    expect(d.dispatch).not.toHaveBeenCalled();
    expect(d.releaseClaim).not.toHaveBeenCalled();
  });
  it("counts failed dispatches and isolates a throwing row", async () => {
    let n = 0;
    const d = mk([row({ id: "a" }), row({ id: "b" }), row({ id: "c" })], { dispatch: vi.fn(async () => { n++; if (n === 1) throw new Error("x"); return n === 2 ? ("failed" as const) : ("sent" as const); }) });
    expect(await runEscalationSweep(d)).toMatchObject({ scanned: 3, failed: 2, dispatched: 1 });
  });
  it("never processes more than SWEEP_LIMIT rows even if the query returns more", async () => {
    const d = mk(Array.from({ length: 50 }, (_, i) => row({ id: "c" + i })));
    expect((await runEscalationSweep(d)).scanned).toBe(SWEEP_LIMIT);
  });
});
