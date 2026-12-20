// supabase/functions/_shared/knowledge/answer.ts
//
// Written-channel answers from the business's knowledge base (WhatsApp, DMs, SMS, chat).
//
// toolSearchKnowledge() in ./search.ts returns an INSTRUCTION for the voice model
// ("Do not guess ... tell the caller you'll have someone confirm"). That text must
// never reach a customer. This module returns either the business's own words,
// verbatim from a published article, or null when there is no confident answer —
// in which case the caller must not auto-reply and a human follows up. It never
// invents wording, so it also never has to guess the customer's language.
//
// Audience is "customer": articles marked 'all' or 'customer' only. Phone-only ('ai')
// and internal ('team') articles are excluded in SQL.

import type { SupabaseClient } from "npm:@supabase/supabase-js@2.57.4";
import { searchKnowledge, type KnowledgeSearchResult } from "./search.ts";
import {
  classifyEpistemicBoundary,
  recordEpistemicBoundary,
  type EpistemicTier,
} from "../ai-core/epistemicBoundary.ts";
import { excerptForCustomer } from "./text.ts";

export interface WrittenKnowledgeAnswer {
  /** The article's own wording, or null when the business has no confident answer. */
  text: string | null;
  articleId: string | null;
  tier: EpistemicTier;
}

const MAX_WRITTEN_CHARS = 800;

export function formatKnowledgeForWritten(result: KnowledgeSearchResult, tier: EpistemicTier): WrittenKnowledgeAnswer {
  if (tier !== "confident" || result.hits.length === 0) return { text: null, articleId: null, tier };
  const best = result.hits[0];
  const text = excerptForCustomer(best.summary || best.body, MAX_WRITTEN_CHARS);
  if (!text) return { text: null, articleId: null, tier: "no_coverage" };
  return { text, articleId: best.id, tier };
}

export async function answerKnowledgeForWritten(
  admin: SupabaseClient,
  userId: string,
  question: string,
  opts: { source?: "chat" | "sms" } = {},
): Promise<WrittenKnowledgeAnswer> {
  const result = await searchKnowledge(admin, userId, question, { audience: "customer", limit: 3 });
  const classification = classifyEpistemicBoundary(result, result.semantic);
  await recordEpistemicBoundary(admin, userId, question, classification, opts.source ?? "chat", null);
  return formatKnowledgeForWritten(result, classification.tier);
}
