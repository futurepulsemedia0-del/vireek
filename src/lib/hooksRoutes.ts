// src/lib/hooksRoutes.ts
// hooks.vireek.com: the stable public address for NEW inbound webhooks.
// Pure and dependency-free (browser, Cloudflare Worker, `node --test`).
//
// Contract: a public path under /v1/ never changes once published; the function behind it may.
// Old https://<ref>.supabase.co/functions/v1/* addresses keep working and are never redirected.

export const HOOKS_HOSTNAME = 'hooks.vireek.com';
export const HOOKS_ORIGIN = `https://${HOOKS_HOSTNAME}`;

export interface HookRoute {
  /** Public path. Exact match, no trailing slash. */
  readonly path: string;
  /** Edge Function directory under supabase/functions. */
  readonly fn: string;
  /** Meta verifies a subscription with GET; everything else is POST only. */
  readonly methods: readonly ('GET' | 'POST')[];
  /** The path carries one extra segment (a 64-hex per-account token). */
  readonly tokenSegment?: boolean;
}

const post = (path: string, fn: string): HookRoute => ({ path, fn, methods: ['POST'] });
const meta = (path: string, fn: string): HookRoute => ({ path, fn, methods: ['GET', 'POST'] });

/**
 * Allow-list. A function that is not here is unreachable through this host.
 * Deliberately absent:
 *  - sms-webhook, phone-payment-webhook: Twilio signs the exact URL held in one secret.
 *  - dispatch-webhook, webhook-outbox-worker, synthetic-webhook-sink, ovb-call-webhook,
 *    auth-send-sms-hook: called by Vireek or Supabase itself, never registered with a third party.
 */
export const HOOK_ROUTES: readonly HookRoute[] = [
  post('/v1/stripe', 'stripe-webhook'),
  post('/v1/stripe/payments', 'stripe-payment-webhook'),
  post('/v1/stripe/disputes', 'stripe-dispute-webhook'),
  post('/v1/stripe/payment-plans', 'payment-plan-webhook'),
  post('/v1/pay', 'pay-webhook'),
  post('/v1/financing', 'financing-webhook'),
  post('/v1/financing-partner', 'financing-partner-webhook'),
  post('/v1/financing-partner/protection', 'financing-partner-protection-webhook'),
  post('/v1/bank', 'bank-webhook'),
  post('/v1/accounting', 'acct-webhook'),
  post('/v1/quickbooks', 'qbo-webhook'),
  post('/v1/xero', 'xero-webhook'),
  post('/v1/jobber', 'jobber-webhook'),
  post('/v1/slack', 'chat-slack-webhook'),
  meta('/v1/meta/messenger', 'messenger-webhook'),
  meta('/v1/meta/whatsapp', 'whatsapp-webhook'),
  post('/v1/telegram', 'telegram-webhook'),
  post('/v1/rich-messaging', 'rich-webhook'),
  post('/v1/email', 'email-webhook'),
  { path: '/v1/direct-mail', fn: 'direct-mail-webhook', methods: ['POST'], tokenSegment: true },
  post('/v1/leads', 'lead-marketplace-ingest'),
  post('/v1/background-checks', 'talent-background-webhook'),
  post('/v1/vapi', 'vapi-webhook'),
];

const TOKEN_RE = /^[0-9a-f]{64}$/;

export interface HookMatch {
  readonly route: HookRoute;
  /** Path on the backend, e.g. /functions/v1/stripe-webhook. */
  readonly upstreamPath: string;
}

export function matchHookPath(pathname: string): HookMatch | null {
  for (const route of HOOK_ROUTES) {
    if (!route.tokenSegment) {
      if (pathname === route.path) return { route, upstreamPath: `/functions/v1/${route.fn}` };
      continue;
    }
    if (!pathname.startsWith(`${route.path}/`)) continue;
    const token = pathname.slice(route.path.length + 1);
    if (TOKEN_RE.test(token)) return { route, upstreamPath: `/functions/v1/${route.fn}/${token}` };
  }
  return null;
}

/**
 * Turns a Supabase function URL into its hooks.vireek.com form, for showing to users who register
 * a NEW webhook. Anything unknown is returned untouched, as is everything while the host is off.
 */
export function toHooksUrl(functionUrl: string, hooksEnabled: boolean): string {
  if (!hooksEnabled || !functionUrl) return functionUrl;
  let url: URL;
  try {
    url = new URL(functionUrl);
  } catch {
    return functionUrl;
  }
  const match = /^\/functions\/v1\/([a-z0-9-]+)(\/[^/]+)?$/.exec(url.pathname);
  if (!match) return functionUrl;
  const [, fn, rest = ''] = match;
  const route = HOOK_ROUTES.find((r) => r.fn === fn && Boolean(r.tokenSegment) === Boolean(rest));
  return route ? `${HOOKS_ORIGIN}${route.path}${rest}${url.search}` : functionUrl;
}
