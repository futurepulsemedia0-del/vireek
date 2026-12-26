import { describe, expect, it, vi } from "vitest";
import { createEscalationDeps, dispatchEmergencyEscalation, type DispatchDeps } from "./escalationDispatch.ts";

const P = { call_id: "c1", user_id: "u1" };
const deps = (o: Partial<DispatchDeps> = {}): DispatchDeps => ({
  mode: "on", claim: vi.fn(async () => true), release: vi.fn(async () => {}), invoke: vi.fn(async () => ({ ok: true, status: 200 })), ...o,
});

describe("dispatchEmergencyEscalation", () => {
  it("is off unless mode is exactly 'on' and touches nothing", async () => {
    for (const mode of [undefined, "", "off", "ON", "true"]) {
      const d = deps({ mode });
      expect(await dispatchEmergencyEscalation(d, P)).toBe("disabled");
      expect(d.claim).not.toHaveBeenCalled();
      expect(d.invoke).not.toHaveBeenCalled();
    }
  });
  it("sends once when it wins the claim", async () => {
    const d = deps();
    expect(await dispatchEmergencyEscalation(d, P)).toBe("sent");
    expect(d.invoke).toHaveBeenCalledTimes(1);
    expect(d.release).not.toHaveBeenCalled();
  });
  it("does not send when the claim was already taken", async () => {
    const d = deps({ claim: vi.fn(async () => false) });
    expect(await dispatchEmergencyEscalation(d, P)).toBe("already_dispatched");
    expect(d.invoke).not.toHaveBeenCalled();
  });
  it("concurrent calls: exactly one invoke", async () => {
    let taken = false;
    const d = deps({ claim: async () => { if (taken) return false; taken = true; return true; } });
    const r = await Promise.all([dispatchEmergencyEscalation(d, P), dispatchEmergencyEscalation(d, P), dispatchEmergencyEscalation(d, P)]);
    expect(r.filter((x) => x === "sent")).toHaveLength(1);
    expect(d.invoke).toHaveBeenCalledTimes(1);
  });
  it("releases the claim on non-ok, throw and timeout, and never throws", async () => {
    for (const invoke of [
      async () => ({ ok: false, status: 500 }),
      async () => { throw new Error("net"); },
      (_p: unknown, s: AbortSignal) => new Promise<{ ok: boolean; status: number }>((_, rej) => s.addEventListener("abort", () => rej(new Error("abort")))),
    ]) {
      const d = deps({ invoke: invoke as DispatchDeps["invoke"], timeoutMs: 20 });
      expect(await dispatchEmergencyEscalation(d, P)).toBe("failed");
      expect(d.release).toHaveBeenCalledWith("c1", "u1");
    }
  });
  it("claim error -> failed without sending; release error is swallowed", async () => {
    const a = deps({ claim: async () => { throw new Error("db"); } });
    expect(await dispatchEmergencyEscalation(a, P)).toBe("failed");
    expect(a.invoke).not.toHaveBeenCalled();
    const b = deps({ invoke: async () => ({ ok: false, status: 502 }), release: async () => { throw new Error("db"); } });
    expect(await dispatchEmergencyEscalation(b, P)).toBe("failed");
  });
});

describe("createEscalationDeps", () => {
  it("claim is tenant-scoped, conditional on NULL, and true only when a row changed", async () => {
    const calls: string[] = [];
    const chain: any = { update: (v: any) => (calls.push("update:" + JSON.stringify(Object.keys(v))), chain), eq: (c: string, v: string) => (calls.push(`eq:${c}=${v}`), chain), is: (c: string, v: null) => (calls.push(`is:${c}=${v}`), chain), select: async () => ({ data: [{ id: "c1" }], error: null }) };
    const d = createEscalationDeps({ from: () => chain }, () => undefined);
    expect(await d.claim("c1", "u1")).toBe(true);
    expect(calls).toEqual(["update:[\"emergency_dispatched_at\"]", "eq:id=c1", "eq:user_id=u1", "is:emergency_dispatched_at=null"]);
    chain.select = async () => ({ data: [], error: null });
    expect(await d.claim("c1", "u1")).toBe(false);
  });
  it("invoke sends the secret only when configured and fails closed without env", async () => {
    const f = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", f);
    const env = (m: Record<string, string>) => (k: string) => m[k];
    const sig = new AbortController().signal;
    const a = createEscalationDeps({ from: () => ({}) }, env({ SUPABASE_URL: "https://x.supabase.co/", SUPABASE_SERVICE_ROLE_KEY: "k", ESCALATION_WEBHOOK_SECRET: "s" }));
    expect((await a.invoke(P, sig)).ok).toBe(true);
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://x.supabase.co/functions/v1/escalate-emergency");
    expect((init.headers as Record<string, string>)["X-Webhook-Secret"]).toBe("s");
    const b = createEscalationDeps({ from: () => ({}) }, env({ SUPABASE_URL: "https://x.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "k" }));
    await b.invoke(P, sig);
    expect(((f.mock.calls[1] as unknown as [string, RequestInit])[1].headers as Record<string, string>)["X-Webhook-Secret"]).toBeUndefined();
    expect(await createEscalationDeps({ from: () => ({}) }, () => undefined).invoke(P, sig)).toEqual({ ok: false, status: 0 });
    vi.unstubAllGlobals();
  });
});
