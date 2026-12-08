import { describe, expect, it } from "vitest";
import { handleTurn, hostAllowed, type AccountConfig, type TurnDeps, type TurnRow } from "./turn.ts";

const KEY = "cw_" + "a".repeat(32);
const SESSION = "123e4567-e89b-42d3-a456-426614174000";
const rules = [{ id: "hours", keywords: ["opening hours"], answer: "Mon-Fri 9-18." }];

function setup(over: Partial<AccountConfig> = {}, depsOver: Partial<TurnDeps> = {}) {
  const saved: TurnRow[] = [];
  const calls = { generate: 0, retrieve: 0, gaps: 0, reserve: 0, refund: 0 };
  const cfg: AccountConfig = {
    ownerId: "owner-1", allowedDomains: [], businessName: "Acme HVAC", mode: "rag", brief: "We fix furnaces.", rules, dailyCap: 200, ...over,
  };
  const deps: TurnDeps = {
    loadAccount: async (k) => (k === KEY ? cfg : null),
    counts: async () => ({ session: 0, ip: 0 }),
    reserve: async () => { calls.reserve++; return "ok"; },
    refund: async () => { calls.refund++; },
    recentTurns: async () => [],
    retrieve: async () => { calls.retrieve++; return { tier: "confident", passages: [{ title: "Warranty", text: "12 month warranty." }] }; },
    generate: async () => { calls.generate++; return { text: "## Our warranty is 12 months.", provider: "gemini", model: "m", latencyMs: 40 }; },
    saveTurn: async (row) => { saved.push(row); return "turn-" + saved.length; },
    recordGap: async () => { calls.gaps++; },
    ...depsOver,
  };
  const req = (message: unknown, extra: Record<string, unknown> = {}) =>
    handleTurn(deps, { key: KEY, host: "acme.com", session: SESSION, message, ipHash: "iphash", ...extra });
  return { saved, calls, req, deps };
}

describe("hostAllowed", () => {
  it("empty list allows any host; otherwise exact or subdomain", () => {
    expect(hostAllowed([], "x.com")).toBe(true);
    expect(hostAllowed(["acme.com"], "acme.com")).toBe(true);
    expect(hostAllowed(["acme.com"], "www.acme.com")).toBe(true);
    expect(hostAllowed(["acme.com"], "evilacme.com")).toBe(false);
    expect(hostAllowed(["acme.com"], "acme.com.evil.io")).toBe(false);
  });
});

describe("handleTurn validation and access", () => {
  it("rejects malformed input", async () => {
    const t = setup();
    expect((await t.req("")).status).toBe(400);
    expect((await t.req("x".repeat(501))).status).toBe(400);
    expect((await t.req("hi", { key: "nope" })).status).toBe(400);
    expect((await t.req("hi", { session: "not-a-uuid" })).status).toBe(400);
    expect((await t.req(42)).status).toBe(400);
  });
  it("unknown key and wrong host look identical", async () => {
    const a = setup({ allowedDomains: ["acme.com"] });
    const wrongHost = await a.req("hi", { host: "evil.com" });
    expect(wrongHost.status).toBe(403);
    const b = setup();
    const unknown = await handleTurn(b.deps, { key: "cw_" + "b".repeat(32), host: "acme.com", session: SESSION, message: "hi", ipHash: "i" });
    expect(unknown).toEqual(wrongHost);
  });
  it("human_support never calls a model or stores anything", async () => {
    const t = setup({ mode: "human_support" });
    const r = await t.req("do you fix boilers");
    expect(r.body.status).toBe("handoff");
    expect(t.calls.generate).toBe(0);
    expect(t.saved).toHaveLength(0);
  });
});

describe("rate limits", () => {
  it("429 on per-session and per-IP limits before any work", async () => {
    const s = setup({}, { counts: async () => ({ session: 20, ip: 0, aiToday: 0 }) });
    expect((await s.req("hi")).status).toBe(429);
    expect(s.calls.generate).toBe(0);
    const i = setup({}, { counts: async () => ({ session: 0, ip: 40, aiToday: 0 }) });
    expect((await i.req("hi")).status).toBe(429);
  });
  it("daily model cap turns the answer into a handoff, but rules and emergencies still work", async () => {
    const t = setup({}, { counts: async () => ({ session: 0, ip: 0, aiToday: 200 }) });
    expect((await t.req("do you fix boilers")).body.status).toBe("handoff");
    expect(t.calls.generate).toBe(0);
    expect((await t.req("what are your opening hours")).body.status).toBe("answered");
    expect((await t.req("I smell gas")).body.status).toBe("answered");
  });
});

