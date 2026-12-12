// supabase/functions/demo-voice-gate/handler.ts
//
// Admission check the browser calls BEFORE starting the Vapi web call of the public voice demo.
// It is a per-client / global budget gate plus kill switch for OUR UI. It cannot be a hard security boundary on
// its own: the Vapi public key and demo assistant id ship in the web bundle, so someone can bypass this gate and
// talk to Vapi directly. The hard ceiling must be configured in Vapi (see docs/runbooks/public-demo.md).

import { demoErrorResponse } from "../_shared/demo/demoPolicy.ts";
import type { DemoGateResult } from "../_shared/demo/demoGate.ts";

export const VOICE_CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

export interface VoiceGateDeps {
  gate: (req: Request) => Promise<DemoGateResult>;
  maxDurationSeconds: number;
  log: (entry: Record<string, unknown>) => void;
}

export async function handleVoiceGate(req: Request, deps: VoiceGateDeps): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { status: 200, headers: VOICE_CORS_HEADERS });
  if (req.method !== "POST") return demoErrorResponse("method_not_allowed", VOICE_CORS_HEADERS);
  try {
    const gate = await deps.gate(req);
    if (!gate.allowed) {
      deps.log({ event: "demo_voice_rejected", code: gate.code });
      return demoErrorResponse(gate.code, VOICE_CORS_HEADERS, gate.retryAfter);
    }
    deps.log({ event: "demo_voice_admitted" });
    return new Response(JSON.stringify({ ok: true, max_duration_seconds: deps.maxDurationSeconds }), {
      status: 200,
      headers: { ...VOICE_CORS_HEADERS, "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  } catch {
    return demoErrorResponse("internal", VOICE_CORS_HEADERS);
  }
}
