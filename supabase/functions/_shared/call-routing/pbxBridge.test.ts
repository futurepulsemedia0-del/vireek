import { describe, expect, it } from "vitest";
import { destinationFromRouting, resolvePbxRoutingDestination } from "./pbxBridge.ts";
import type { AdminLike } from "./runtime.ts";

const FLOW = (fallback: Record<string, unknown>, rules: unknown[] = []) => ({
  schemaVersion: 1, timezone: "America/Chicago", departments: [], rules, fallback, voicemail: { greeting: "", transcribe: true },
});
const AFTER_HOURS_RULE = { id: "a", kind: "hours", name: "After hours", enabled: true, languages: [], departmentId: null, hoursState: "closed", target: { kind: "voicemail", ringSeconds: 20 }, overflow: null };
const HOURS = Object.fromEntries(["mon", "tue", "wed", "thu", "fri"].map((d) => [d, { open: "09:00", close: "17:00" }]));

function admin(o: { published?: unknown; hours?: unknown; throwBusiness?: boolean; rows?: Record<string, unknown>[] } = {}): AdminLike {
  const rows = o.rows ?? [];
  return {
    from(table: string) {
      const chain: Record<string, unknown> = {
        select: () => chain,
        eq: () => chain,
        limit: () => (table === "business_profile"
          ? (o.throwBusiness ? Promise.reject(new Error("db down")) : Promise.resolve({ data: [{ business_hours: o.hours ?? HOURS, holidays: [] }], error: null }))
          : Promise.resolve({ data: [{ id: "m1", member_name: "Maria", member_email: "m@x.test", member_phone: "+15125550123" }], error: null })),
        maybeSingle: () => Promise.resolve({ data: o.published === null ? null : { published: o.published, published_version: 3 }, error: null }),
        upsert: (row: Record<string, unknown>) => { rows.push(row); return Promise.resolve({ error: null }); },
      };
      return chain;
    },
  };
}
const on = (...keys: string[]) => async (k: string) => keys.includes(k);
const MONDAY_NOON = () => new Date("2026-12-14T18:00:00Z");      // Mon 12:00 Chicago (open)
const MONDAY_NIGHT = () => new Date("2026-12-15T04:00:00Z");     // Mon 22:00 Chicago (closed)

describe("destinationFromRouting", () => {
  it("applied human -> external", () => {
    expect(destinationFromRouting({ mode: "live", kind: "member", applied: true, destination: { number: "+15125550123", message: "" } })).toEqual({ type: "external", number: "+15125550123" });
  });
  it("live voicemail -> voicemail; everything else -> ai", () => {
    expect(destinationFromRouting({ mode: "live", kind: "voicemail", applied: false, destination: null })).toEqual({ type: "voicemail" });
    expect(destinationFromRouting({ mode: "shadow", kind: "voicemail", applied: false, destination: null })).toEqual({ type: "ai" });
    expect(destinationFromRouting({ mode: "off", kind: "none", applied: false, destination: null })).toEqual({ type: "ai" });
    expect(destinationFromRouting({ mode: "live", kind: "ai", applied: false, destination: null })).toEqual({ type: "ai" });
  });
});

describe("resolvePbxRoutingDestination", () => {
  const flow = FLOW({ kind: "ai", ringSeconds: 20 }, [{ ...AFTER_HOURS_RULE, hoursState: "open", target: { kind: "member", memberId: "m1", ringSeconds: 20 } }, AFTER_HOURS_RULE]);
  it("business hours -> the member's number; evening -> voicemail", async () => {
    expect(await resolvePbxRoutingDestination({ admin: admin({ published: flow }), isOn: on("call_routing_runtime", "call_routing_live"), now: MONDAY_NOON }, "t1", "c1")).toEqual({ type: "external", number: "+15125550123" });
    expect(await resolvePbxRoutingDestination({ admin: admin({ published: flow }), isOn: on("call_routing_runtime", "call_routing_live"), now: MONDAY_NIGHT }, "t1", "c1")).toEqual({ type: "voicemail" });
  });
  it("flags off or shadow -> ai (never a surprise human)", async () => {
    expect(await resolvePbxRoutingDestination({ admin: admin({ published: flow }), isOn: on(), now: MONDAY_NOON }, "t1", "c1")).toEqual({ type: "ai" });
    expect(await resolvePbxRoutingDestination({ admin: admin({ published: flow }), isOn: on("call_routing_runtime"), now: MONDAY_NOON }, "t1", "c1")).toEqual({ type: "ai" });
  });
  it("no published flow, broken business profile or a throwing flag service -> ai", async () => {
    expect(await resolvePbxRoutingDestination({ admin: admin({ published: null }), isOn: on("call_routing_runtime", "call_routing_live"), now: MONDAY_NOON }, "t1", "c1")).toEqual({ type: "ai" });
    expect(await resolvePbxRoutingDestination({ admin: admin({ published: flow, throwBusiness: true }), isOn: on("call_routing_runtime", "call_routing_live"), now: MONDAY_NOON }, "t1", "c1")).toEqual({ type: "ai" });
    expect(await resolvePbxRoutingDestination({ admin: admin({ published: flow }), isOn: () => Promise.reject(new Error("x")), now: MONDAY_NOON }, "t1", "c1")).toEqual({ type: "ai" });
  });
  it("records a pbx-stage decision keyed by pbx:<callId> and never returns the routing type", async () => {
    const rows: Record<string, unknown>[] = [];
    const out = await resolvePbxRoutingDestination({ admin: admin({ published: flow, rows }), isOn: on("call_routing_runtime", "call_routing_live"), now: MONDAY_NOON }, "t1", "call-9");
    expect(out.type).not.toBe("routing" as never);
    expect(rows[0]).toMatchObject({ stage: "pbx", vapi_call_id: "pbx:call-9", mode: "live", destination_last4: "0123" });
  });
});
