// supabase/functions/_shared/mail/failover.ts
//
// When Resend refuses a send because the daily or monthly quota is used up, send the same
// message through Brevo, then Mailjet. Off unless MAIL_FAILOVER=on.
//
// Deliberately narrow: rate limits, 5xx, timeouts, bad requests and bad keys are returned
// to the caller untouched. Only the platform sender moves (tenant domains are verified at
// Resend only), marketing streams never move, and any doubt means "do not send".

type Env = (key: string) => string | undefined;
type Fetch = (url: string, init: RequestInit) => Promise<Response>;
type Provider = "brevo" | "mailjet";

const MARKETING = new Set(["email-campaigns", "blog-newsletter"]);
const KNOWN_FIELDS = new Set(["from", "to", "cc", "bcc", "subject", "html", "text", "reply_to", "headers", "attachments"]);
const QUOTA_ERRORS = new Set(["daily_quota_exceeded", "monthly_quota_exceeded"]);

interface Address { email: string; name?: string }
export interface Mail {
  from: Address;
  to: Address[];
  cc: Address[];
  bcc: Address[];
  replyTo: Address[];
  subject: string;
  html?: string;
  text?: string;
  headers: Record<string, string>;
  attachments: { filename: string; content: string }[];
}

export const failoverEnabled = (env: Env): boolean => env("MAIL_FAILOVER") === "on";

export function parseAddress(value: string): Address {
  const m = /^\s*(.*?)\s*<([^<>]+)>\s*$/.exec(value);
  if (!m) return { email: value.trim() };
  const name = m[1].replace(/^"(.*)"$/, "$1");
  return name ? { email: m[2].trim(), name } : { email: m[2].trim() };
}

const addresses = (v: unknown): Address[] =>
  (Array.isArray(v) ? v : v ? [v] : []).filter((x): x is string => typeof x === "string").map(parseAddress);

/** null means this message must stay with Resend. */
export function toPortableMail(body: unknown, env: Env): Mail | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const m = body as Record<string, unknown>;
  if (Object.keys(m).some((k) => !KNOWN_FIELDS.has(k))) return null;
  if (typeof m.from !== "string" || typeof m.subject !== "string") return null;

  const from = parseAddress(m.from);
  const platform = [env("RESEND_FROM_EMAIL"), env("MAIL_FROM_EMAIL")]
    .filter((v): v is string => !!v).map((v) => parseAddress(v).email.toLowerCase());
  if (!platform.includes(from.email.toLowerCase())) return null;

  const headers: Record<string, string> = {};
  let replyTo = addresses(m.reply_to);
  for (const [key, value] of Object.entries((m.headers ?? {}) as Record<string, unknown>)) {
    if (typeof value !== "string") return null;
    // Anything with an unsubscribe header is marketing, whatever stream it came from.
    if (key.toLowerCase() === "list-unsubscribe") return null;
    if (key.toLowerCase() === "reply-to") replyTo = replyTo.length ? replyTo : [parseAddress(value)];
    else headers[key] = value;
  }

  const attachments: Mail["attachments"] = [];
  for (const a of (Array.isArray(m.attachments) ? m.attachments : []) as Record<string, unknown>[]) {
    // URL attachments and inline images are not translated.
    if (typeof a.filename !== "string" || typeof a.content !== "string" || a.content_id) return null;
    attachments.push({ filename: a.filename, content: a.content });
  }

  const mail: Mail = {
    from,
    to: addresses(m.to),
    cc: addresses(m.cc),
    bcc: addresses(m.bcc),
    replyTo,
    subject: m.subject,
    headers,
    attachments,
    ...(typeof m.html === "string" ? { html: m.html } : {}),
    ...(typeof m.text === "string" ? { text: m.text } : {}),
  };
  return mail.to.length && (mail.html || mail.text) ? mail : null;
}

const mailjetAddress = (a: Address) => ({ Email: a.email, ...(a.name ? { Name: a.name } : {}) });

