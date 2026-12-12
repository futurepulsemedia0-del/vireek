import { describe, expect, it } from "vitest";
import { checkDemoGate, type DemoGateDeps } from "./demoGate.ts";

function memLimiter() {
  const counts = new Map<string, number>();
  return {
    counts,
    async hit(bucket: string, limit: number) {
      const n = (counts.get(bucket) ?? 0) + 1;
      counts.set(bucket, n);
      return { allowed: n <= limit, remaining: Math.max(limit - n, 0), retryAfter: 9 };
    },
  };
}
const req = (ip: string) => new Request("https://x.test/", { headers: { "cf-connecting-ip": ip } });
const limits = { perMinute: 2, perHour: 3, globalPerDay: 4 };
const mk = (over: Partial<DemoGateDeps> = {}): DemoGateDeps & { lim: ReturnType<typeof memLimiter> } => {
  const lim = memLimiter();
  return { lim, limiter: lim, salt: "s", isStopped: async () => false, ...over };
};

describe("checkDemoGate", () => {
  it("admits within limits and rejects the burst with rate_limited", async () => {
    const d = mk();
    expect((await checkDemoGate(req("1.1.1.1"), d, "chat", limits)).allowed).toBe(true);
    expect((await checkDemoGate(req("1.1.1.1"), d, "chat", limits)).allowed).toBe(true);
    expect(await checkDemoGate(req("1.1.1.1"), d, "chat", limits)).toEqual({ allowed: false, code: "rate_limited", retryAfter: 9 });
  });
  it("another client is unaffected by the first client's limit", async () => {
    const d = mk();
    for (let i = 0; i < 5; i++) await checkDemoGate(req("1.1.1.1"), d, "chat", limits);
    expect((await checkDemoGate(req("2.2.2.2"), d, "chat", limits)).allowed).toBe(true);
  });
  it("a client over its own limit does not consume the global counter", async () => {
    const d = mk();
    for (let i = 0; i < 6; i++) await checkDemoGate(req("1.1.1.1"), d, "chat", limits);
    expect(d.lim.counts.get("pub:demo-chat:global")).toBe(2);
  });
  it("global daily cap returns daily_cap", async () => {
    const d = mk();
    let last;
    for (const ip of ["a", "b", "c", "d", "e"]) last = await checkDemoGate(req(ip), d, "chat", limits);
    expect(last).toMatchObject({ allowed: false, code: "daily_cap" });
  });
  it("kill switch stops everything and touches no counters", async () => {
    const d = mk({ isStopped: async () => true });
    expect(await checkDemoGate(req("1.1.1.1"), d, "voice", limits)).toMatchObject({ allowed: false, code: "stopped" });
    expect(d.lim.counts.size).toBe(0);
  });
  it("fails closed when the kill-switch read or the limiter throws", async () => {
    const a = mk({ isStopped: async () => { throw new Error("db"); } });
    expect(await checkDemoGate(req("1.1.1.1"), a, "chat", limits)).toMatchObject({ allowed: false, code: "unavailable" });
    const b = mk({ limiter: { async hit() { throw new Error("down"); } } });
    expect(await checkDemoGate(req("1.1.1.1"), b, "chat", limits)).toMatchObject({ allowed: false, code: "unavailable" });
  });
  it("chat and voice use separate buckets and the raw IP never appears in a bucket key", async () => {
    const d = mk();
    await checkDemoGate(req("9.9.9.9"), d, "chat", limits);
    await checkDemoGate(req("9.9.9.9"), d, "voice", limits);
    const keys = [...d.lim.counts.keys()];
    expect(keys.some((k) => k.includes("demo-chat-m")) && keys.some((k) => k.includes("demo-voice-m"))).toBe(true);
    expect(keys.some((k) => k.includes("9.9.9.9"))).toBe(false);
  });
});
