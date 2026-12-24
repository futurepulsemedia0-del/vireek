// @vitest-environment node
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MAIL_STREAMS, applyMailSender, mailFetch, readMailConfig, type EnvReader, type MailStream } from './sender';

const URL_ONE = 'https://api.resend.com/emails';
const URL_BATCH = `${URL_ONE}/batch`;
const BASE: Record<string, string> = {
  RESEND_FROM_EMAIL: 'Vireek <hello@example.com>',
  MAIL_FROM_EMAIL: 'no-reply@mail.vireek.com',
  MAIL_REPLY_TO: 'replies@example.com',
  MAIL_STREAMS: '*',
};
const envOf = (over: Record<string, string | undefined> = {}): EnvReader => {
  const all: Record<string, string | undefined> = { ...BASE, ...over };
  return (k) => all[k];
};

async function send(body: unknown, env: EnvReader, stream: MailStream = 'notify', url = URL_ONE) {
  const fetchImpl = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => new Response('{}'));
  const init: RequestInit = { method: 'POST', body: JSON.stringify(body) };
  await mailFetch(stream, url, init, fetchImpl, env);
  const sent = fetchImpl.mock.calls[0][1];
  return { sent, init, body: JSON.parse(sent.body as string) };
}

const msg = { from: 'Vireek Billing <hello@example.com>', to: ['c@x.com'], subject: 's' };

afterEach(() => vi.restoreAllMocks());

describe('switched off', () => {
  it('passes the very same init through when no MAIL_* secret exists', async () => {
    const env = envOf({ MAIL_FROM_EMAIL: undefined, MAIL_REPLY_TO: undefined, MAIL_STREAMS: undefined });
    const { sent, init } = await send(msg, env);
    expect(sent).toBe(init);
  });

  it.each([
    ['no streams', { MAIL_STREAMS: '' }],
    ['another stream', { MAIL_STREAMS: 'billing' }],
    ['unknown stream', { MAIL_STREAMS: 'nope' }],
    ['no reply mailbox', { MAIL_REPLY_TO: undefined }],
    ['reply mailbox on the send-only host', { MAIL_REPLY_TO: 'a@mail.vireek.com' }],
    ['reply mailbox on resend.dev', { MAIL_REPLY_TO: 'a@resend.dev' }],
    ['from on the wrong domain', { MAIL_FROM_EMAIL: 'a@vireek.com' }],
    ['look-alike domain', { MAIL_FROM_EMAIL: 'a@mail.vireek.com.evil.io' }],
  ])('%s: sends unchanged', async (_n, over) => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { sent, init } = await send(msg, envOf(over));
    expect(sent).toBe(init);
  });
});

describe('switched on', () => {
  it('moves the platform sender, keeps the name and adds Reply-To', async () => {
    const { body } = await send(msg, envOf(), 'billing');
    expect(body).toEqual({ ...msg, from: 'Vireek Billing <no-reply@mail.vireek.com>', reply_to: 'replies@example.com' });
  });

  it('handles a bare address and the resend.dev fallback', async () => {
    expect((await send({ from: 'HELLO@example.com' }, envOf())).body.from).toBe('no-reply@mail.vireek.com');
    const env = envOf({ RESEND_FROM_EMAIL: undefined });
    expect((await send({ from: 'Vireek <onboarding@resend.dev>' }, env)).body.from).toBe('Vireek <no-reply@mail.vireek.com>');
  });

  it('never overrides an existing reply address', async () => {
    for (const extra of [{ reply_to: 'tok@in.example' }, { headers: { 'Reply-To': 'tok@in.example' } }]) {
      const { body } = await send({ ...msg, ...extra }, envOf());
      expect(body).toMatchObject(extra);
      expect(body.reply_to).toBe((extra as { reply_to?: string }).reply_to);
    }
  });

  it('never touches a tenant domain or a separate audit sender', async () => {
    for (const from of ['Acme <hello@mail.acme.com>', 'Audit <audit@other.example>']) {
      const { sent, init } = await send({ from }, envOf(), 'audit');
      expect(sent).toBe(init);
    }
  });

  it('adds Reply-To when RESEND_FROM_EMAIL already lives on the subdomain, even with no stream', async () => {
    const env = envOf({ RESEND_FROM_EMAIL: 'x@mail.vireek.com', MAIL_STREAMS: '', MAIL_FROM_EMAIL: undefined });
    expect((await send({ from: 'x@mail.vireek.com' }, env)).body.reply_to).toBe('replies@example.com');
  });

  it('rewrites every item of a batch and keeps per-item reply addresses', async () => {
    const { body } = await send([msg, { ...msg, reply_to: 'r@x.com' }], envOf(), 'email-campaigns', URL_BATCH);
    expect(body.map((m: { from: string }) => m.from)).toEqual(Array(2).fill('Vireek Billing <no-reply@mail.vireek.com>'));
    expect(body.map((m: { reply_to: string }) => m.reply_to)).toEqual(['replies@example.com', 'r@x.com']);
  });

  it('ignores other URLs and non-JSON bodies', async () => {
    const fetchImpl = vi.fn(async () => new Response('{}'));
    const other: RequestInit = { body: JSON.stringify(msg) };
    const broken: RequestInit = { body: '{' };
    await mailFetch('notify', 'https://api.resend.com/domains', other, fetchImpl as unknown as typeof fetch, envOf());
    await mailFetch('notify', URL_ONE, broken, fetchImpl as unknown as typeof fetch, envOf());
    expect(fetchImpl).toHaveBeenNthCalledWith(1, 'https://api.resend.com/domains', other);
    expect(fetchImpl).toHaveBeenNthCalledWith(2, URL_ONE, broken);
  });

  it('is a no-op for messages without a from field and parses the stream list', () => {
    const config = readMailConfig(envOf({ MAIL_STREAMS: ' Billing , notify ' }));
    expect([...config.streams]).toEqual(['billing', 'notify']);
    const m = { to: 'x' };
    expect(applyMailSender(m, 'billing', config)).toBe(m);
  });
});

describe('coverage of send sites', () => {
  const root = join(__dirname, '..', '..');
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((n) => {
      const p = join(dir, n);
      if (statSync(p).isDirectory()) return files(p);
      return p.endsWith('.ts') && !p.endsWith('.test.ts') && !p.endsWith(join('mail', 'sender.ts')) ? [p] : [];
    });

  it('has no Resend send that bypasses mailFetch, and every stream is used', () => {
    const used = new Set<string>();
    const bypass: string[] = [];
    for (const file of files(root)) {
      for (const line of readFileSync(file, 'utf8').split('\n')) {
        if (!/api\.resend\.com\/emails/.test(line)) continue;
        const match = /mailFetch\("([a-z-]+)",/.exec(line);
        if (match) used.add(match[1]);
        else bypass.push(`${file}: ${line.trim()}`);
      }
    }
    expect(bypass).toEqual([]);
    expect([...used].sort()).toEqual([...MAIL_STREAMS].sort());
  });
});
