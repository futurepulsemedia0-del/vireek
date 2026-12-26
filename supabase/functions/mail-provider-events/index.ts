// Bounce and spam reports from the fallback providers. Feeds public.mail_blocklist.
// Auth: MAIL_WEBHOOK_SECRET, as a Bearer token (Brevo) or as the Basic-auth password (Mailjet).
import { createClient } from "npm:@supabase/supabase-js@2";
import { isAuthorized, parseEvents } from "./events.ts";

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("method not allowed", { status: 405 });
  const secret = Deno.env.get("MAIL_WEBHOOK_SECRET") ?? "";
  if (secret.length < 32) return new Response("not configured", { status: 503 });
  if (!isAuthorized(req.headers.get("authorization"), secret)) return new Response("unauthorized", { status: 401 });

  const raw = await req.text();
  if (raw.length > 1_000_000) return new Response("too large", { status: 413 });
  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return new Response("bad request", { status: 400 });
  }

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  for (const e of parseEvents(payload)) {
    const { error } = await admin.rpc("mail_block", { p_email: e.email, p_reason: e.reason, p_provider: e.provider });
    // A non-2xx answer makes the provider deliver the event again.
    if (error) return new Response("temporary failure", { status: 500 });
  }
  return new Response("ok");
});
