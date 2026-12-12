// supabase/functions/demo-chat/index.ts
//
// Public, unauthenticated endpoint powering the "Talk to Sarah" widget.
// Routed through the Vireek AI Core: if Gemini fails (quota, invalid key,
// 400, outage) it automatically falls back to Groq, then Cerebras, then
// Cloudflare, then OpenRouter. Rate limiting, CORS, and input validation
// are unchanged from before.
//
// STREAMING: the reply is now sent back as Server-Sent Events instead of
// one JSON blob at the end. As soon as the model produces its first
// tokens they're flushed straight to the browser, so "Sarah" appears to
// type live instead of the UI sitting frozen until the whole answer is
// ready. Wire format, one JSON object per SSE "data:" line:
//   {"delta": "..."}                       - a chunk of reply text
//   {"done": true, "provider": "...", "model": "..."}  - stream finished
//   {"error": "..."}                       - something failed; stream ends
// Validation and rate-limit checks still happen up front and return a
// plain (non-streamed) JSON error response with the appropriate status,
// exactly like before — only the actual model answer streams.

import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import { askVireekAiStream, AiCoreError } from "../_shared/ai-core/index.ts";
import { dbRateLimiter } from "../_shared/http/rateLimit.ts";
import { getKillSwitchGuard } from "../_shared/flags/killSwitch.ts";
import { checkDemoGate } from "../_shared/demo/demoGate.ts";
import type { DemoErrorCode } from "../_shared/demo/demoPolicy.ts";
import { handleDemoChat } from "./handler.ts";

const CHAT_PER_MINUTE = 6;
const CHAT_PER_HOUR = 20;
const CHAT_GLOBAL_PER_DAY = 4000;

const admin = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", {
  auth: { persistSession: false, autoRefreshToken: false },
});
const limiter = dbRateLimiter({ rpc: (fn, args) => admin.rpc(fn, args) });
const kill = getKillSwitchGuard(admin);
// Secret, never shipped to browsers: the stored bucket key cannot be brute-forced back to an IPv4 address.
const salt = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

function classifyError(err: unknown): DemoErrorCode {
  if (err instanceof AiCoreError && err.code === "ALL_PROVIDERS_FAILED") return "ai_unavailable";
  return "internal";
}

Deno.serve((req: Request) =>
  handleDemoChat(req, {
    gate: (r) =>
      checkDemoGate(
        r,
        { limiter, salt, isStopped: () => kill.isStopped("public_demo") },
        "chat",
        { perMinute: CHAT_PER_MINUTE, perHour: CHAT_PER_HOUR, globalPerDay: CHAT_GLOBAL_PER_DAY },
      ),
    ask: (opts, onDelta) => askVireekAiStream(opts, onDelta),
    classifyError,
    log: (entry) => console.log(JSON.stringify({ fn: "demo-chat", ...entry })),
  })
);
