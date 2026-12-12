import { describe, expect, it } from "vitest";
import { handleVoiceGate } from "./handler.ts";

const mk = (allowed: boolean) => ({
  gate: async () => (allowed ? { allowed: true as const, remainingThisHour: 1 } : { allowed: false as const, code: "daily_cap" as const, retryAfter: 600 }),
  maxDurationSeconds: 120,
  log: () => {},
});
const post = () => new Request("https://x.test/", { method: "POST" });

describe("handleVoiceGate", () => {
  it("admits with the server-chosen duration", async () => {
    const res = await handleVoiceGate(post(), mk(true));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, max_duration_seconds: 120 });
  });
  it("rejects with code and Retry-After", async () => {
    const res = await handleVoiceGate(post(), mk(false));
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("600");
    expect((await res.json()).code).toBe("daily_cap");
  });
  it("405 for GET, 200 for OPTIONS, 500 (generic) if the gate throws", async () => {
    expect((await handleVoiceGate(new Request("https://x.test/"), mk(true))).status).toBe(405);
    expect((await handleVoiceGate(new Request("https://x.test/", { method: "OPTIONS" }), mk(true))).status).toBe(200);
    const boom = { ...mk(true), gate: async () => { throw new Error("x"); } };
    expect((await handleVoiceGate(post(), boom)).status).toBe(500);
  });
});
