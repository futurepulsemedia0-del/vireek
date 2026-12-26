// supabase/functions/_shared/ai-core/callIntelligence.ts
//
// Post-call analysis: turns a raw transcript into structured business
// intelligence (call_score, lead_score, intent, booking_outcome, missed
// opportunity, recommended follow-up) and finally gives real values to
// `calls.sentiment`, which was in the schema and wired into
// CallsPage.tsx's filter/sort/display but never actually set by anything
// until now.
//
// Called once per call from vapi-webhook's end-of-call-report handler.
// Never throws — a failure here must not block the underlying calls-row
// upsert, since this is enrichment, not the source of truth for the call.

import { askVireekAi } from "./index.ts";
import { analyzeTranscript } from "../call-scoring/analyze.ts";
import type { CallIntelligence } from "../call-scoring/normalize.ts";

export type { CallIntelligence };

export async function analyzeCallIntelligence(
  transcript: string,
  summary: string | null,
  opts: { accountId?: string } = {},
): Promise<CallIntelligence | null> {
  const out = await analyzeTranscript(transcript, summary, { accountId: opts.accountId, source: "call_intelligence_inline" });
  return out.ok ? out.data : null; // caller keeps whatever it already had; call-score-backfill retries what is still unscored
}
