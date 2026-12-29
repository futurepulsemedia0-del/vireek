// POST { event_key, channel, language, variables } -> { subject, body }. Writes nothing.
import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import { askVireekAi } from "../_shared/ai-core/index.ts";
import { dbRateLimiter } from "../_shared/http/rateLimit.ts";
import { requireSignedInUser } from "../_shared/http/userAuth.ts";
import { buildDraftPrompt, parseDraftOutput, parseRequest } from "../_shared/message-templates/draft.ts";
import { loadSettings } from "../_shared/reputation/sync.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 200, headers: cors });
  if (req.method !== "POST") return json({ error: "METHOD_NOT_ALLOWED" }, 405);

  const auth = await requireSignedInUser(req, { responseHeaders: cors, fn: "message-template-draft" });
  if (!auth.ok) return auth.response;

  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    // User-scoped client: permission and account owner come from the same SQL the RLS policies use.
    const asUser = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: auth.authHeader } },
      auth: { persistSession: false },
    });
    const [allowed, owner] = await Promise.all([
      asUser.rpc("message_templates_has_permission", { p_permission: "can_edit_business_profile" }),
      asUser.rpc("get_account_owner_id"),
    ]);
    if (allowed.data !== true || typeof owner.data !== "string") return json({ error: "FORBIDDEN" }, 403);

    const input = parseRequest(await req.json().catch(() => null));
    if (!input) return json({ error: "INVALID_INPUT" }, 400);

    const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
    const limit = await dbRateLimiter(admin).hit(`template-draft:${owner.data}`, 30, 3600);
    if (!limit.allowed) return json({ error: "RATE_LIMITED" }, 429);

    const [settings, profile] = await Promise.all([
      loadSettings(admin, owner.data),
      admin.from("profiles").select("company_name").eq("id", owner.data).maybeSingle(),
    ]);
    const result = await askVireekAi({
      task: "message_template_draft",
      jsonMode: true,
      maxTokens: 900,
      temperature: 0.5,
      timeoutMs: 20_000,
      messages: [{
        role: "user",
        content: buildDraftPrompt(input, { businessName: profile.data?.company_name ?? "our team", brandVoice: settings.brand_voice }),
      }],
    });
    const draft = parseDraftOutput(result.text, input.channel);
    return draft ? json(draft) : json({ error: "BAD_OUTPUT" }, 502);
  } catch (e) {
    console.error(JSON.stringify({ event: "template_draft_failed", error: e instanceof Error ? e.message : String(e) }));
    return json({ error: "UNAVAILABLE" }, 503);
  }
});
