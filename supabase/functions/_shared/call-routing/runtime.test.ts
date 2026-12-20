import { describe, expect, it, vi } from "vitest";
import { evaluatePbxRouting, evaluatePreAiRouting, evaluateRoutedTransfer, resolveRoutingMode, type AdminLike, type RuntimeInput } from "./runtime.ts";

const CONFIG = {
  schemaVersion: 1, timezone: "America/Chicago", departments: [],
  rules: [{ id: "emg", kind: "emergency", name: "Emergency", enabled: true, languages: [], departmentId: null, hoursState: "closed", target: { kind: "member", memberId: "m1", ringSeconds: 25 }, overflow: null }],
  fallback: { kind: "ai", ringSeconds: 20 }, voicemail: { greeting: "", transcribe: true },
};
const MEMBERS = [{ id: "m1", member_name: "Maria", member_email: "m@x.test", member_phone: "+15125550123" }];

function fake(opts: { published?: unknown; version?: number; members?: unknown[]; cfgError?: boolean; hang?: boolean; insertError?: boolean; insertThrows?: boolean } = {}) {
  const rows: Record<string, unknown>[] = [];
  const upserts: { opts: unknown }[] = [];
  const eqCalls: [string, string, unknown][] = [];
  const queries = vi.fn();
  const admin: AdminLike = {
    from(table: string) {
      queries(table);
      const chain = {
        select: () => chain,
        eq: (c: string, v: unknown) => { eqCalls.push([table, c, v]); return chain; },
        limit: () => Promise.resolve({ data: opts.members ?? MEMBERS, error: null }),
        maybeSingle: () => (opts.hang ? new Promise(() => {}) : Promise.resolve(opts.cfgError ? { data: null, error: { message: "boom" } } : { data: "published" in opts && opts.published === null ? null : { published: opts.published ?? CONFIG, published_version: opts.version ?? 7 }, error: null })),
        upsert: (row: Record<string, unknown>, o: unknown) => {
          if (opts.insertThrows) throw new Error("insert exploded");
          rows.push(row); upserts.push({ opts: o });
          return Promise.resolve({ error: opts.insertError ? { code: "XX000" } : null });
        },
      };
      return chain;
    },
  };
  return { admin, rows, upserts, eqCalls, queries };
}
const flags = (runtime: boolean, live: boolean, preai = false) => async (key: string) => (key === "call_routing_runtime" ? runtime : key === "call_routing_live" ? live : key === "call_routing_preai" ? preai : false);
const base = (over: Partial<RuntimeInput> = {}): RuntimeInput => ({
  tenantId: "t1", vapiCallId: "call_1", businessHours: null, holidays: [], emergency: true, language: "",
  legacy: { source: "forwarding", number: "+15125559999" }, ...over,
});
const NOW = () => new Date("2026-12-11T14:00:00Z");

describe("modes", () => {
  it("off: no queries at all and no destination", async () => {
    const f = fake();
    const r = await evaluateRoutedTransfer({ admin: f.admin, isOn: flags(false, false), now: NOW }, base());
    expect(r).toEqual({ mode: "off", kind: "none", applied: false, destination: null, errorCode: null });
    expect(f.queries).not.toHaveBeenCalled();
  });
  it("live without runtime is off (runtime is the master switch)", async () => {
    const f = fake();
    expect((await evaluateRoutedTransfer({ admin: f.admin, isOn: flags(false, true), now: NOW }, base())).mode).toBe("off");
    expect(f.queries).not.toHaveBeenCalled();
  });
  it("a throwing flag service means off", async () => {
    expect(await resolveRoutingMode({ isOn: () => Promise.reject(new Error("down")) }, "t1")).toBe("off");
  });
  it("a hanging flag service means off within the timeout (legacy path is never delayed)", async () => {
    const f = fake();
    const t0 = Date.now();
    const r = await evaluateRoutedTransfer({ admin: f.admin, isOn: () => new Promise<boolean>(() => {}), now: NOW, timeoutMs: 50 }, base());
    expect(r.mode).toBe("off");
    expect(Date.now() - t0).toBeLessThan(1000);
    expect(f.queries).not.toHaveBeenCalled();
  });
  it("shadow: records the decision but never applies it", async () => {
    const f = fake();
    const r = await evaluateRoutedTransfer({ admin: f.admin, isOn: flags(true, false), now: NOW }, base());
    expect(r).toMatchObject({ mode: "shadow", applied: false, destination: null });
    expect(f.rows).toHaveLength(1);
    expect(f.rows[0]).toMatchObject({ mode: "shadow", config_version: 7, matched_rule_id: "emg", decision_kind: "member", legacy_source: "forwarding", applied: false, agrees: false, destination_last4: "0123" });
  });
  it("live: replaces the legacy forwarding number", async () => {
    const f = fake();
    const r = await evaluateRoutedTransfer({ admin: f.admin, isOn: flags(true, true), now: NOW }, base());
    expect(r.applied).toBe(true);
    expect(r.destination?.number).toBe("+15125550123");
    expect(r.destination?.message).toMatch(/emergency/);
    expect(f.rows[0]).toMatchObject({ mode: "live", applied: true });
  });
  it("live: non-emergency calls get the neutral message", async () => {
    const f = fake({ published: { ...CONFIG, rules: [], fallback: { kind: "member", memberId: "m1", ringSeconds: 20 } } });
    const r = await evaluateRoutedTransfer({ admin: f.admin, isOn: flags(true, true), now: NOW }, base({ emergency: false }));
    expect(r.destination?.message).toBe("Connecting you with a team member now, please hold.");
  });
});

