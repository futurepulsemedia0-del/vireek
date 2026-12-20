import { describe, expect, it, vi } from "vitest";
import { classifyEpistemicBoundary, recordEpistemicBoundary } from "./epistemicBoundary.ts";
import type { KnowledgeHit, KnowledgeSearchResult } from "../knowledge/search.ts";

function hit(over: Partial<KnowledgeHit> = {}): KnowledgeHit {
  return {
    id: "a1", title: "t", summary: "s", body: "b", category: null, audience: "all",
    score: 0.03, lexical_rank: null, semantic_rank: null, semantic_similarity: 0, ...over,
  };
}
const res = (hits: KnowledgeHit[], semantic = false): KnowledgeSearchResult => ({ hits, semantic });

describe("classifyEpistemicBoundary", () => {
  it("no hits -> no_coverage", () => {
    expect(classifyEpistemicBoundary(res([]), true)).toEqual({ tier: "no_coverage", bestScore: 0 });
  });
  it("high cosine similarity -> confident", () => {
    expect(classifyEpistemicBoundary(res([hit({ semantic_similarity: 0.6 })], true), true).tier).toBe("confident");
  });
  it("lexical rank 1 agreed by semantic -> confident", () => {
    expect(classifyEpistemicBoundary(res([hit({ lexical_rank: 1, semantic_rank: 2, semantic_similarity: 0.3 })], true), true).tier).toBe("confident");
  });
  it("semantic available but weak and no agreement -> weak_match", () => {
    expect(classifyEpistemicBoundary(res([hit({ semantic_rank: 1, semantic_similarity: 0.3 })], true), true).tier).toBe("weak_match");
  });
  it("lexical-only mode: clean strict rank 1 -> confident", () => {
    expect(classifyEpistemicBoundary(res([hit({ lexical_rank: 1, match_mode: "lexical" })]), false).tier).toBe("confident");
  });
  it("lexical-only mode without match_mode (older SQL) keeps the old behaviour", () => {
    expect(classifyEpistemicBoundary(res([hit({ lexical_rank: 1 })]), false).tier).toBe("confident");
  });
  it("loose any-word lexical hit is never confident", () => {
    expect(classifyEpistemicBoundary(res([hit({ lexical_rank: 1, match_mode: "lexical_loose" })]), false).tier).toBe("weak_match");
    expect(classifyEpistemicBoundary(res([hit({ lexical_rank: 1, semantic_rank: 1, semantic_similarity: 0.3, match_mode: "lexical_loose" })], true), true).tier).toBe("weak_match");
  });
});

describe("recordEpistemicBoundary", () => {
  const admin = () => {
    const rpc = vi.fn().mockResolvedValue({ error: null });
    return { rpc, client: { rpc } as never };
  };
  it("does nothing for confident answers", async () => {
    const a = admin();
    await recordEpistemicBoundary(a.client, "u1", "q?", { tier: "confident", bestScore: 0.9 });
    expect(a.rpc).not.toHaveBeenCalled();
  });
  it("records weak and missing answers with their tier", async () => {
    const a = admin();
    await recordEpistemicBoundary(a.client, "u1", "q?", { tier: "weak_match", bestScore: 0.3 }, "voice", "c1");
    expect(a.rpc).toHaveBeenCalledWith("record_knowledge_gap", {
      p_user_id: "u1", p_question: "q?", p_source: "voice", p_call_id: "c1", p_boundary_type: "weak_match", p_best_score: 0.3,
    });
  });
  it("never throws when the RPC fails", async () => {
    const rpc = vi.fn().mockResolvedValue({ error: { message: "boom" } });
    await expect(recordEpistemicBoundary({ rpc } as never, "u1", "q?", { tier: "no_coverage", bestScore: 0 })).resolves.toBeUndefined();
  });
});
