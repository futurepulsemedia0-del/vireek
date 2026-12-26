// supabase/functions/_shared/staging/outboundGuard.ts
// STAGING ONLY. Decides which outbound requests an edge function may make. Default is deny.
// Pure and dependency-free (runs in Deno and under Vitest). Installed by ./install.ts, which is added to
// every function by scripts/staging/deploy.mjs. Production deploys never import this folder.

export interface GuardConfig {
  /** Hostname of the staging Supabase project. Always allowed. */
  supabaseHost: string;
  /** Extra exact hostnames (sandbox APIs, AI providers ...). Does not override the recipient checks. */
  extraHosts: readonly string[];
  /** Exact E.164 numbers that may receive SMS or calls. */
  phones: readonly string[];
  /** Exact addresses, or "@domain" entries. */
  emails: readonly string[];
}

export type GuardDecision = { allow: true } | { allow: false; reason: string };

export const PRODUCTION_SUPABASE_HOST = 'tagpfcwwxnmsmjneciqh.supabase.co';

/** Can message real people and has no recipient check here, so it stays blocked even if listed as extra. */
const ALWAYS_BLOCKED = [
  PRODUCTION_SUPABASE_HOST, 'vireek.com', 'sendgrid.com', 'postmarkapp.com', 'mailgun.net', 'telnyx.com',
  'brevo.com', 'mailjet.com', 'sinch.com', 'plivo.com', 'vonage.com', 'nexmo.com', 'messagebird.com', 'signalwire.com', 'lob.com',
  'fcm.googleapis.com', 'graph.facebook.com', 'api.telegram.org', 'slack.com',
];

const ok: GuardDecision = { allow: true };
const no = (reason: string): GuardDecision => ({ allow: false, reason });
const list = (v: string | undefined) => (v ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);

export function readGuardConfig(get: (name: string) => string | undefined): GuardConfig {
  return {
    supabaseHost: new URL(get('SUPABASE_URL') ?? 'http://missing.invalid').hostname,
    extraHosts: list(get('STAGING_ALLOWED_HOSTS')),
    phones: list(get('STAGING_ALLOWED_PHONES')),
    emails: list(get('STAGING_ALLOWED_EMAILS')),
  };
}

/** Throws when the function must not boot at all. */
export function assertStagingRuntime(get: (name: string) => string | undefined): void {
  if (get('DEPLOY_ENV') !== 'staging') throw new Error('staging guard: DEPLOY_ENV is not "staging"');
  if ((get('SUPABASE_URL') ?? '').includes(PRODUCTION_SUPABASE_HOST)) {
    throw new Error('staging guard: SUPABASE_URL points at production');
  }
  const stripe = get('STRIPE_SECRET_KEY');
  if (stripe && !/^(sk|rk)_test_/.test(stripe)) throw new Error('staging guard: STRIPE_SECRET_KEY is not a test key');
}

function emailAllowed(value: unknown, config: GuardConfig): boolean {
  if (typeof value !== 'string') return false;
  const address = (/<([^<>]*)>\s*$/.exec(value)?.[1] ?? value).trim().toLowerCase();
  if (!/^[^\s@,;<>]+@[^\s@,;<>]+$/.test(address)) return false;
  const domain = address.slice(address.indexOf('@'));
  return config.emails.includes(address) || config.emails.includes(domain);
}

const phoneAllowed = (value: unknown, config: GuardConfig) =>
  typeof value === 'string' && config.phones.includes(value.trim().toLowerCase().replace(/^whatsapp:/, ''));

function parseJson(body: string): unknown {
  try {
    return JSON.parse(body);
  } catch {
    return null;
  }
}

function hostnameOf(value: string): string | null {
  try {
    return new URL(value).hostname;
  } catch {
    return null;
  }
}

function checkTwilio(url: URL, method: string, body: string, config: GuardConfig): GuardDecision {
  if (method === 'GET' || method === 'HEAD') return ok;
  if (method !== 'POST') return no('twilio: only GET and checked POSTs are allowed');
  if (!/\/Accounts\/[^/]+\/(Messages|Calls|Conferences\/[^/]+\/Participants)\.json$/.test(url.pathname)) {
    return no('twilio: this write is not on the allow list');
  }
  const form = new URLSearchParams(body);
  const to = form.getAll('To');
  if (to.length !== 1 || !phoneAllowed(to[0], config)) return no('twilio: recipient is not in STAGING_ALLOWED_PHONES');
  if (/<\s*(Dial|Sms|Message|Number|Sip|Client|Conference)\b/i.test(form.get('Twiml') ?? '')) {
    return no('twilio: inline TwiML may not reach another party');
  }
  const callback = form.get('Url');
  if (callback && hostnameOf(callback) !== config.supabaseHost) return no('twilio: TwiML URL is not on staging');
  return ok;
}

