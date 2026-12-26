// Live price guard: checks each final assistant transcript line during the call and, in "enforce" mode,
// makes the assistant retract a wrong figure through Vapi live call control. Never throws.
import { parseLiveEvent, type LiveMessageLike } from "../live-calls/logic.ts";
import { extractAmounts, findUngroundedQuotes, type GuardItem } from "./engine.ts";

export const DEFAULT_CORRECTION =
  "Sorry, let me correct that. Please don't rely on the figure I just mentioned. Our team will confirm the exact price for you.";
const MAX_CORRECTIONS_PER_CALL = 2;

export interface GuardMessage extends LiveMessageLike {
  call?: { id?: string; monitor?: { controlUrl?: string } };
}

export interface GuardDeps {
  getEnv(name: string): string | undefined;
  fetch: typeof fetch;
}

// deno-lint-ignore no-explicit-any
type Admin = any;
type ResolveTenant<M> = (admin: Admin, message: M, requestId: string) => Promise<{ userId: string; afterHoursFee?: number | string | null } | null>;

/** Only ever POST to Vapi's own control host. */
function safeControlUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  try {
    const url = new URL(raw);
    return url.protocol === "https:" && url.hostname.endsWith(".vapi.ai") ? url.toString() : null;
  } catch {
    return null;
  }
}

async function sendCorrection(deps: GuardDeps, message: GuardMessage, callId: string, content: string): Promise<boolean> {
  let controlUrl = safeControlUrl(message.call?.monitor?.controlUrl);
  const key = deps.getEnv("VAPI_PRIVATE_KEY");
  if (!controlUrl && key) {
    const res = await deps.fetch(`https://api.vapi.ai/call/${encodeURIComponent(callId)}`, {
      headers: { Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(3000),
    });
    if (res.ok) controlUrl = safeControlUrl(((await res.json()) as GuardMessage["call"])?.monitor?.controlUrl);
  }
  if (!controlUrl) return false;
  const res = await deps.fetch(controlUrl, {
    method: "POST",
    redirect: "error",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type: "say", content, endCallAfterSpoken: false }),
    signal: AbortSignal.timeout(3000),
  });
  return res.ok;
}

export async function runPriceGuard<M extends GuardMessage>(
  admin: Admin,
  message: M,
  requestId: string,
  resolveTenant: ResolveTenant<M>,
  deps: GuardDeps,
): Promise<void> {
  try {
    if (deps.getEnv("PRICE_GUARD_DISABLED") === "1") return;
    const event = parseLiveEvent(message);
    const callId = message.call?.id;
    if (!callId || event?.kind !== "line" || event.role !== "assistant") return;
    if (extractAmounts(event.text).length === 0) return; // no database work for ordinary speech

    const tenant = await resolveTenant(admin, message, requestId);
    if (!tenant) return;
    const userId = tenant.userId;

    const [settings, book, lookups, plans] = await Promise.all([
      admin.from("price_guard_settings").select("mode, correction_message").eq("user_id", userId).maybeSingle(),
      admin.from("price_book_items").select("pricing_model, price_cents, price_max_cents").eq("user_id", userId).eq("active", true),
      admin.from("price_lookup_log").select("matched_items").eq("user_id", userId).eq("external_call_id", callId),
      admin.from("membership_plans").select("price_cents").eq("user_id", userId).eq("active", true),
    ]);
    // Never correct a caller on incomplete data.
    const failed = [settings, book, lookups, plans].find((r) => r.error);
    if (failed) throw new Error(failed.error.message);
    const mode: string = settings.data?.mode ?? "shadow";
    if (mode === "off") return;

    const looked = ((lookups.data ?? []) as { matched_items: GuardItem[] | null }[]).flatMap((r) => r.matched_items ?? []);
    const items: GuardItem[] = [...((book.data ?? []) as GuardItem[]), ...looked];
    if (items.length === 0) return;
    const fee = Math.round(Number(tenant.afterHoursFee ?? 0) * 100);
    const extra = [
      ...((plans.data ?? []) as { price_cents: number }[]).map((p) => p.price_cents),
      ...(fee > 0 ? [fee] : []),
    ];

    const bad = findUngroundedQuotes(event.text, items, extra);
    if (bad.length === 0) return;

    // The unique key (user, call, amount) makes webhook retries and repeated lines a no-op.
    const claimed: string[] = [];
    for (const amount of bad.slice(0, 5)) {
      const ins = await admin.from("price_guard_events")
        .insert({ user_id: userId, vapi_call_id: callId, stated_cents: amount.cents, mode })
        .select("id").maybeSingle();
      if (ins.data?.id) claimed.push(ins.data.id);
      else if (ins.error && ins.error.code !== "23505") throw new Error(ins.error.message);
    }
    if (claimed.length === 0 || mode !== "enforce") return;

    const prior = await admin.from("price_guard_events").select("id", { count: "exact", head: true })
      .eq("user_id", userId).eq("vapi_call_id", callId).eq("outcome", "corrected");
    if (prior.error || (prior.count ?? 0) >= MAX_CORRECTIONS_PER_CALL) return;

    const sent = await sendCorrection(deps, message, callId, settings.data?.correction_message || DEFAULT_CORRECTION)
      .catch(() => false);
    await admin.from("price_guard_events").update({ outcome: sent ? "corrected" : "failed" }).in("id", claimed);
    console.log(JSON.stringify({ event: "price_guard_correction", request_id: requestId, sent, amounts: claimed.length }));
  } catch (error) {
    console.error(JSON.stringify({ event: "price_guard_failed", request_id: requestId, error: error instanceof Error ? error.message : String(error) }));
  }
}