const PROVIDERS: Record<Provider, {
  daily: number;
  monthly: number;
  request: (mail: Mail, env: Env) => { url: string; init: RequestInit } | null;
  messageId: (json: any) => string | null; // deno-lint-ignore no-explicit-any
}> = {
  brevo: {
    daily: 300,
    monthly: 9000,
    request(mail, env) {
      const key = env("BREVO_API_KEY");
      if (!key) return null;
      return {
        url: "https://api.brevo.com/v3/smtp/email",
        init: {
          method: "POST",
          headers: { "api-key": key, "Content-Type": "application/json" },
          body: JSON.stringify({
            sender: mail.from,
            to: mail.to,
            ...(mail.cc.length ? { cc: mail.cc } : {}),
            ...(mail.bcc.length ? { bcc: mail.bcc } : {}),
            ...(mail.replyTo.length ? { replyTo: mail.replyTo[0] } : {}),
            subject: mail.subject,
            ...(mail.html ? { htmlContent: mail.html } : {}),
            ...(mail.text ? { textContent: mail.text } : {}),
            ...(Object.keys(mail.headers).length ? { headers: mail.headers } : {}),
            ...(mail.attachments.length
              ? { attachment: mail.attachments.map((a) => ({ name: a.filename, content: a.content })) }
              : {}),
          }),
        },
      };
    },
    messageId: (json) => (typeof json?.messageId === "string" ? json.messageId : null),
  },
  mailjet: {
    daily: 200,
    monthly: 6000,
    request(mail, env) {
      const key = env("MAILJET_API_KEY");
      const secret = env("MAILJET_SECRET_KEY");
      if (!key || !secret || mail.replyTo.length > 1) return null;
      return {
        url: "https://api.mailjet.com/v3.1/send",
        init: {
          method: "POST",
          headers: { Authorization: `Basic ${btoa(`${key}:${secret}`)}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            Messages: [{
              From: mailjetAddress(mail.from),
              To: mail.to.map(mailjetAddress),
              ...(mail.cc.length ? { Cc: mail.cc.map(mailjetAddress) } : {}),
              ...(mail.bcc.length ? { Bcc: mail.bcc.map(mailjetAddress) } : {}),
              ...(mail.replyTo.length ? { ReplyTo: mailjetAddress(mail.replyTo[0]) } : {}),
              Subject: mail.subject,
              ...(mail.html ? { HTMLPart: mail.html } : {}),
              ...(mail.text ? { TextPart: mail.text } : {}),
              ...(Object.keys(mail.headers).length ? { Headers: mail.headers } : {}),
              ...(mail.attachments.length
                ? {
                  Attachments: mail.attachments.map((a) => ({
                    ContentType: a.filename.toLowerCase().endsWith(".pdf") ? "application/pdf" : "application/octet-stream",
                    Filename: a.filename,
                    Base64Content: a.content,
                  })),
                }
                : {}),
            }],
          }),
        },
      };
    },
    messageId: (json) =>
      json?.Messages?.[0]?.Status === "success" ? String(json.Messages[0].To?.[0]?.MessageUUID ?? "") || null : null,
  },
};

async function rpc(fetchImpl: Fetch, env: Env, fn: string, args: Record<string, unknown>): Promise<unknown> {
  const key = env("SUPABASE_SERVICE_ROLE_KEY");
  const base = env("SUPABASE_URL");
  if (!key || !base) throw new Error("database_not_configured");
  const res = await fetchImpl(`${base}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify(args),
  });
  if (!res.ok) throw new Error(`rpc_${res.status}`);
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

const limit = (env: Env, name: string, fallback: number): number => {
  const n = Number(env(name));
  return env(name) && Number.isInteger(n) && n >= 0 ? n : fallback;
};

/** Same shape as a successful Resend response, so callers need no change. */
const accepted = (id: string): Response =>
  new Response(JSON.stringify({ id }), { status: 200, headers: { "content-type": "application/json" } });

const log = (event: string, fields: Record<string, unknown>) => console.warn(JSON.stringify({ event, ...fields }));

export async function withFailover(
  stream: string,
  init: RequestInit,
  fetchImpl: Fetch,
  env: Env,
  primary: Response,
): Promise<Response> {
  if (primary.status !== 429 || MARKETING.has(stream) || typeof init.body !== "string") return primary;
  const error = await primary.clone().json().catch(() => null) as { name?: string } | null;
  if (!error?.name || !QUOTA_ERRORS.has(error.name)) return primary;

  let mail: Mail | null = null;
  try {
    mail = toPortableMail(JSON.parse(init.body), env);
  } catch {
    return primary;
  }
  if (!mail) {
    log("mail_failover_skipped", { stream, reason: "not_portable" });
    return primary;
  }

  const emails = [...mail.to, ...mail.cc, ...mail.bcc].map((a) => a.email.toLowerCase());
  const key = new Headers(init.headers).get("Idempotency-Key");

  for (const name of ["brevo", "mailjet"] as const) {
    const provider = PROVIDERS[name];
    const request = provider.request(mail, env);
    if (!request) continue;

    let claim: { decision: string; id?: number; message_id?: string; first_today?: boolean };
    try {
      claim = await rpc(fetchImpl, env, "mail_failover_claim", {
        p_provider: name,
        p_stream: stream,
        p_key: key,
        p_emails: emails,
        p_daily: limit(env, `${name.toUpperCase()}_DAILY_LIMIT`, provider.daily),
        p_monthly: limit(env, `${name.toUpperCase()}_MONTHLY_LIMIT`, provider.monthly),
      }) as typeof claim;
    } catch {
      // Without the ledger there is no suppression check, so nothing is sent.
      log("mail_failover_unavailable", { stream });
      return primary;
    }

    if (claim.decision === "duplicate") return accepted(claim.message_id ?? name);
    if (claim.decision === "blocked" || claim.decision === "busy") return primary;
    if (claim.decision !== "go") continue;

    const finish = (status: "sent" | "rejected" | "unknown", messageId: string | null = null) =>
      rpc(fetchImpl, env, "mail_failover_finish", { p_id: claim.id, p_status: status, p_message_id: messageId })
        .catch(() => log("mail_failover_ledger_write_failed", { stream, provider: name }));

    let res: Response;
    try {
      res = await fetchImpl(request.url, request.init);
    } catch {
      // The provider may have accepted it. Trying another one could deliver twice.
      await finish("unknown");
      return primary;
    }
    if (res.status >= 500) {
      await finish("unknown");
      return primary;
    }
    const id = res.ok ? provider.messageId(await res.json().catch(() => null)) : null;
    if (!id) {
      await finish(res.ok ? "unknown" : "rejected");
      log("mail_failover_rejected", { stream, provider: name, status: res.status });
      if (res.ok) return primary;
      continue;
    }

    const messageId = `${name}:${id}`;
    await finish("sent", messageId);
    log("mail_failover_sent", { stream, provider: name });
    if (claim.first_today) await alertOwner(name, mail.from, fetchImpl, env);
    return accepted(messageId);
  }

  log("mail_failover_exhausted", { stream });
  return primary;
}

/** One note per provider per day. Best effort: it never affects the original send. */
async function alertOwner(name: Provider, from: Address, fetchImpl: Fetch, env: Env): Promise<void> {
  const to = env("MAIL_ALERT_TO");
  if (!to) return;
  const request = PROVIDERS[name].request({
    from,
    to: [parseAddress(to)],
    cc: [],
    bcc: [],
    replyTo: [],
    subject: `Resend quota reached: now sending through ${name}`,
    text: `Resend refused a message because its quota is used up. Mail is going through ${name} today.`,
    headers: {},
    attachments: [],
  }, env);
  if (request) await fetchImpl(request.url, request.init).catch(() => undefined);
}
