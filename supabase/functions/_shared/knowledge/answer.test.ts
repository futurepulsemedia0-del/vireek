import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { answerKnowledgeForWritten, formatKnowledgeForWritten } from "./answer.ts";
import type { KnowledgeHit } from "./search.ts";

function hit(over: Partial<KnowledgeHit> = {}): KnowledgeHit {
  return {
    id: "a1", title: "Warranty", summary: 'We say "two years" on parts.', body: "body", category: null,
    audience: "customer", score: 0.03, lexical_rank: 1, semantic_rank: null, semantic_similarity: 0, match_mode: "lexical", ...over,
  };
}
function makeAdmin(rows: KnowledgeHit[]) {
  const rpcCalls: Array<{ fn: string; args: Record<string, unknown> }> = [];
  const admin = {
    rpc: (fn: string, args: Record<string, unknown>) => {
      rpcCalls.push({ fn, args });
      return Promise.resolve({ data: fn === "search_knowledge_articles" ? rows : null, error: null });
    },
    from: () => ({ upsert: () => Promise.resolve({ error: null }) }),
  };
  return { admin: admin as never, rpcCalls };
}

beforeEach(() => { vi.stubGlobal("Deno", { env: { get: () => undefined } }); });
afterEach(() => { vi.unstubAllGlobals(); });

describe("formatKnowledgeForWritten", () => {
  it("returns the author's own words for a confident hit", () => {
    expect(formatKnowledgeForWritten({ hits: [hit()], semantic: false }, "confident")).toEqual({ text: 'We say "two years" on parts.', articleId: "a1", tier: "confident" });
  });
  it("returns null for weak matches and misses", () => {
    expect(formatKnowledgeForWritten({ hits: [hit()], semantic: false }, "weak_match").text).toBeNull();
    expect(formatKnowledgeForWritten({ hits: [], semantic: false }, "no_coverage").text).toBeNull();
  });
  it("falls back to the body and treats empty content as no coverage", () => {
    expect(formatKnowledgeForWritten({ hits: [hit({ summary: "", body: "Body text." })], semantic: false }, "confident").text).toBe("Body text.");
    expect(formatKnowledgeForWritten({ hits: [hit({ summary: "", body: "  " })], semantic: false }, "confident").tier).toBe("no_coverage");
  });
});

describe("answerKnowledgeForWritten", () => {
  it("searches the customer audience and never emits model instructions", async () => {
    const { admin, rpcCalls } = makeAdmin([hit()]);
    const a = await answerKnowledgeForWritten(admin, "u1", "warranty?");
    expect(rpcCalls.find((c) => c.fn === "search_knowledge_articles")!.args.p_audience).toBe("customer");
    expect(a.text).not.toMatch(/Do not guess|tell the caller|knowledge base/i);
  });
  it("returns null and logs a weak match instead of guessing", async () => {
    const { admin, rpcCalls } = makeAdmin([hit({ lexical_rank: 1, match_mode: "lexical_loose" })]);
    const a = await answerKnowledgeForWritten(admin, "u1", "something loosely related");
    expect(a.text).toBeNull();
    expect(rpcCalls.find((c) => c.fn === "record_knowledge_gap")!.args).toMatchObject({ p_boundary_type: "weak_match", p_source: "chat" });
  });
  it("returns null for an empty message (e.g. a photo) without recording a gap row", async () => {
    const { admin } = makeAdmin([]);
    expect((await answerKnowledgeForWritten(admin, "u1", "")).text).toBeNull();
  });
});
