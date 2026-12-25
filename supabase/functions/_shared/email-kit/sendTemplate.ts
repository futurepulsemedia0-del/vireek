import { mailFetch } from "../mail/sender.ts";
import { brandedFrom, type EmailBrand } from "../branding/brand.ts";
import { renderSkeleton, type SkeletonData } from "./renderSkeleton.ts";
import { TEMPLATES } from "./templates/index.ts";

export interface AdminClient {
  // Structural subset of the Supabase service-role client.
  // deno-lint-ignore no-explicit-any
  from(table: string): any;
  // deno-lint-ignore no-explicit-any
  rpc(fn: string, args: Record<string, unknown>): any;
}

export interface SendInput {
  key: string;
  to: string;
  data: SkeletonData;
  accountOwnerId?: string | null;
  locale?: string | null;
  brand?: EmailBrand;
  attachments?: Array<{ filename: string; content: string }>;
  /** Marketing only: the caller must have verified recorded consent and built a one-click link. */
  marketing?: { consented: boolean; unsubscribeUrl: string };
}

export type SendResult = { status: "sent" | "duplicate" | "suppressed" | "failed"; error?: string };
type Env = (name: string) => string | undefined;
const denoEnv: Env = (n) => (globalThis as { Deno?: { env: { get(k: string): string | undefined } } }).Deno?.env.get(n);

export function commonVars(env: Env): SkeletonData {
  const site = (env("SITE_URL") ?? "https://app.vireek.com").replace(/\/$/, "");
  const feedback = env("EMAIL_FEEDBACK_URL");
  return {
    asset_url: (env("EMAIL_ASSET_URL") ?? `${site}/email-assets`).replace(/\/$/, ""),
    help_url: env("EMAIL_HELP_URL") ?? `${site}/help`,
    terms_url: env("EMAIL_TERMS_URL") ?? `${site}/terms`,
    privacy_url: env("EMAIL_PRIVACY_URL") ?? `${site}/privacy`,
    preferences_url: env("EMAIL_PREFERENCES_URL") ?? `${site}/dashboard/settings`,
    company_legal_name: env("COMPANY_LEGAL_NAME"),
    company_postal_address: env("COMPANY_POSTAL_ADDRESS"),
    app_store_url: env("APP_STORE_URL"),
    play_store_url: env("PLAY_STORE_URL"),
    feedback_yes_url: feedback ? `${feedback}?v=yes` : undefined,
    feedback_no_url: feedback ? `${feedback}?v=no` : undefined,
  };
}

export async function sendTemplate(
  admin: AdminClient,
  input: SendInput,
  deps: { env?: Env; fetch?: typeof fetch } = {},
): Promise<SendResult> {
  const env = deps.env ?? denoEnv;
  const t = TEMPLATES[input.key];
  if (!t) return { status: "failed", error: "unknown_template" };
  const to = input.to.trim().toLowerCase();
  if (!/^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/.test(to)) return { status: "failed", error: "invalid_recipient" };
  const isMarketing = t.category === "marketing";
  if (isMarketing && !(input.marketing?.consented && input.accountOwnerId)) return { status: "suppressed", error: "no_consent" };

  // Security mail is never suppressible. Unsubscribes block marketing only; bounces and complaints block the rest.
  if (t.category !== "security" && input.accountOwnerId) {
    const { data, error } = await admin.from("email_suppressions").select("reason").eq("user_id", input.accountOwnerId).eq("email", to).maybeSingle();
    if (error) return { status: "failed", error: "suppression_lookup_failed" };
    if (data && (isMarketing || data.reason !== "unsubscribe")) return { status: "suppressed" };
  }

  const apiKey = env("RESEND_API_KEY");
  if (!apiKey) return { status: "failed", error: "email_not_configured" };

  // Render before claiming, so a data mistake never leaves a stuck claim.
  let subject: string;
  let mail: { html: string; text: string };
  let dedupe: string;
  try {
    const copy = t.copy.en(input.data);
    subject = copy.subject.replace(/[\r\n]+/g, " ");
    const vars: SkeletonData = { ...commonVars(env), ...input.data, ...copy, email: to };
    if (isMarketing) vars.preferences_url = input.marketing!.unsubscribeUrl;
    mail = renderSkeleton(t.skeleton, vars);
    dedupe = `${t.key}:${input.accountOwnerId ?? "platform"}:${to}:${t.dedupeKey(input.data)}`;
  } catch (e) {
    return { status: "failed", error: e instanceof Error ? e.message : "render_failed" };
  }

  const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(dedupe))))
    .map((b) => b.toString(16).padStart(2, "0")).join("");
  const claim = await admin.rpc("claim_email_send", { p_key: hash, p_template: t.key, p_owner: input.accountOwnerId ?? null });
  if (claim.error) return { status: "failed", error: "claim_failed" };
  if (claim.data !== true) return { status: "duplicate" };

  const finish = (status: "sent" | "failed") => admin.rpc("finish_email_send", { p_key: hash, p_status: status });
  try {
    const res = await mailFetch(t.stream, "https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", "Idempotency-Key": hash },
      body: JSON.stringify({
        from: brandedFrom(input.brand, env("RESEND_FROM_EMAIL") ?? "Vireek <onboarding@resend.dev>"),
        to: [to],
        subject,
        html: mail.html,
        text: mail.text,
        ...(input.brand?.replyTo ? { reply_to: input.brand.replyTo } : {}),
        ...(input.attachments ? { attachments: input.attachments } : {}),
        ...(isMarketing ? { headers: { "List-Unsubscribe": `<${input.marketing!.unsubscribeUrl}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } } : {}),
      }),
    }, deps.fetch ?? fetch, env);
    await finish(res.ok ? "sent" : "failed");
    return res.ok ? { status: "sent" } : { status: "failed", error: `provider_${res.status}` };
  } catch {
    await finish("failed");
    return { status: "failed", error: "network" };
  }
}