describe("safety precedence", () => {
  it("a legacy emergency target (on-call / emergency escalation) always wins, even in live mode", async () => {
    const f = fake();
    const r = await evaluateRoutedTransfer({ admin: f.admin, isOn: flags(true, true), now: NOW }, base({ legacy: { source: "emergency", number: "+15125558888" } }));
    expect(r.applied).toBe(false);
    expect(r.destination).toBeNull();
    expect(f.rows[0]).toMatchObject({ applied: false, agrees: false, legacy_source: "emergency" });
  });
  it("when the flow resolves to AI/voicemail there is no override and legacy transfer stays available", async () => {
    const f = fake({ published: { ...CONFIG, rules: [], fallback: { kind: "ai", ringSeconds: 20 } } });
    const r = await evaluateRoutedTransfer({ admin: f.admin, isOn: flags(true, true), now: NOW }, base({ emergency: false }));
    expect(r).toMatchObject({ applied: false, destination: null });
    expect(f.rows[0]).toMatchObject({ decision_kind: "ai", applied: false });
  });
  it("only ACTIVE team members are loaded as dialable", async () => {
    const f = fake();
    await evaluateRoutedTransfer({ admin: f.admin, isOn: flags(true, true), now: NOW }, base());
    expect(f.eqCalls).toContainEqual(["team_members", "invite_status", "active"]);
    expect(f.eqCalls).toContainEqual(["team_members", "account_owner_id", "t1"]);
    expect(f.eqCalls).toContainEqual(["call_routing_configs", "account_owner_id", "t1"]);
  });
});

describe("failure isolation", () => {
  it("query error -> no override, error logged as code only", async () => {
    const f = fake({ cfgError: true });
    const log = vi.fn();
    const r = await evaluateRoutedTransfer({ admin: f.admin, isOn: flags(true, true), now: NOW, log }, base());
    expect(r).toMatchObject({ applied: false, destination: null, errorCode: "config_query" });
    expect(f.rows[0]).toMatchObject({ error_code: "config_query", agrees: false, applied: false, decision_kind: "none" });
    expect(JSON.stringify(log.mock.calls)).not.toContain("boom");
  });
  it("a hanging database is cut off at timeoutMs", async () => {
    const f = fake({ hang: true });
    const t0 = Date.now();
    const r = await evaluateRoutedTransfer({ admin: f.admin, isOn: flags(true, true), now: NOW, timeoutMs: 60 }, base());
    expect(Date.now() - t0).toBeLessThan(1500);
    expect(r).toMatchObject({ applied: false, errorCode: "timeout" });
  });
  it("no published flow: nothing applied and nothing logged per call", async () => {
    const f = fake({ published: null });
    const r = await evaluateRoutedTransfer({ admin: f.admin, isOn: flags(true, true), now: NOW }, base());
    expect(r).toMatchObject({ mode: "live", applied: false, destination: null, errorCode: null });
    expect(f.rows).toHaveLength(0);
  });
  it("garbage published json is treated as no flow", async () => {
    const f = fake({ published: "not json at all" });
    const r = await evaluateRoutedTransfer({ admin: f.admin, isOn: flags(true, true), now: NOW }, base());
    expect(r.applied).toBe(false);
    expect(f.rows).toHaveLength(0);
  });
  it("decision-log failures (error result or exception) never break the call", async () => {
    for (const o of [{ insertError: true }, { insertThrows: true }]) {
      const f = fake(o);
      const r = await evaluateRoutedTransfer({ admin: f.admin, isOn: flags(true, true), now: NOW }, base());
      expect(r.applied).toBe(true);
    }
  });
});

