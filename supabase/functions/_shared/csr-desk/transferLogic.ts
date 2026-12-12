// supabase/functions/_shared/csr-desk/transferLogic.ts
// Pure logic for csr-call-transfer (no I/O, no Deno APIs) so Vitest can pin it.

import type { SchemaLike } from "../http/zodRequest.ts";

export const TRANSFER_PERMISSION = "can_view_all_jobs";
export const TRANSFER_USER_LIMIT = { limit: 20, windowSeconds: 60 } as const;
/** One transfer attempt per call per window: the atomic limiter bucket doubles as a double-submit guard. */
export const TRANSFER_CALL_LIMIT = { limit: 1, windowSeconds: 20 } as const;
export const VAPI_TIMEOUT_MS = 8_000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const E164 = /^\+[1-9]\d{7,14}$/;

export type TransferTarget = { type: "forwarding" } | { type: "team_member"; id: string };
export interface TransferBody { call_id: string; target: TransferTarget }

type Issue = { path: (string | number)[]; message: string; code?: string };

export const transferBodySchema: SchemaLike<TransferBody> = {
  safeParse(input: unknown) {
    const issues: Issue[] = [];
    const o = input && typeof input === "object" && !Array.isArray(input) ? (input as Record<string, unknown>) : null;
    if (!o) return { success: false, error: { issues: [{ path: [], message: "Body must be an object." }] } };
    const extra = Object.keys(o).filter((k) => k !== "call_id" && k !== "target");
    if (extra.length) issues.push({ path: [], code: "unrecognized_keys", message: "Unknown field(s).", keys: extra } as Issue);
    if (typeof o.call_id !== "string" || !UUID.test(o.call_id)) issues.push({ path: ["call_id"], message: "call_id must be a UUID." });
    const t = o.target && typeof o.target === "object" && !Array.isArray(o.target) ? (o.target as Record<string, unknown>) : null;
    let target: TransferTarget | null = null;
    if (!t) issues.push({ path: ["target"], message: "target is required." });
    else if (t.type === "forwarding") {
      if (Object.keys(t).length !== 1) issues.push({ path: ["target"], message: "Unexpected target fields." });
      else target = { type: "forwarding" };
    } else if (t.type === "team_member") {
      if (Object.keys(t).some((k) => k !== "type" && k !== "id")) issues.push({ path: ["target"], message: "Unexpected target fields." });
      else if (typeof t.id !== "string" || !UUID.test(t.id)) issues.push({ path: ["target", "id"], message: "target.id must be a UUID." });
      else target = { type: "team_member", id: t.id };
    } else issues.push({ path: ["target", "type"], message: "Unknown target type." });
    if (issues.length || !target) return { success: false, error: { issues } };
    return { success: true, data: { call_id: o.call_id as string, target } };
  },
};

/** Strict: only an explicit E.164, or a plain 10/11-digit NANP number. Anything else is rejected, never guessed. */
export function toE164(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (E164.test(trimmed)) return trimmed;
  const digits = trimmed.replace(/\D/g, "");
  if (/^[2-9]\d{9}$/.test(digits)) return `+1${digits}`;
  if (/^1[2-9]\d{9}$/.test(digits)) return `+${digits}`;
  return null;
}

/**
 * The control URL comes from the provider's response, but it is still fetched server-side with no auth, so it must
 * be https, a named host (no IP literal, no credentials, no port) under the provider's domain.
 * ASSUMED: Vapi's monitor.controlUrl host ends with ".vapi.ai" (not verified against a live call in this snapshot).
 */
export function isAllowedControlUrl(raw: unknown, suffixes: readonly string[] = [".vapi.ai"]): raw is string {
  if (typeof raw !== "string" || raw.length > 2048) return false;
  let u: URL;
  try { u = new URL(raw); } catch { return false; }
  if (u.protocol !== "https:" || u.username || u.password || u.port) return false;
  const host = u.hostname.toLowerCase();
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host) || host.includes(":")) return false;
  return suffixes.some((s) => host.endsWith(s.toLowerCase()));
}

export interface ClaimRow { claimed_by: string; expires_at: string }

/** Another person is actively working this call (claim not expired and not ours). */
export function claimedByOther(claim: ClaimRow | null | undefined, userId: string, nowMs: number): boolean {
  if (!claim) return false;
  const exp = Date.parse(claim.expires_at);
  if (Number.isNaN(exp) || exp <= nowMs) return false;
  return claim.claimed_by !== userId;
}

/** Customer-safe message for a provider failure; the raw detail goes to the audit row only. */
export function publicTransferError(): string {
  return "Could not transfer the call. It may have just ended. Check the call and try again.";
}
