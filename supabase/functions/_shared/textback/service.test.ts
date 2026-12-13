// @vitest-environment node
import { describe, expect, it } from "vitest";
import { beginTextBack, checkCallback, finishTextBack, parseTextBackGateMode, type RunLike, type TextBackPorts } from "./service.ts";

const NOW = new Date("2026-12-10T12:00:00Z");
const run: RunLike = { id: "r1", workflow_id: "w1", user_id: "u1", entity_type: "call", entity_id: "c1", customer_phone: "(415) 555-0123" };

function ports(o: Partial<TextBackPorts> & { logs?: string[] } = {}): TextBackPorts & { claims: number; finishes: unknown[][] } {
  const state = { claims: 0, finishes: [] as unknown[][] };
  const p: TextBackPorts = {
    workflowTrigger: async () => "call.missed",
    loadSettings: async () => null,
    loadCall: async () => ({ id: "c1", status: "missed", isVoicemail: false, callerKind: "human", callDatetime: "2026-12-10T11:58:00Z", bookingOutcome: null, leadId: null }),
    ownNumbers: async () => [],
    dispatchStatus: async () => null,
    hasLaterContact: async () => false,
    leadStage: async () => null,
    claim: async () => { state.claims += 1; return { claimed: true }; },
    finish: async (...a) => { state.finishes.push(a); },
    log: (e) => { o.logs?.push(e); },
    ...o,
  };
  return Object.assign(p, { get claims() { return state.claims; }, get finishes() { return state.finishes; } });
}

describe("parseTextBackGateMode", () => {
  it.each([[undefined, "enforce"], ["", "enforce"], ["ENFORCE", "enforce"], ["shadow", "shadow"], [" Off ", "off"], ["garbage", "enforce"]])("%s", (v, m) =>
    expect(parseTextBackGateMode(v as string | undefined)).toBe(m));
});

