// Drafts an appeal from facts the database already holds. No customer name, address or phone
// is sent to the model. The result is a DRAFT: a person reviews, edits and sends it.
import { askVireekAi } from "./index.ts";

export interface AppealFacts {
  claim_reference: string;
  payer: string;
  job_type: string | null;
  denial_reason: string | null;
  requested_amount: string | null;
  submitted_on: string | null;
  attached_evidence: string[];
  missing_evidence: string[];
  language: "English" | "Persian" | "Spanish" | "French" | "German" | "Arabic" | "Hindi" | "Japanese" | "Chinese";
}

export const cleanDraft = (text: unknown): string | null => {
  const t = typeof text === "string" ? text.replace(/```[a-z]*|```/g, "").trim().slice(0, 6000) : "";
  return t.length >= 80 ? t : null;
};

export async function generateAppealDraft(facts: AppealFacts, accountId: string): Promise<string | null> {
  try {
    const result = await askVireekAi({
      task: "payer_appeal_draft",
      accountId,
      maxTokens: 900,
      temperature: 0.2,
      messages: [{ role: "user", content: `Claim facts (the only facts you may use):\n${JSON.stringify(facts, null, 2)}` }],
    });
    return cleanDraft(result.text);
  } catch (err) {
    console.error(JSON.stringify({ event: "payer_appeal_draft_ai_failed", error: err instanceof Error ? err.message : String(err) }));
    return null;
  }
}