describe("privacy and idempotency", () => {
  it("stores and logs only the last 4 digits", async () => {
    const f = fake();
    const log = vi.fn();
    await evaluateRoutedTransfer({ admin: f.admin, isOn: flags(true, true), now: NOW, log }, base());
    expect(JSON.stringify(f.rows)).not.toContain("5125550123");
    expect(JSON.stringify(log.mock.calls)).not.toContain("5125550123");
    expect(f.rows[0].destination_last4).toBe("0123");
  });
  it("replayed webhooks upsert on (owner, call, mode) and ignore duplicates", async () => {
    const f = fake();
    await evaluateRoutedTransfer({ admin: f.admin, isOn: flags(true, false), now: NOW }, base());
    expect(f.upserts[0].opts).toEqual({ onConflict: "account_owner_id,vapi_call_id,mode,stage", ignoreDuplicates: true });
  });
  it("holidays and hours come from the caller, in the flow's time zone", async () => {
    const cfg = { ...CONFIG, rules: [{ ...CONFIG.rules[0], kind: "holiday", id: "hol" }] };
    const f = fake({ published: cfg });
    const r = await evaluateRoutedTransfer(
      { admin: f.admin, isOn: flags(true, true), now: () => new Date("2026-12-25T16:00:00Z") },
      base({ emergency: false, holidays: [{ date: "2026-12-25", label: "Christmas" }, { date: "bad" }] }),
    );
    expect(r.applied).toBe(true);
    const r2 = await evaluateRoutedTransfer(
      { admin: fake({ published: cfg }).admin, isOn: flags(true, true), now: () => new Date("2026-12-25T03:00:00Z") },
      base({ emergency: false, holidays: [{ date: "2026-12-25", label: "Christmas" }] }),
    );
    expect(r2.applied).toBe(false);
  });
});

describe("stages", () => {
  const FLOW_HUMAN = { ...CONFIG, rules: [], fallback: { kind: "member", memberId: "m1", ringSeconds: 20 } };
  it("transfer rows carry stage 'transfer'", async () => {
    const f = fake();
    await evaluateRoutedTransfer({ admin: f.admin, isOn: flags(true, false), now: NOW }, base());
    expect(f.rows[0].stage).toBe("transfer");
  });
  it("pre_ai needs its own flag: runtime+live alone only shadows", async () => {
    const f = fake({ published: FLOW_HUMAN });
    const r = await evaluatePreAiRouting({ admin: f.admin, isOn: flags(true, true, false), now: NOW }, base({ emergency: false, legacy: { source: "none", number: null } }));
    expect(r).toMatchObject({ mode: "shadow", applied: false, destination: null, kind: "member" });
    expect(f.rows[0]).toMatchObject({ stage: "pre_ai", mode: "shadow", applied: false, agrees: false });
  });
  it("pre_ai with all three flags forwards to the human step", async () => {
    const f = fake({ published: FLOW_HUMAN });
    const r = await evaluatePreAiRouting({ admin: f.admin, isOn: flags(true, true, true), now: NOW }, base({ emergency: false, legacy: { source: "none", number: null } }));
    expect(r).toMatchObject({ mode: "live", applied: true, kind: "member" });
    expect(r.destination?.number).toBe("+15125550123");
    expect(f.rows[0]).toMatchObject({ stage: "pre_ai", mode: "live", applied: true });
  });
  it("pre_ai: a flow that resolves to AI changes nothing and agrees with today's behaviour", async () => {
    const f = fake({ published: { ...CONFIG, rules: [], fallback: { kind: "ai", ringSeconds: 20 } } });
    const r = await evaluatePreAiRouting({ admin: f.admin, isOn: flags(true, true, true), now: NOW }, base({ emergency: false, legacy: { source: "none", number: null } }));
    expect(r).toMatchObject({ applied: false, kind: "ai", destination: null });
    expect(f.rows[0]).toMatchObject({ agrees: true });
  });
  it("the preai flag does not gate the transfer or pbx stages", async () => {
    const f = fake({ published: FLOW_HUMAN });
    expect((await evaluateRoutedTransfer({ admin: f.admin, isOn: flags(true, true, false), now: NOW }, base({ emergency: false }))).applied).toBe(true);
    expect((await evaluatePbxRouting({ admin: fake({ published: FLOW_HUMAN }).admin, isOn: flags(true, true, false), now: NOW }, base({ emergency: false, legacy: { source: "none", number: null } }))).applied).toBe(true);
  });
  it("a legacy emergency target only outranks the flow on the transfer stage", async () => {
    const f = fake({ published: FLOW_HUMAN });
    const r = await evaluatePreAiRouting({ admin: f.admin, isOn: flags(true, true, true), now: NOW }, base({ emergency: false, legacy: { source: "emergency", number: "+15125558888" } }));
    expect(r.applied).toBe(true);
  });
  it("pbx rows: stage 'pbx', agreement is not compared", async () => {
    const f = fake({ published: FLOW_HUMAN });
    await evaluatePbxRouting({ admin: f.admin, isOn: flags(true, false), now: NOW }, base({ vapiCallId: "pbx:abc", emergency: false, legacy: { source: "none", number: null } }));
    expect(f.rows[0]).toMatchObject({ stage: "pbx", vapi_call_id: "pbx:abc", mode: "shadow", agrees: true });
  });
});
