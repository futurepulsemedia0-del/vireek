// supabase/functions/_shared/inbound-email/core.ts
//
// Pure inbound-mail logic for email-webhook: recipient routing, payload normalisation and the
// Resend "received email" lookup. No Deno / npm imports, so Vitest runs it unchanged.

import { extractEmailAddress, sanitizeHeaderValue, sanitizeInboundText } from "../fm-ingest/sanitize.ts";

export const MAX_BODY_BYTES = 5_000_000;
export const MAX_TEXT_CHARS = 200_000;
export const MAX_HTML_CHARS = 500_000;
/** Upper bound of tenants one message can fan out to. */
export const MAX_ALIASES = 10;
const RESEND_TIMEOUT_MS = 10_000;

export interface InboundEmail {
  recipients: string[];
  from: string;
  fromName: string | null;
  subject: string | null;
  text: string;
  html: string | null;
  headers: Record<string, string> | null;
  /** DMARC verdict computed by the receiving server; null when the provider gives none. */
  dmarc: string | null;
}

export interface AliasTarget {
  /** e.g. "a1b2c3d4e5f6+fm" */
  localPart: string;
  /** e.g. "a1b2c3d4e5f6" */
  token: string;
}

const str = (v: unknown): string => (typeof v === "string" ? v : "");
const record = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

/** Every address in strings / arrays such as "Name <a@b.co>, c@d.co", lower-cased, in order. */
export function collectAddresses(...values: unknown[]): string[] {
  const out: string[] = [];
  for (const value of values.flat()) {
    const s = str(value).slice(0, 4000);
    const angled = [...s.matchAll(/<([^<>]+)>/g)].map((m) => m[1]);
    for (const part of angled.length ? angled : s.split(/[,;]/)) {
      const address = extractEmailAddress(part);
      if (address && !out.includes(address)) out.push(address);
    }
  }
  return out;
}

/**
 * Recipients that are tenant aliases on our inbound domain, one per token (a "+tag" variant wins).
 * An empty domain accepts any domain (legacy relay on a project without INBOUND_EMAIL_DOMAIN).
 */
export function selectAliases(recipients: readonly string[], inboundDomain: string | null | undefined): AliasTarget[] {
  const domain = str(inboundDomain).trim().toLowerCase();
  const byToken = new Map<string, AliasTarget>();
  for (const address of recipients) {
    const at = address.lastIndexOf("@");
    if (at < 1 || (domain && address.slice(at + 1) !== domain)) continue;
    const localPart = address.slice(0, at);
    const token = localPart.split("+")[0];
    if (!token) continue;
    const seen = byToken.get(token);
    if (!seen || (!seen.localPart.includes("+") && localPart.includes("+"))) byToken.set(token, { localPart, token });
    if (byToken.size >= MAX_ALIASES) break;
  }
  return [...byToken.values()];
}

function senderName(raw: string): string | null {
  const match = raw.match(/^\s*"?([^"<]*?)"?\s*</);
  return (match && sanitizeHeaderValue(match[1], 120)) || null;
}

/** Postgres rejects NUL in text, which would otherwise make the provider retry forever. */
const clip = (s: string, max: number): string => s.replace(/\u0000/g, "").slice(0, max);

function body(text: unknown, html: unknown): { text: string; html: string | null } {
  const rawHtml = str(html) ? clip(str(html), MAX_HTML_CHARS) : null;
  const plain = str(text) || (rawHtml ? sanitizeInboundText(rawHtml, { html: true, maxChars: MAX_TEXT_CHARS }).text : "");
  return { text: clip(plain, MAX_TEXT_CHARS), html: rawHtml };
}

function headerMap(raw: unknown): Record<string, string> | null {
  const entries = Object.entries(record(raw))
    .filter((e): e is [string, string] => typeof e[1] === "string")
    .map(([k, v]) => [k.toLowerCase(), v] as const);
  return entries.length ? Object.fromEntries(entries) : null;
}

/** The already-normalised shape a custom relay posts: { to, from, from_name?, subject?, text?, html?, headers? }. */
export function fromRelayPayload(payload: unknown): InboundEmail | null {
  const p = record(payload);
  const rawFrom = str(p.from);
  const from = collectAddresses(rawFrom)[0];
  if (!from) return null;
  return {
    recipients: collectAddresses(p.to),
    from,
    fromName: sanitizeHeaderValue(p.from_name, 120) || senderName(rawFrom),
    subject: sanitizeHeaderValue(p.subject) || null,
    ...body(p.text, p.html),
    headers: headerMap(p.headers),
    dmarc: null,
  };
}

/** Merges the metadata-only email.received event with the retrieved message. */
export function fromResend(eventData: unknown, message: unknown): InboundEmail | null {
  const e = record(eventData);
  const m = record(message);
  const headers = headerMap(m.headers);
  const rawFrom = headers?.from || str(m.from) || str(e.from);
  const from = collectAddresses(str(m.from) || str(e.from))[0] ?? collectAddresses(rawFrom)[0];
  if (!from) return null;
  return {
    // received_for first: it names our alias when a customer's mailbox auto-forwards to it.
    recipients: collectAddresses(e.received_for, m.received_for, e.to, m.to, e.cc, m.cc, e.bcc, m.bcc),
    from,
    fromName: senderName(rawFrom),
    subject: sanitizeHeaderValue(m.subject ?? e.subject) || null,
    ...body(m.text, m.html),
    headers,
    dmarc: str(record(m.authentication).dmarc) || null,
  };
}

export async function fetchReceivedEmail(emailId: string, apiKey: string, fetchFn: typeof fetch = fetch): Promise<unknown> {
  if (!/^[A-Za-z0-9-]{8,80}$/.test(emailId)) throw new Error("invalid email id");
  const res = await fetchFn(`https://api.resend.com/emails/receiving/${emailId}?html_format=cid`, {
    headers: { Authorization: `Bearer ${apiKey}` },
    signal: AbortSignal.timeout(RESEND_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`resend retrieve failed: ${res.status}`);
  return await res.json();
}