describe("beginTextBack", () => {
  it("not applicable for non-call runs and other triggers", async () => {
    expect((await beginTextBack(ports(), { ...run, entity_type: "lead" }, "enforce", NOW)).kind).toBe("not_applicable");
    expect((await beginTextBack(ports({ workflowTrigger: async () => "call.created" }), run, "enforce", NOW)).kind).toBe("not_applicable");
  });
  it("off mode touches nothing", async () => {
    const p = ports({ workflowTrigger: async () => { throw new Error("must not run"); } });
    expect((await beginTextBack(p, run, "off", NOW)).kind).toBe("not_applicable");
  });
  it("go: claims once with the E.164 phone and tenant cooldown", async () => {
    let seen: unknown;
    const p = ports({ loadSettings: async () => ({ cooldown_minutes: 45 }), claim: async (a) => { seen = a; return { claimed: true }; } });
    const r = await beginTextBack(p, run, "enforce", NOW);
    expect(r.kind).toBe("go");
    expect(seen).toEqual({ userId: "u1", runId: "r1", callId: "c1", phone: "+14155550123", cooldownMinutes: 45 });
  });
  it("follow-up SMS step of a run whose first text was sent: no claim, no age rule, still stops when the caller was reached", async () => {
    const staleCall = { id: "c1", status: "missed", isVoicemail: false, callerKind: null, callDatetime: "2026-12-01T00:00:00Z", bookingOutcome: null, leadId: null };
    const p = ports({ dispatchStatus: async () => "sent", loadCall: async () => staleCall });
    const r = await beginTextBack(p, run, "enforce", NOW);
    expect(r.kind).toBe("go");
    expect(r.kind === "go" && r.track).toBe(false);
    expect(p.claims).toBe(0);
    expect(await beginTextBack(ports({ dispatchStatus: async () => "deferred", loadCall: async () => staleCall, hasLaterContact: async () => true }), run, "enforce", NOW)).toEqual({ kind: "skip", reason: "caller_reached" });
    expect((await beginTextBack(ports({ dispatchStatus: async () => "sent" }), run, "shadow", NOW)).kind).toBe("not_applicable");
  });
  it("first SMS step is tracked", async () => {
    const r = await beginTextBack(ports(), run, "enforce", NOW);
    expect(r.kind === "go" && r.track).toBe(true);
  });
  it("skip: stale call never claims", async () => {
    const p = ports({ loadCall: async () => ({ id: "c1", status: "missed", isVoicemail: false, callerKind: null, callDatetime: "2026-12-09T00:00:00Z", bookingOutcome: null, leadId: null }) });
    expect(await beginTextBack(p, run, "enforce", NOW)).toEqual({ kind: "skip", reason: "stale_call" });
    expect(p.claims).toBe(0);
  });
  it("skip: own number, later contact, progressed lead", async () => {
    expect(await beginTextBack(ports({ ownNumbers: async () => ["415-555-0123"] }), run, "enforce", NOW)).toEqual({ kind: "skip", reason: "own_number" });
    expect(await beginTextBack(ports({ hasLaterContact: async () => true }), run, "enforce", NOW)).toEqual({ kind: "skip", reason: "caller_reached" });
    const p = ports({
      loadCall: async () => ({ id: "c1", status: "missed", isVoicemail: false, callerKind: null, callDatetime: "2026-12-10T11:58:00Z", bookingOutcome: null, leadId: "l1" }),
      leadStage: async () => "contacted",
    });
    expect(await beginTextBack(p, run, "enforce", NOW)).toEqual({ kind: "skip", reason: "already_booked" });
  });
  it("skip: call from another tenant / missing call", async () => {
    expect(await beginTextBack(ports({ loadCall: async () => null }), run, "enforce", NOW)).toEqual({ kind: "skip", reason: "call_not_found" });
  });
  it("skip: claim denied (cooldown / in_flight)", async () => {
    expect(await beginTextBack(ports({ claim: async () => ({ claimed: false, reason: "cooldown" }) }), run, "enforce", NOW)).toEqual({ kind: "skip", reason: "cooldown" });
    expect(await beginTextBack(ports({ claim: async () => ({ claimed: false, reason: "in_flight" }) }), run, "enforce", NOW)).toEqual({ kind: "skip", reason: "in_flight" });
  });
  it("error (retryable) when the database fails, never a silent send", async () => {
    const logs: string[] = [];
    const r = await beginTextBack(ports({ logs, loadSettings: async () => { throw new Error("boom"); } }), run, "enforce", NOW);
    expect(r).toEqual({ kind: "error", error: "boom" });
    expect(logs).toContain("text_back_gate_error");
    expect((await beginTextBack(ports({ claim: async () => { throw new Error("rpc down"); } }), run, "enforce", NOW)).kind).toBe("error");
  });
  it("shadow: logs would-skip, never skips, never leaves a claim behind", async () => {
    const logs: string[] = [];
    const stale = ports({ logs, loadCall: async () => ({ id: "c1", status: "missed", isVoicemail: false, callerKind: null, callDatetime: "2026-12-09T00:00:00Z", bookingOutcome: null, leadId: null }) });
    expect((await beginTextBack(stale, run, "shadow", NOW)).kind).toBe("not_applicable");
    expect(logs).toContain("text_back_shadow_would_skip");
    const ok = ports({ logs });
    expect((await beginTextBack(ok, run, "shadow", NOW)).kind).toBe("not_applicable");
    expect(ok.finishes).toEqual([["r1", "failed", null, "shadow_release"]]);
    const denied = ports({ logs, claim: async () => ({ claimed: false, reason: "cooldown" }) });
    expect((await beginTextBack(denied, run, "shadow", NOW)).kind).toBe("not_applicable");
    expect(denied.finishes).toEqual([]);
  });
});

describe("checkCallback", () => {
  it("proceeds when still needed", async () => expect(await checkCallback(ports(), run, "enforce")).toEqual({ proceed: true }));
  it("stops when the caller was reached", async () =>
    expect(await checkCallback(ports({ hasLaterContact: async () => true }), run, "enforce")).toEqual({ proceed: false, reason: "caller_reached" }));
  it("is not applicable for other triggers and off mode", async () => {
    expect(await checkCallback(ports({ workflowTrigger: async () => "lead.created" }), run, "enforce")).toEqual({ proceed: true });
    expect(await checkCallback(ports(), run, "off")).toEqual({ proceed: true });
  });
  it("shadow never blocks", async () =>
    expect(await checkCallback(ports({ hasLaterContact: async () => true }), run, "shadow")).toEqual({ proceed: true }));
  it("does not require a fresh call", async () =>
    expect(await checkCallback(ports({ loadCall: async () => ({ id: "c1", status: "missed", isVoicemail: false, callerKind: null, callDatetime: "2026-12-01T00:00:00Z", bookingOutcome: null, leadId: null }) }), run, "enforce")).toEqual({ proceed: true }));
  it("reports database errors as retryable", async () =>
    expect(await checkCallback(ports({ loadSettings: async () => { throw new Error("x"); } }), run, "enforce")).toEqual({ error: "x" }));
});

describe("finishTextBack", () => {
  it("swallows ledger failures (the SMS outcome must not be lost)", async () => {
    const logs: string[] = [];
    await expect(finishTextBack(ports({ logs, finish: async () => { throw new Error("db"); } }), "r1", "sent", "SM1", null)).resolves.toBeUndefined();
    expect(logs).toContain("text_back_finish_error");
  });
});