describe("atomic model-call reservation", () => {
  it("platform cap and a failing reservation both hand off without calling the model", async () => {
    const g = setup({}, { reserve: async () => "global_cap" });
    expect((await g.req("how long is the warranty")).body.status).toBe("handoff");
    expect(g.calls.generate).toBe(0);
    const e = setup({}, { reserve: async () => { throw new Error("db down"); } });
    expect((await e.req("how long is the warranty")).body.status).toBe("handoff");
    expect(e.calls.generate).toBe(0);
  });
  it("reserves exactly once per model call and never for rules, emergencies or handoffs", async () => {
    const ok = setup();
    await ok.req("how long is the warranty");
    expect(ok.calls.reserve).toBe(1);
    expect(ok.calls.refund).toBe(0);
    const free = setup();
    await free.req("what are your opening hours");
    await free.req("I smell gas");
    await free.req("let me talk to a person");
    expect(free.calls.reserve).toBe(0);
    const none = setup({}, { retrieve: async () => ({ tier: "no_coverage", passages: [] }) });
    await none.req("do you fix boilers");
    expect(none.calls.reserve).toBe(0);
  });
  it("refunds the slot when the provider call fails, but not when it returned empty text", async () => {
    const f = setup({}, { generate: async () => { throw new Error("all providers failed"); } });
    await f.req("how long is the warranty");
    expect(f.calls.refund).toBe(1);
    const e = setup({}, { generate: async () => ({ text: " ", provider: "p", model: "m", latencyMs: 1 }) });
    await e.req("how long is the warranty");
    expect(e.calls.refund).toBe(0);
  });
});
describe("modes", () => {
  it("emergency: fixed reply, no retrieval, no model", async () => {
    const t = setup();
    const r = await t.req("there is a gas smell in my kitchen");
    expect(r.body.status).toBe("answered");
    expect(String(r.body.reply)).toContain("emergency number");
    expect(t.calls.generate + t.calls.retrieve).toBe(0);
    expect(t.saved[0].source).toBe("emergency");
  });
  it("rule hit: no retrieval, no model", async () => {
    const t = setup();
    const r = await t.req("What are your opening hours?");
    expect(r.body.reply).toBe("Mon-Fri 9-18.");
    expect(t.calls.generate + t.calls.retrieve).toBe(0);
    expect(t.saved[0].source).toBe("rule");
  });
  it("rag: grounded answer is cleaned, stored and returned", async () => {
    const t = setup();
    const r = await t.req("how long is the warranty");
    expect(r.status).toBe(200);
    expect(r.body.reply).toBe("Our warranty is 12 months.");
    expect(r.body.turnId).toBe("turn-1");
    expect(t.saved[0].source).toBe("kb");
    expect(t.saved[0].grounded).toBe(true);
    expect(t.saved[0].status).toBe("sent");
  });
  it("rag: no coverage = handoff, model never called, gap recorded", async () => {
    const t = setup({}, { retrieve: async () => ({ tier: "no_coverage", passages: [] }) });
    const r = await t.req("do you fix boilers");
    expect(r.body.status).toBe("handoff");
    expect(t.calls.generate).toBe(0);
    expect(t.calls.gaps).toBe(1);
    expect(t.saved[0].status).toBe("handoff");
  });
  it("rag: retrieval throwing degrades to handoff, never an error", async () => {
    const t = setup({}, { retrieve: async () => { throw new Error("boom"); } });
    const r = await t.req("how long is the warranty");
    expect(r.status).toBe(200);
    expect(r.body.status).toBe("handoff");
  });
  it("model failure or empty output becomes a handoff", async () => {
    const f = setup({}, { generate: async () => { throw new Error("all providers failed"); } });
    expect((await f.req("how long is the warranty")).body.status).toBe("handoff");
    const e = setup({}, { generate: async () => ({ text: "   ", provider: "p", model: "m", latencyMs: 1 }) });
    expect((await e.req("how long is the warranty")).body.status).toBe("handoff");
  });
  it("saveTurn failing never breaks the visitor's answer", async () => {
    const t = setup({}, { saveTurn: async () => { throw new Error("db down"); } });
    const r = await t.req("how long is the warranty");
    expect(r.status).toBe(200);
    expect(r.body.status).toBe("answered");
    expect(r.body.turnId).toBeNull();
  });
  it("llm_direct uses the brief and needs no retrieval", async () => {
    const t = setup({ mode: "llm_direct" });
    const r = await t.req("do you fix furnaces");
    expect(r.body.status).toBe("answered");
    expect(t.calls.retrieve).toBe(0);
    expect(t.saved[0].source).toBe("llm");
    expect(r.body.offerHuman).toBe(true);
  });
  it("hitl: draft is stored pending and NEVER returned to the visitor", async () => {
    const t = setup({ mode: "hitl" });
    const r = await t.req("how long is the warranty");
    expect(r.body.status).toBe("pending");
    expect(r.body.reply).toBeUndefined();
    expect(t.saved[0].status).toBe("pending_review");
    expect(t.saved[0].answer).toBe("Our warranty is 12 months.");
  });
  it("rule_based with no match hands off without a model", async () => {
    const t = setup({ mode: "rule_based" });
    const r = await t.req("do you fix boilers");
    expect(r.body.status).toBe("handoff");
    expect(t.calls.generate).toBe(0);
  });
});

describe("privacy", () => {
  it("stores the question PII-redacted", async () => {
    const t = setup();
    await t.req("call me at 555-123-4567 or jane@example.com about opening hours");
    expect(t.saved[0].question_redacted).toContain("[phone]");
    expect(t.saved[0].question_redacted).toContain("[email]");
    expect(t.saved[0].question_redacted).not.toContain("jane@example.com");
  });
  it("replays only server-stored history to the model", async () => {
    let seen: { role: string; content: string }[] = [];
    const t = setup({}, {
      recentTurns: async () => [{ question_redacted: "earlier q", answer: "earlier a", status: "sent" }],
      generate: async (a) => { seen = a.history; return { text: "ok", provider: "p", model: "m", latencyMs: 1 }; },
    });
    await t.req("how long is the warranty");
    expect(seen.map((m) => m.content)).toEqual(["earlier q", "earlier a"]);
  });
});
