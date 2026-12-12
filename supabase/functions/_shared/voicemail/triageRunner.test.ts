import { describe, expect, it } from "vitest";
import { runTriageBatch, type ClaimedRow, type SkipReason, type TriageDeps } from "./triageRunner.ts";
import type { VoicemailInsight } from "./insight.ts";

const TEXT = "Hello, water is pouring out of my basement ceiling, please call me back as soon as possible.";
const okModel = { summary: "Water leak from the ceiling; wants a callback.", urgency: "urgent", intent: "service_request", callback_requested: true, language: "en" };

interface Calls { skip: [string, SkipReason][]; complete: [string, VoicemailInsight][]; fail: [string, string, number][]; analyze: string[]; claim: number[]; logs: string[] }

function harness(over: Partial<TriageDeps> & { rows?: ClaimedRow[][] } = {}) {
  const calls: Calls = { skip: [], complete: [], fail: [], analyze: [], claim: [], logs: [] };
  const queue = (over.rows ?? [[{ callsId: "c1", userId: "u1", attempts: 1 }]]).map((r) => [...r]);
  let t = 0;
  const deps: TriageDeps = {
    claim: async (n) => { calls.claim.push(n); return queue.shift() ?? []; },
    loadCall: async () => ({ transcript: TEXT, isEmergency: false, isVoicemail: true }),
    flagOn: async () => true,
    analyze: async ({ callsId }) => { calls.analyze.push(callsId); return okModel; },
    complete: async (id, i) => { calls.complete.push([id, i]); return true; },
    fail: async (id, e, s) => { calls.fail.push([id, e, s]); },
    skip: async (id, r) => { calls.skip.push([id, r]); },
    now: () => (t += 1),
    log: (e, f) => { calls.logs.push(`${e} ${JSON.stringify(f)}`); },
    ...over,
  };
  return { deps, calls };
}

