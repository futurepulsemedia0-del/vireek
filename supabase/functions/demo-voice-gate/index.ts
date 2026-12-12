// supabase/functions/demo-voice-gate/index.ts
//
// Public admission gate for the in-browser "Talk to Sarah" voice demo. Limits below are mirrored in
// docs/security/rate-limit-registry.json. Voice costs real money per minute, so every failure mode is closed.

import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import { dbRateLimiter } from "../_shared/http/rateLimit.ts";
import { getKillSwitchGuard } from "../_shared/flags/killSwitch.ts";
import { checkDemoGate } from "../_shared/demo/demoGate.ts";
import { handleVoiceGate } from "./handler.ts";

const VOICE_PER_MINUTE = 2;
const VOICE_PER_HOUR = 4;
const VOICE_GLOBAL_PER_DAY = 300;
const VOICE_MAX_SECONDS = 120;

const admin = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", {
  auth: { persistSession: false, autoRefreshToken: false },
});
const limiter = dbRateLimiter({ rpc: (fn, args) => admin.rpc(fn, args) });
const kill = getKillSwitchGuard(admin);
const salt = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

Deno.serve((req: Request) =>
  handleVoiceGate(req, {
    gate: (r) =>
      checkDemoGate(
        r,
        { limiter, salt, isStopped: () => kill.isStopped("public_demo") },
        "voice",
        { perMinute: VOICE_PER_MINUTE, perHour: VOICE_PER_HOUR, globalPerDay: VOICE_GLOBAL_PER_DAY },
      ),
    maxDurationSeconds: VOICE_MAX_SECONDS,
    log: (entry) => console.log(JSON.stringify({ fn: "demo-voice-gate", ...entry })),
  })
);
