// supabase/functions/_shared/emergency/escalationDispatch.ts
//
// Hands a flagged emergency call to the escalate-emergency edge function (on-call SMS/voice, escalation tiers,
// emergency incident) exactly once per call. Off unless EMERGENCY_AUTO_ESCALATE=on: if an external Database Webhook
// already calls escalate-emergency, turning this on would page twice. Never throws; never blocks the tool reply on a
// slow function (timeout). A failed attempt releases the claim so the next flag_emergency_call can retry.

export interface EscalationPayload {
  call_id: string;
  user_id: string;
  caller_phone?: string;
  caller_name?: string;
  summary?: string;
  contact_phone?: string;
  issue_description?: string;
  /** true = re-run for a call whose earlier escalation started but never finished (sweep). */
  force?: boolean;
}

export type DispatchResult = "disabled" | "already_dispatched" | "sent" | "failed";

export interface DispatchDeps {
  /** EMERGENCY_AUTO_ESCALATE value; only "on" enables. */
  mode: string | undefined;
  timeoutMs?: number;
  /** Atomic: true only for the one caller that set emergency_dispatched_at. */
  claim(callId: string, userId: string): Promise<boolean>;
  release(callId: string, userId: string): Promise<void>;
  invoke(payload: EscalationPayload, signal: AbortSignal): Promise<{ ok: boolean; status: number }>;
}

export async function dispatchEmergencyEscalation(deps: DispatchDeps, payload: EscalationPayload): Promise<DispatchResult> {
  if (deps.mode !== "on") return "disabled";
  let claimed = false;
  try {
    claimed = await deps.claim(payload.call_id, payload.user_id);
  } catch {
    return "failed";
  }
  if (!claimed) return "already_dispatched";
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), deps.timeoutMs ?? 4000);
  try {
    const r = await deps.invoke(payload, ctl.signal);
    if (r.ok) return "sent";
  } catch { /* fall through to release */ } finally {
    clearTimeout(timer);
  }
  try { await deps.release(payload.call_id, payload.user_id); } catch { /* best effort */ }
  return "failed";
}

interface AdminLike {
  from(table: string): any; // deno-lint-ignore no-explicit-any
}

/** Production wiring. `env` is Deno.env.get. Tenant-scoped on every write. */
export function createEscalationDeps(admin: AdminLike, env: (k: string) => string | undefined): DispatchDeps {
  return {
    mode: env("EMERGENCY_AUTO_ESCALATE"),
    async claim(callId, userId) {
      const { data, error } = await admin.from("calls")
        .update({ emergency_dispatched_at: new Date().toISOString() })
        .eq("id", callId).eq("user_id", userId).is("emergency_dispatched_at", null).select("id");
      if (error) throw error;
      return Array.isArray(data) && data.length > 0;
    },
    async release(callId, userId) {
      await admin.from("calls").update({ emergency_dispatched_at: null }).eq("id", callId).eq("user_id", userId);
    },
    async invoke(payload, signal) {
      const base = env("SUPABASE_URL");
      const key = env("SUPABASE_SERVICE_ROLE_KEY");
      if (!base || !key) return { ok: false, status: 0 };
      const headers: Record<string, string> = { "Content-Type": "application/json", Authorization: `Bearer ${key}` };
      const secret = env("ESCALATION_WEBHOOK_SECRET");
      if (secret) headers["X-Webhook-Secret"] = secret;
      const res = await fetch(`${base.replace(/\/$/, "")}/functions/v1/escalate-emergency`, { method: "POST", headers, body: JSON.stringify(payload), signal });
      return { ok: res.ok, status: res.status };
    },
  };
}
