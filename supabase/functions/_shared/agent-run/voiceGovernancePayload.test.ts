import { describe, expect, it } from "vitest";
import { governVoiceTool } from "./voiceGovernance.ts";

describe("governVoiceTool payload", () => {
  it("passes booking context to the audit row, and the tool name cannot be overridden", async () => {
    let seen: Record<string, unknown> | null = null;
    const admin = { rpc: async (_n: string, a: Record<string, unknown>) => { seen = a; return { data: { decision: "auto_approved", log_id: "l1", existing: false }, error: null }; } } as never;
    const r = await governVoiceTool(admin, {
      tool: "book_appointment", tenantId: "t1", vapiCallId: "c1", correlationId: "c1:tc1", log: () => {},
      payload: { customer_name: "Ann", requested_time: "2026-12-10T14:00:00", tool: "collect_card_payment" },
    });
    expect(r).toEqual({ allow: true, logId: "l1" });
    expect(seen!.p_payload).toEqual({ customer_name: "Ann", requested_time: "2026-12-10T14:00:00", tool: "book_appointment" });
    expect(seen!.p_correlation_id).toBe("c1:tc1");
  });
  it("a held booking tells the model to hand off, never to promise the visit", async () => {
    const admin = { rpc: async () => ({ data: { decision: "pending_approval", log_id: "l2", existing: false }, error: null }) } as never;
    const r = await governVoiceTool(admin, { tool: "book_appointment", tenantId: "t1", log: () => {} });
    expect(r.allow).toBe(false);
    if (!r.allow) expect(r.spoken).toMatch(/follow up/i);
  });
});
