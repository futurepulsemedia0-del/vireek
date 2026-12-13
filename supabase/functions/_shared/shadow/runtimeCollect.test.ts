import { describe, it, expect, vi } from "vitest";
import { collectCandidates, type BusinessCtx, type TrialRow } from "./runtime.ts";

// Minimal chainable fake of the PostgREST builder: only what collectCandidates uses.
type Row = Record<string, unknown>;
function fakeAdmin(tables: Record<string, Row[]>, failTable?: string) {
  const calls: Array<{ table: string; from: number; to: number }> = [];
  return {
    calls,
    from(table: string) {
      let rng: [number, number] | null = null;
      const q: Record<string, unknown> = {};
      for (const m of ["select", "eq", "gte", "lte", "is", "in", "order", "limit"]) q[m] = () => q;
      q.range = (a: number, b: number) => { rng = [a, b]; calls.push({ table, from: a, to: b }); return q; };
      q.then = (res: (v: unknown) => unknown) => {
        if (table === failTable) return Promise.resolve({ data: null, error: { message: "boom" } }).then(res);
        const all = tables[table] ?? [];
        return Promise.resolve({ data: rng ? all.slice(rng[0], rng[1] + 1) : all, error: null }).then(res);
      };
      return q;
    },
  };
}
const trial = { id: "t", user_id: "u", started_at: "2030-01-01T00:00:00Z", ends_at: "2030-01-08T00:00:00Z", timezone: "UTC" } as TrialRow;
const biz: BusinessCtx = { hours: null, holidayDates: [], avgTicketCents: null, assistantName: "Sarah", facts: [] };
const pbxRow = (i: number): Row => ({ id: `p${i}`, from_number: "+15125550100", status: "missed", started_at: "2030-01-02T10:00:00Z", answered_at: null, duration_seconds: 0, calls_id: null });

describe("collectCandidates pagination", () => {
  it("returns every call of a busy trial, not just the first 500", async () => {
    const admin = fakeAdmin({ pbx_calls: Array.from({ length: 1_203 }, (_, i) => pbxRow(i)) });
    const out = await collectCandidates(admin, trial, biz);
    expect(out.filter((c) => c.source === "pbx_call")).toHaveLength(1_203);
    expect(admin.calls.filter((c) => c.table === "pbx_calls").map((c) => c.from)).toEqual([0, 500, 1000]);
  });
  it("stops after a short page (no wasted request) and is empty-safe", async () => {
    const admin = fakeAdmin({ pbx_calls: Array.from({ length: 499 }, (_, i) => pbxRow(i)) });
    await collectCandidates(admin, trial, biz);
    expect(admin.calls.filter((c) => c.table === "pbx_calls")).toHaveLength(1);
    expect(await collectCandidates(fakeAdmin({}), trial, biz)).toEqual([]);
  });
  it("caps at 5000 rows per source and warns once instead of looping forever", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const admin = fakeAdmin({ pbx_calls: Array.from({ length: 6_000 }, (_, i) => pbxRow(i)) });
    const out = await collectCandidates(admin, trial, biz);
    expect(out.filter((c) => c.source === "pbx_call")).toHaveLength(5_000);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).not.toMatch(/\+1512|u\b/);
    warn.mockRestore();
  });
  it("a failing query aborts (never a silently partial trial)", async () => {
    await expect(collectCandidates(fakeAdmin({ pbx_calls: [pbxRow(1)] }, "calls"), trial, biz)).rejects.toThrow(/calls query failed/);
  });
});