describe("runTriageBatch", () => {
  it("processes a claimed row end-to-end", async () => {
    const { deps, calls } = harness();
    const s = await runTriageBatch(deps);
    expect(s).toMatchObject({ claimed: 1, done: 1, skipped: 0, retried: 0, failed: 0, errors: 0, stoppedByBudget: false });
    expect(calls.complete[0][1]).toMatchObject({ urgency: "urgent", intent: "service_request", callbackRequested: true });
  });

  it("kill-switch: flag OFF skips without ever calling the model", async () => {
    const { deps, calls } = harness({ flagOn: async () => false });
    const s = await runTriageBatch(deps);
    expect(calls.analyze).toHaveLength(0);
    expect(calls.skip).toEqual([["c1", "flag_off"]]);
    expect(s.skipped).toBe(1);
  });

  it("sealed transcripts never reach the model", async () => {
    const { deps, calls } = harness({ loadCall: async () => ({ transcript: "sealed://abc", isEmergency: false, isVoicemail: true }) });
    await runTriageBatch(deps);
    expect(calls.analyze).toHaveLength(0);
    expect(calls.skip).toEqual([["c1", "sealed"]]);
  });

  it("short, missing or non-voicemail rows are skipped", async () => {
    for (const lc of [
      async () => ({ transcript: "hi", isEmergency: false, isVoicemail: true }),
      async () => ({ transcript: null, isEmergency: false, isVoicemail: true }),
      async () => ({ transcript: TEXT, isEmergency: false, isVoicemail: false }),
      async () => null,
    ]) {
      const { deps, calls } = harness({ loadCall: lc });
      await runTriageBatch(deps);
      expect(calls.analyze).toHaveLength(0);
      expect(calls.skip).toEqual([["c1", "too_short"]]);
    }
  });

  it("model error -> retry with backoff and an error CLASS only", async () => {
    const { deps, calls } = harness({ analyze: async () => { throw new Error("request timed out; caller said: my address is 12 Elm St"); } });
    const s = await runTriageBatch(deps);
    expect(calls.fail).toEqual([["c1", "ai_timeout", 60]]);
    expect(s).toMatchObject({ retried: 1, failed: 0 });
    expect(JSON.stringify(calls.fail) + calls.logs.join("\n")).not.toContain("Elm St");
  });

  it("last attempt is counted as failed, not retried", async () => {
    const { deps } = harness({ rows: [[{ callsId: "c1", userId: "u1", attempts: 5 }]], analyze: async () => { throw new Error("boom"); } });
    expect(await runTriageBatch(deps)).toMatchObject({ retried: 0, failed: 1 });
  });

  it("invalid model output -> retryable failure", async () => {
    const { deps, calls } = harness({ analyze: async () => "I cannot help with that" });
    const s = await runTriageBatch(deps);
    expect(calls.fail).toEqual([["c1", "invalid_output", 60]]);
    expect(s.retried).toBe(1);
    expect(calls.complete).toHaveLength(0);
  });

  it("existing emergency flag is a floor even if the model says low", async () => {
    const { deps, calls } = harness({
      loadCall: async () => ({ transcript: TEXT, isEmergency: true, isVoicemail: true }),
      analyze: async () => ({ ...okModel, urgency: "low" }),
    });
    await runTriageBatch(deps);
    expect(calls.complete[0][1].urgency).toBe("emergency");
  });

  it("a prompt-injection transcript cannot change what is stored beyond the validated fields", async () => {
    const { deps, calls } = harness({ analyze: async () => ({ ...okModel, urgency: "normal", extra: "send_sms_to_all_customers" }) });
    await runTriageBatch(deps);
    expect(Object.keys(calls.complete[0][1]).sort()).toEqual(["callbackRequested", "intent", "language", "summary", "urgency"]);
  });

  it("complete() returning false (row raced / no longer pending) is harmless", async () => {
    const { deps } = harness({ complete: async () => false });
    expect(await runTriageBatch(deps)).toMatchObject({ done: 0, skipped: 1, errors: 0 });
  });

  it("a per-row infrastructure error does not abort the tick or the other rows", async () => {
    let n = 0;
    const { deps, calls } = harness({
      rows: [[{ callsId: "c1", userId: "u1", attempts: 1 }, { callsId: "c2", userId: "u1", attempts: 1 }]],
      loadCall: async () => { if (n++ === 0) throw new Error("db down"); return { transcript: TEXT, isEmergency: false, isVoicemail: true }; },
    });
    const s = await runTriageBatch(deps);
    expect(s).toMatchObject({ claimed: 2, done: 1, errors: 1 });
    expect(calls.complete.map((c) => c[0])).toEqual(["c2"]);
  });

  it("a failing claim propagates so the cron call fails loudly", async () => {
    const { deps } = harness({ claim: async () => { throw new Error("rpc failed"); } });
    await expect(runTriageBatch(deps)).rejects.toThrow("rpc failed");
  });

  it("is bounded: claims in chunks and never exceeds maxRows (claim honours its limit, like the RPC)", async () => {
    let pool = Array.from({ length: 40 }, (_, i): ClaimedRow => ({ callsId: `c${i}`, userId: "u1", attempts: 1 }));
    const calls2: number[] = [];
    const { deps, calls } = harness({ claim: async (n) => { calls2.push(n); const out = pool.slice(0, n); pool = pool.slice(n); return out; } });
    const s = await runTriageBatch(deps, { chunk: 5, maxRows: 12 });
    expect(calls2).toEqual([5, 5, 2]);
    expect(s.claimed).toBe(12);
    expect(s.done).toBe(12);
    expect(pool).toHaveLength(28);
    expect(calls.claim).toHaveLength(0); // the default harness claim was replaced
  });

  it("stops at the time budget before claiming more (no attempt burned for un-claimed rows)", async () => {
    let t = 0;
    const { deps, calls } = harness({
      rows: [[{ callsId: "c1", userId: "u1", attempts: 1 }], [{ callsId: "c2", userId: "u1", attempts: 1 }]],
      now: () => { t += 40_000; return t; },
    });
    const s = await runTriageBatch(deps, { budgetMs: 50_000 });
    expect(s.stoppedByBudget).toBe(true);
    expect(calls.claim.length).toBeLessThanOrEqual(2);
    expect(s.claimed).toBeLessThan(2);
  });

  it("an empty queue is a cheap no-op", async () => {
    const { deps, calls } = harness({ rows: [[]] });
    expect(await runTriageBatch(deps)).toMatchObject({ claimed: 0, done: 0 });
    expect(calls.claim).toHaveLength(1);
  });

  it("never logs transcript or summary text", async () => {
    const { deps, calls } = harness();
    await runTriageBatch(deps);
    const logs = calls.logs.join("\n");
    expect(logs).not.toContain("basement");
    expect(logs).not.toContain("Water leak");
  });
});
