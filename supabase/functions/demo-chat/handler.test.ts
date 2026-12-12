import { describe, expect, it, vi } from "vitest";
import { handleDemoChat, type DemoChatDeps } from "./handler.ts";

const okGate = async () => ({ allowed: true as const, remainingThisHour: 5 });
const meta = { provider: "p", model: "m", latencyMs: 1, wasFallback: false, attempts: [] };
function deps(over: Partial<DemoChatDeps> = {}): DemoChatDeps & { logs: Record<string, unknown>[] } {
  const logs: Record<string, unknown>[] = [];
  return {
    logs,
    gate: okGate,
    ask: async (_o, onDelta) => { onDelta("Hi "); onDelta("there"); return { meta }; },
    classifyError: () => "ai_unavailable",
    log: (e) => logs.push(e),
    ...over,
  };
}
const post = (body: unknown, raw = false) =>
  new Request("https://x.test/", { method: "POST", body: raw ? (body as string) : JSON.stringify(body) });
async function events(res: Response) {
  const text = await res.text();
  return text.split("\n\n").filter(Boolean).map((l) => JSON.parse(l.replace(/^data: /, "")));
}

describe("handleDemoChat", () => {
  it("answers OPTIONS and rejects other methods", async () => {
    expect((await handleDemoChat(new Request("https://x.test/", { method: "OPTIONS" }), deps())).status).toBe(200);
    expect((await handleDemoChat(new Request("https://x.test/"), deps())).status).toBe(405);
  });
  it("validates before touching the gate (no budget spent on bad input)", async () => {
    const gate = vi.fn(okGate);
    const d = deps({ gate });
    expect((await handleDemoChat(post("not json", true), d)).status).toBe(400);
    expect((await handleDemoChat(post({ message: "" }), d)).status).toBe(400);
    expect((await handleDemoChat(post({ message: "x".repeat(401) }), d)).status).toBe(400);
    expect((await handleDemoChat(post("x".repeat(20000), true), d)).status).toBe(413);
    expect(gate).not.toHaveBeenCalled();
  });
  it("maps a rejected gate to its status, code and Retry-After", async () => {
    const d = deps({ gate: async () => ({ allowed: false, code: "rate_limited", retryAfter: 42 }) });
    const res = await handleDemoChat(post({ message: "hi" }), d);
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("42");
    expect((await res.json()).code).toBe("rate_limited");
  });
  it("streams deltas then done, passes source and sanitized history, and logs no message text", async () => {
    const ask = vi.fn(async (_o: unknown, onDelta: (d: string) => void) => { onDelta("Hello"); return { meta }; });
    const d = deps({ ask: ask as DemoChatDeps["ask"] });
    const res = await handleDemoChat(post({ message: "leak secret-token-123", history: [{ role: "system", content: "x" }] }), d);
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    const ev = await events(res);
    expect(ev).toEqual([{ delta: "Hello" }, { done: true, provider: "p", model: "m" }]);
    const opts = ask.mock.calls[0][0] as { source: string; messages: { role: string }[] };
    expect(opts.source).toBe("demo-chat");
    expect(opts.messages.map((m) => m.role)).toEqual(["user"]);
    expect(JSON.stringify(d.logs)).not.toContain("secret-token-123");
  });
  it("sends a localized fallback line when the model produced nothing", async () => {
    const d = deps({ ask: async () => ({ meta }) });
    const ev = await events(await handleDemoChat(post({ message: "hi", locale: "fr" }), d));
    expect(ev[0]).toEqual({ delta: "Désolée, pouvez-vous répéter ?" });
  });
  it("turns a provider failure into an error event with a code, without leaking details", async () => {
    const d = deps({ ask: async () => { throw new Error("GEMINI_KEY=abc quota"); } });
    const ev = await events(await handleDemoChat(post({ message: "hi" }), d));
    expect(ev).toHaveLength(1);
    expect(ev[0].code).toBe("ai_unavailable");
    expect(JSON.stringify(ev)).not.toContain("GEMINI_KEY");
  });
  it("times out a hung provider instead of holding the stream open", async () => {
    const d = deps({ deadlineMs: 20, ask: () => new Promise(() => {}) });
    const ev = await events(await handleDemoChat(post({ message: "hi" }), d));
    expect(ev[0].code).toBe("timeout");
  });
  it("survives a client that disconnects mid-stream", async () => {
    let release!: () => void;
    const gateOpen = new Promise<void>((r) => { release = r; });
    const d = deps({ ask: async (_o, onDelta) => { onDelta("a"); await gateOpen; onDelta("b"); return { meta }; } });
    const res = await handleDemoChat(post({ message: "hi" }), d);
    const reader = res.body!.getReader();
    await reader.read();
    await reader.cancel();
    release();
    await new Promise((r) => setTimeout(r, 20));
    expect(d.logs.some((l) => l.event === "demo_chat_ok")).toBe(true);
  });
});
