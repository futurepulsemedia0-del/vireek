// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mailFetch, type EnvReader, type MailStream } from './sender';
import { isAuthorized, parseEvents } from '../../mail-provider-events/events';

const RESEND = 'https://api.resend.com/emails';
const env = (over: Record<string, string | undefined> = {}): EnvReader => {
  const all: Record<string, string | undefined> = {
    MAIL_FAILOVER: 'on',
    RESEND_FROM_EMAIL: 'Vireek <hello@vireek.example>',
    BREVO_API_KEY: 'b',
    MAILJET_API_KEY: 'm',
    MAILJET_SECRET_KEY: 's',
    SUPABASE_URL: 'https://db.example',
    SUPABASE_SERVICE_ROLE_KEY: 'k',
    ...over,
  };
  return (k) => all[k];
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const quota = () => json({ name: 'daily_quota_exceeded' }, 429);
const msg = { from: 'Vireek <hello@vireek.example>', to: ['a@x.com'], subject: 's', text: 't' };

interface Script { resend?: () => Response; brevo?: () => Response; mailjet?: () => Response; claim?: (provider: string) => unknown }

async function run(script: Script = {}, body: unknown = msg, e: EnvReader = env(), stream: MailStream = 'notify') {
  const calls: { url: string; body: any }[] = [];
  const fetchImpl = async (url: string, init: RequestInit) => {
    const parsed = JSON.parse(init.body as string);
    calls.push({ url, body: parsed });
    if (url === RESEND) return (script.resend ?? quota)();
    if (url.endsWith('/mail_failover_claim')) return json(script.claim?.(parsed.p_provider) ?? { decision: 'go', id: 1 });
    if (url.endsWith('/mail_failover_finish')) return json(null);
    if (url.includes('brevo')) return (script.brevo ?? (() => json({ messageId: 'B1' }, 201)))();
    return (script.mailjet ?? (() => json({ Messages: [{ Status: 'success', To: [{ MessageUUID: 'J1' }] }] })))();
  };
  const res = await mailFetch(stream, RESEND, { method: 'POST', body: JSON.stringify(body) }, fetchImpl, e);
  const to = (host: string) => calls.filter((c) => c.url.includes(host));
  const finished = calls.filter((c) => c.url.endsWith('finish')).map((c) => c.body.p_status);
  return { res, to, finished };
}

beforeEach(() => void vi.spyOn(console, 'warn').mockImplementation(() => {}));
afterEach(() => vi.restoreAllMocks());

describe('failover', () => {
  it('sends through Brevo and answers like Resend', async () => {
    const { res, to, finished } = await run();
    expect(res.ok).toBe(true);
    expect(await res.json()).toEqual({ id: 'brevo:B1' });
    expect(to('brevo')[0].body.sender).toEqual({ name: 'Vireek', email: 'hello@vireek.example' });
    expect(to('mailjet')).toHaveLength(0);
    expect(finished).toEqual(['sent']);
  });

  it.each([
    ['Brevo quota is full', { claim: (p: string) => (p === 'brevo' ? { decision: 'quota' } : { decision: 'go', id: 2 }) }],
    ['Brevo refuses the request', { brevo: () => json({ code: 'x' }, 401) }],
  ])('moves to Mailjet when %s', async (_n, script) => {
    expect(await (await run(script)).res.json()).toEqual({ id: 'mailjet:J1' });
  });

  it.each([
    ['success', () => json({ id: 'r' })],
    ['rate limit', () => json({ name: 'rate_limit_exceeded' }, 429)],
    ['server error', () => json({}, 500)],
    ['bad request', () => json({ name: 'validation_error' }, 422)],
  ])('leaves a Resend %s alone', async (_n, resend) => {
    const { res, to } = await run({ resend });
    expect(to('brevo')).toHaveLength(0);
    expect(res.status).toBe(resend().status);
  });

  it.each([
    ['is off', msg, env({ MAIL_FAILOVER: undefined }), 'notify'],
    ['the sender is a tenant domain', { ...msg, from: 'Acme <x@acme.example>' }, env(), 'notify'],
    ['the stream is marketing', msg, env(), 'blog-newsletter'],
    ['the message uses an unknown field', { ...msg, tags: [] }, env(), 'portal'],
    ['the message is marketing', { ...msg, headers: { 'List-Unsubscribe': '<https://x>' } }, env(), 'notify'],
    ['the database is not configured', msg, env({ SUPABASE_URL: undefined }), 'notify'],
  ] as const)('does nothing when it %s', async (_n, body, e, stream) => {
    const { res, to } = await run({}, body, e, stream);
    expect(res.status).toBe(429);
    expect(to('brevo')).toHaveLength(0);
  });

  it.each(['blocked', 'busy'])('never sends when the ledger says %s', async (decision) => {
    const { res, to } = await run({ claim: () => ({ decision }) });
    expect(res.status).toBe(429);
    expect(to('brevo')).toHaveLength(0);
    expect(to('mailjet')).toHaveLength(0);
  });

  it('returns the earlier id for a repeated idempotency key', async () => {
    const { res, to } = await run({ claim: () => ({ decision: 'duplicate', message_id: 'brevo:OLD' }) });
    expect(await res.json()).toEqual({ id: 'brevo:OLD' });
    expect(to('brevo')).toHaveLength(0);
  });

  it.each([
    ['times out', () => { throw new Error('timeout'); }],
    ['returns 500', () => json({}, 500)],
  ])('does not try a second provider when Brevo %s', async (_n, brevo) => {
    const { res, to, finished } = await run({ brevo });
    expect(res.status).toBe(429);
    expect(to('mailjet')).toHaveLength(0);
    expect(finished).toEqual(['unknown']);
  });

  it('keeps the original body readable when everything is full', async () => {
    const { res } = await run({ claim: () => ({ decision: 'quota' }) });
    expect(await res.json()).toEqual({ name: 'daily_quota_exceeded' });
  });
});

describe('provider events', () => {
  it('accepts only the shared secret', () => {
    expect(isAuthorized('Bearer abc', 'abc')).toBe(true);
    expect(isAuthorized(`Basic ${btoa('mailjet:abc')}`, 'abc')).toBe(true);
    expect(isAuthorized('Bearer abd', 'abc')).toBe(false);
    expect(isAuthorized(null, 'abc')).toBe(false);
  });

  it('blocks hard bounces and complaints only', () => {
    expect(parseEvents([
      { event: 'hard_bounce', email: 'a@x.com' },
      { event: 'soft_bounce', email: 'b@x.com' },
      { event: 'bounce', hard_bounce: false, email: 'c@x.com', MessageID: 1 },
      { event: 'spam', email: 'd@x.com', MessageID: 2 },
    ])).toEqual([
      { email: 'a@x.com', reason: 'bounce', provider: 'brevo' },
      { email: 'd@x.com', reason: 'complaint', provider: 'mailjet' },
    ]);
  });
});