function checkResend(url: URL, method: string, body: string, config: GuardConfig): GuardDecision {
  if (method === 'GET' || method === 'HEAD') return ok;
  if (method !== 'POST' || !/^\/emails(\/batch)?$/.test(url.pathname)) return no('resend: this write is not allowed');
  const parsed = parseJson(body);
  const messages = url.pathname === '/emails' ? [parsed] : Array.isArray(parsed) ? parsed : [];
  if (messages.length === 0) return no('resend: unreadable body');
  for (const message of messages) {
    const m = (message ?? {}) as Record<string, unknown>;
    const recipients = [m.to, m.cc, m.bcc].flat().filter((v) => v !== undefined && v !== null);
    if (recipients.length === 0 || !recipients.every((r) => emailAllowed(r, config))) {
      return no('resend: a recipient is not in STAGING_ALLOWED_EMAILS');
    }
  }
  return ok;
}

function checkVapi(url: URL, method: string, body: string, config: GuardConfig): GuardDecision {
  const path = url.pathname.replace(/\/+$/, '');
  if (method === 'GET' || method === 'HEAD') return ok;
  if (path.startsWith('/campaign')) return no('vapi: campaigns are disabled on staging');
  if (path !== '/call' && path !== '/call/phone') return ok; // assistant, tool and web-call management
  const payload = parseJson(body) as { customer?: { number?: unknown }; customers?: { number?: unknown }[] } | null;
  const customers = payload?.customers ?? (payload?.customer ? [payload.customer] : []);
  return customers.length > 0 && customers.every((c) => phoneAllowed(c?.number, config))
    ? ok
    : no('vapi: recipient is not in STAGING_ALLOWED_PHONES');
}

function checkStripe(authorization: string): GuardDecision {
  let key = authorization.replace(/^Bearer\s+/i, '');
  const basic = /^Basic\s+(.+)$/i.exec(authorization);
  if (basic) {
    try {
      key = atob(basic[1]);
    } catch {
      key = '';
    }
  }
  return /^(sk|rk|pk)_test_/.test(key) ? ok : no('stripe: only test keys are allowed');
}

export function decideOutbound(
  input: { url: URL; method: string; body: string; authorization: string },
  config: GuardConfig,
): GuardDecision {
  const { url, body, authorization } = input;
  const method = input.method.toUpperCase();
  if (url.protocol === 'data:' || url.protocol === 'blob:') return ok;
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  if (ALWAYS_BLOCKED.some((h) => host === h || host.endsWith(`.${h}`))) return no(`${host} is blocked on staging`);
  if (url.protocol !== 'https:' && host !== config.supabaseHost) return no('plain http is blocked');
  if (host === 'api.twilio.com') return checkTwilio(url, method, body, config);
  if (host.endsWith('.twilio.com') && method !== 'GET') return no('twilio: product APIs are read-only on staging');
  if (host === 'api.resend.com') return checkResend(url, method, body, config);
  if (host === 'api.vapi.ai') return checkVapi(url, method, body, config);
  if (host === 'api.stripe.com' || host === 'files.stripe.com') return checkStripe(authorization);
  if (host === config.supabaseHost || config.extraHosts.includes(host)) return ok;
  return no(`${host} is not in STAGING_ALLOWED_HOSTS`);
}

/** Wraps fetch. A refused request never leaves the runtime; the caller sees a 403 response. */
export function guardFetch(
  realFetch: typeof fetch,
  config: GuardConfig,
  log: (line: string) => void = (line) => console.warn(line),
): typeof fetch {
  return async (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    // Bodies are read only where a recipient has to be checked.
    const needsBody = ['api.twilio.com', 'api.resend.com', 'api.vapi.ai'].includes(url.hostname);
    const decision = decideOutbound(
      {
        url,
        method: request.method,
        body: needsBody && request.body ? await request.clone().text() : '',
        authorization: request.headers.get('authorization') ?? '',
      },
      config,
    );
    if (decision.allow) return realFetch(request);
    // Host and rule only: never log recipients, bodies or query strings.
    log(`[staging-guard] blocked ${request.method} ${url.hostname}: ${decision.reason}`);
    return new Response(JSON.stringify({ error: 'staging_blocked', message: decision.reason }), {
      status: 403,
      headers: { 'content-type': 'application/json', 'x-staging-guard': 'blocked' },
    });
  };
}
