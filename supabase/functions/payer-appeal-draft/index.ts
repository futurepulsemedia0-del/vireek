// supabase/functions/payer-appeal-draft/index.ts
// Runs with the CALLER's JWT only. get_payer_claim_pipeline() enforces tenant and billing permission.
import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import { generateAppealDraft, type AppealFacts } from "../_shared/ai-core/payerAppealDraft.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const LANGUAGES: Record<string, AppealFacts["language"]> = {
  en: "English", fa: "Persian", es: "Spanish", fr: "French", de: "German", ar: "Arabic", hi: "Hindi", ja: "Japanese", zh: "Chinese",
};

interface Row {
  id: string; payer_name: string; service_type: string | null; claim_status: string; denial_reason: string | null;
  authorization_number: string | null; requested_amount_cents: number | null; approved_amount_cents: number | null;
  submitted_at: string | null; appeal_submitted_at: string | null; required_docs: string[];
  has_photos: boolean; has_report: boolean; has_invoice: boolean;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 200, headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);
  try {
    const db = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_ANON_KEY") ?? "", {
      auth: { persistSession: false },
      global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
    });
    const { data: { user } } = await db.auth.getUser();
    if (!user) return json({ error: "Not authenticated." }, 401);

    const body = (await req.json().catch(() => ({}))) as { claim_id?: unknown; language?: unknown };
    if (typeof body.claim_id !== "string" || !/^[0-9a-f-]{36}$/i.test(body.claim_id)) return json({ error: "Invalid claim." }, 400);

    const [{ data: rows, error }, { data: owner }] = await Promise.all([
      db.rpc("get_payer_claim_pipeline"),
      db.rpc("get_account_owner_id"),
    ]);
    if (error) return json({ error: "Not allowed." }, 403);
    const c = ((rows ?? []) as Row[]).find((r) => r.id === body.claim_id);
    if (!c) return json({ error: "Claim not found." }, 404);
    if (c.claim_status !== "denied" || c.appeal_submitted_at) return json({ error: "This claim is not an open denial." }, 409);

    const present: Record<string, boolean> = { photos: c.has_photos, report: c.has_report, invoice: c.has_invoice, coverage: !!c.authorization_number };
    const cents = c.requested_amount_cents ?? c.approved_amount_cents;
    const draft = await generateAppealDraft({
      claim_reference: c.authorization_number ?? c.id.slice(0, 8),
      payer: c.payer_name,
      job_type: c.service_type,
      denial_reason: c.denial_reason,
      requested_amount: cents === null ? null : `$${(cents / 100).toFixed(2)}`,
      submitted_on: c.submitted_at?.slice(0, 10) ?? null,
      attached_evidence: Object.keys(present).filter((k) => present[k]),
      missing_evidence: c.required_docs.filter((k) => !present[k]),
      language: LANGUAGES[String(body.language ?? "en").slice(0, 2)] ?? "English",
    }, String(owner ?? user.id));
    return draft ? json({ draft }) : json({ error: "The draft service is unavailable." }, 502);
  } catch (err) {
    console.error(JSON.stringify({ event: "payer_appeal_draft_failed", error: err instanceof Error ? err.message : String(err) }));
    return json({ error: "Could not create the draft." }, 500);
  }
});
