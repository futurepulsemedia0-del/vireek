// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { assertStagingRuntime, decideOutbound, guardFetch, type GuardConfig } from './outboundGuard';

const config: GuardConfig = {
  supabaseHost: 'stagingref.supabase.co',
  extraHosts: ['api.openai.com', 'api.sendgrid.com'],
  phones: ['+15550000001'],
  emails: ['qa@example.test', '@team.example.test'],
};
const decide = (url: string, method = 'GET', body = '', authorization = '') =>
  decideOutbound({ url: new URL(url), method, body, authorization }, config).allow;

const TW = 'https://api.twilio.com/2010-04-01/Accounts/AC1';
const form = (o: Record<string, string>) => new URLSearchParams(o).toString();

describe('staging outbound guard', () => {
  it('denies by default and allows the staging project and listed hosts', () => {
    expect(decide('https://unknown.example/')).toBe(false);
    expect(decide('https://stagingref.supabase.co/rest/v1/x', 'POST')).toBe(true);
    expect(decide('https://api.openai.com/v1/chat', 'POST')).toBe(true);
  });

  it('keeps production and unchecked senders blocked, even when listed', () => {
    expect(decide('https://tagpfcwwxnmsmjneciqh.supabase.co/rest/v1/x')).toBe(false);
    expect(decide('https://hooks.vireek.com/v1/vapi', 'POST')).toBe(false);
    expect(decide('https://api.sendgrid.com/v3/mail/send', 'POST')).toBe(false);
  });

  it('checks Twilio recipients and writes', () => {
    expect(decide(`${TW}/Messages.json`, 'POST', form({ To: '+15550000001' }))).toBe(true);
    expect(decide(`${TW}/Messages.json`, 'POST', form({ To: 'whatsapp:+15550000001' }))).toBe(true);
    expect(decide(`${TW}/Messages.json`, 'POST', form({ To: '+15559999999' }))).toBe(false);
    expect(decide(`${TW}/Messages.json`, 'POST', 'To=%2B15550000001&To=%2B15559999999')).toBe(false);
    expect(decide(`${TW}/Calls/CA1.json`, 'POST', form({ Status: 'completed' }))).toBe(false);
    expect(
      decide(`${TW}/Calls.json`, 'POST', form({ To: '+15550000001', Twiml: '<Response><Dial>+15559999999</Dial></Response>' })),
    ).toBe(false);
    expect(decide(`${TW}/Calls.json`, 'POST', form({ To: '+15550000001', Url: 'https://evil.example/x' }))).toBe(false);
  });

  it('checks every email recipient, including cc, bcc and batches', () => {
    const send = (body: unknown, path = '/emails') => decide(`https://api.resend.com${path}`, 'POST', JSON.stringify(body));
    expect(send({ to: 'Name <qa@example.test>' })).toBe(true);
    expect(send({ to: ['a@team.example.test'], cc: 'qa@example.test' })).toBe(true);
    expect(send({ to: 'qa@example.test', bcc: 'real@customer.com' })).toBe(false);
    expect(send({ to: 'x@evil-team.example.test' })).toBe(false);
    expect(send({})).toBe(false);
    expect(send([{ to: 'qa@example.test' }, { to: 'real@customer.com' }], '/emails/batch')).toBe(false);
  });

  it('checks Vapi outbound calls and blocks campaigns', () => {
    const call = (body: unknown) => decide('https://api.vapi.ai/call', 'POST', JSON.stringify(body));
    expect(call({ customer: { number: '+15550000001' } })).toBe(true);
    expect(call({ customers: [{ number: '+15550000001' }, { number: '+15559999999' }] })).toBe(false);
    expect(call({ customer: { sipUri: 'sip:x@y' } })).toBe(false);
    expect(decide('https://api.vapi.ai/campaign', 'POST', '{}')).toBe(false);
  });

  it('accepts Stripe test keys only', () => {
    const url = 'https://api.stripe.com/v1/charges';
    expect(decide(url, 'POST', '', 'Bearer sk_test_abc')).toBe(true);
    expect(decide(url, 'POST', '', 'Bearer sk_live_abc')).toBe(false);
    expect(decide(url, 'POST', '', '')).toBe(false);
  });

  it('refuses to boot outside staging, on production or with a live key', () => {
    const boot = (env: Record<string, string>) => () => assertStagingRuntime((n) => env[n]);
    const base = { DEPLOY_ENV: 'staging', SUPABASE_URL: 'https://stagingref.supabase.co' };
    expect(boot(base)).not.toThrow();
    expect(boot({ ...base, DEPLOY_ENV: '' })).toThrow();
    expect(boot({ ...base, SUPABASE_URL: 'https://tagpfcwwxnmsmjneciqh.supabase.co' })).toThrow();
    expect(boot({ ...base, STRIPE_SECRET_KEY: 'sk_live_x' })).toThrow();
  });

  it('never calls the real fetch for a blocked request and keeps the body for an allowed one', async () => {
    const real = vi.fn(async (r: Request) => new Response(await r.text()));
    const fetcher = guardFetch(real as unknown as typeof fetch, config, () => undefined);
    const blocked = await fetcher(`${TW}/Messages.json`, { method: 'POST', body: new URLSearchParams({ To: '+19' }) });
    expect(blocked.status).toBe(403);
    expect(real).not.toHaveBeenCalled();
    const sent = await fetcher(`${TW}/Messages.json`, { method: 'POST', body: new URLSearchParams({ To: '+15550000001' }) });
    expect(await sent.text()).toBe('To=%2B15550000001');
  });
});
