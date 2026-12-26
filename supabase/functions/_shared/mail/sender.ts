// supabase/functions/_shared/mail/sender.ts
//
// The single place that decides whether a platform email leaves from mail.vireek.com.
// Every Resend send goes through mailFetch(); with no MAIL_* secrets set it is a pure
// pass-through, so merging this code changes nothing until the owner switches it on.
//
// Secrets (all optional):
//   MAIL_FROM_EMAIL  address on mail.vireek.com (bare or "Name <a@mail.vireek.com>"; only the address is used)
//   MAIL_REPLY_TO    monitored mailbox that receives replies (mail.vireek.com itself has no inbox)
//   MAIL_STREAMS     comma-separated MailStream ids to move, or "*" for all of them
//
// Rules:
//   * Only the platform sender (RESEND_FROM_EMAIL, or the resend.dev fallback) is moved.
//     A tenant's own verified domain and a separate AUDIT_EMAIL_FROM are never touched.
//   * The display name is kept ("Acme via Vireek", "Vireek Billing", ...).
//   * Nothing moves unless BOTH MAIL_FROM_EMAIL and MAIL_REPLY_TO are valid.
//   * An existing reply_to (tenant inbox alias, lead address, ...) always wins.

import { MAIL_HOST } from "../../../../src/lib/hosts.ts";
import { isValidEmail } from "../messaging/emailSettings.ts";
import { failoverEnabled, withFailover } from "./failover.ts";

export const MAIL_STREAMS = [
  "analytics-digest",
  "audit",
  "auto-reply",
  "billing",
  "blog-newsletter",
  "change-calendar",
  "contact-sales",
  "email-campaigns",
  "executive-report",
  "inbox",
  "lead-marketplace",
  "money-recovered",
  "notify",
  "portal",
  "results-plan",
  "scheduled-reports",
  "shadow-digest",
  "status-notify",
  "subprocessor-notice",
  "talent-network",
  "team-invite",
  "trust-subscribe",
  "value-scoreboard",
] as const;

export type MailStream = (typeof MAIL_STREAMS)[number];

export type EnvReader = (key: string) => string | undefined;

// globalThis, not the bare `Deno` identifier: this module is also imported by vitest (Node).
const runtimeEnv: EnvReader = (key) =>
  (globalThis as { Deno?: { env: { get(name: string): string | undefined } } }).Deno?.env.get(key);

export interface MailConfig {
  fromAddress: string | null;
  replyTo: string | null;
  platformAddress: string | null;
  streams: ReadonlySet<string>;
}

const RESEND_ENDPOINTS = new Set(["https://api.resend.com/emails", "https://api.resend.com/emails/batch"]);

export function bareAddress(from: string): string {
  const open = from.lastIndexOf("<");
  return (open === -1 ? from : from.slice(open + 1).replace(">", "")).trim();
}

const domainOf = (address: string): string => address.slice(address.lastIndexOf("@") + 1).toLowerCase();

function withAddress(from: string, address: string): string {
  const open = from.lastIndexOf("<");
  const name = open === -1 ? "" : from.slice(0, open).trim();
  return name ? `${name} <${address}>` : address;
}

export function readMailConfig(env: EnvReader = runtimeEnv): MailConfig {
  const from = bareAddress(env("MAIL_FROM_EMAIL") ?? "");
  const replyTo = (env("MAIL_REPLY_TO") ?? "").trim();
  const platform = bareAddress(env("RESEND_FROM_EMAIL") ?? "").toLowerCase();
  const replyDomain = domainOf(replyTo);
  return {
    fromAddress: isValidEmail(from) && domainOf(from) === MAIL_HOST ? from.toLowerCase() : null,
    replyTo: isValidEmail(replyTo) && replyDomain !== MAIL_HOST && replyDomain !== "resend.dev" ? replyTo : null,
    platformAddress: platform || null,
    streams: new Set((env("MAIL_STREAMS") ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean)),
  };
}

export const isStreamEnabled = (config: MailConfig, stream: MailStream): boolean =>
  config.streams.has("*") || config.streams.has(stream);

type Message = Record<string, unknown>;

function hasReplyTo(message: Message): boolean {
  if (message.reply_to || message.replyTo) return true;
  const headers = message.headers;
  return !!headers && typeof headers === "object" && Object.keys(headers).some((k) => k.toLowerCase() === "reply-to");
}

/** Returns the same object when nothing has to change, so callers can detect a no-op. */
export function applyMailSender(message: Message, stream: MailStream, config: MailConfig): Message {
  if (typeof message.from !== "string") return message;
  let from = message.from;
  const address = bareAddress(from).toLowerCase();
  const isPlatform = address === config.platformAddress || domainOf(address) === "resend.dev";

  if (isPlatform && config.fromAddress && config.replyTo && isStreamEnabled(config, stream)) {
    from = withAddress(from, config.fromAddress);
  }

  const needsReplyTo = !!config.replyTo && domainOf(bareAddress(from)) === MAIL_HOST && !hasReplyTo(message);
  if (from === message.from && !needsReplyTo) return message;
  return { ...message, from, ...(needsReplyTo ? { reply_to: config.replyTo } : {}) };
}

/** Drop-in replacement for fetch() on the Resend send endpoints (single and batch). */
export function mailFetch(
  stream: MailStream,
  url: string,
  init: RequestInit,
  // Narrower than typeof fetch so callers can pass their own (url, init) wrapper, e.g. one with a timeout.
  fetchImpl: (url: string, init: RequestInit) => Promise<Response> = fetch,
  env: EnvReader = runtimeEnv,
): Promise<Response> {
  if (!RESEND_ENDPOINTS.has(url) || typeof init.body !== "string") return fetchImpl(url, init);

  const config = readMailConfig(env);
  if (config.streams.size > 0 && (!config.fromAddress || !config.replyTo)) {
    // Never log the values: only which one is unusable.
    console.warn(JSON.stringify({ event: "mail_subdomain_misconfigured", stream, from_ok: !!config.fromAddress, reply_to_ok: !!config.replyTo }));
  }

  let payload: unknown;
  try {
    payload = JSON.parse(init.body);
  } catch {
    return fetchImpl(url, init);
  }

  let changed = false;
  const rewrite = (item: unknown): unknown => {
    if (!item || typeof item !== "object") return item;
    const next = applyMailSender(item as Message, stream, config);
    if (next !== item) changed = true;
    return next;
  };
  const body = Array.isArray(payload) ? payload.map(rewrite) : rewrite(payload);
  const finalInit = changed ? { ...init, body: JSON.stringify(body) } : init;
  const sent = fetchImpl(url, finalInit);
  // Single sends only: batches belong to campaigns, which stay on Resend.
  if (Array.isArray(payload) || !failoverEnabled(env)) return sent;
  return sent.then((res) => withFailover(stream, finalInit, fetchImpl, env, res));
}
