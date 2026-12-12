import { describe, expect, it } from 'vitest';
import { processRow, safeError, type FinishPatch, type Ports } from './sweep';
import type { CallSummaryCall } from './compose';

const NOW = Date.parse('2027-04-02T10:00:00Z');
const call: CallSummaryCall = { id: 'c1', caller_name: 'Maria', caller_phone: '+15550104477', call_datetime: '2027-04-02T09:50:00Z', duration_seconds: 90, summary: 'Needs AC repair.', status: 'new_lead', is_emergency: false };
const row = { id: 'o1', user_id: 'u1', call_id: 'c1', attempts: 1 };
const settings = { siteUrl: 'https://app.vireek.com', dryRun: false, maxAttempts: 5, hourlyCap: 30, hardHourlyCap: 100, maxAgeMs: 24 * 3600 * 1000, deferSeconds: 600 };

function ports(over: Partial<Ports> = {}) {
  const sent: string[] = [];
  const htmls: string[] = [];
  const finished: FinishPatch[] = [];
  const loadCallArgs: Array<[string, string]> = [];
  const p: Ports = {
    flagOn: async () => true,
    loadCall: async (u, c) => { loadCallArgs.push([u, c]); return call; },
    loadPrefs: async () => null,
    loadOwner: async () => ({ email: 'owner@a.test', company_name: 'Acme HVAC', preferred_language: 'en' }),
    loadTeamEmails: async () => ['t1@a.test'],
    loadTimeZone: async () => null,
    recentSentCount: async () => 0,
    send: async (to, _s, html) => { sent.push(to); htmls.push(html); return { ok: true }; },
    finish: async (_id, patch) => { finished.push(patch); },
    now: () => NOW,
    log: () => {},
    ...over,
  };
  return { p, sent, htmls, finished, loadCallArgs };
}

describe('processRow', () => {
  it('sends to the owner and records sent', async () => {
    const { p, sent, finished } = ports();
    expect(await processRow(row, p, settings)).toBe('sent');
    expect(sent).toEqual(['owner@a.test']);
    expect(finished[0]).toMatchObject({ status: 'sent', recipients_count: 1, last_error: null });
  });
  it('scopes the call lookup by the row tenant', async () => {
    const { p, loadCallArgs } = ports();
    await processRow(row, p, settings);
    expect(loadCallArgs).toEqual([['u1', 'c1']]);
  });
  it('skips when the flag was turned off after queuing (kill switch)', async () => {
    const { p, sent, finished } = ports({ flagOn: async () => false });
    expect(await processRow(row, p, settings)).toBe('skipped');
    expect(sent).toEqual([]);
    expect(finished[0]).toMatchObject({ status: 'skipped', skip_reason: 'flag_off' });
  });
  it('skips a missing call, a spam call, a too-short call and a disabled account', async () => {
    expect((await (async () => { const x = ports({ loadCall: async () => null }); await processRow(row, x.p, settings); return x.finished[0]; })()).skip_reason).toBe('call_missing');
    expect((await (async () => { const x = ports({ loadCall: async () => ({ ...call, status: 'spam' }) }); await processRow(row, x.p, settings); return x.finished[0]; })()).skip_reason).toBe('spam');
    expect((await (async () => { const x = ports({ loadCall: async () => ({ ...call, duration_seconds: 2 }) }); await processRow(row, x.p, settings); return x.finished[0]; })()).skip_reason).toBe('too_short');
    expect((await (async () => { const x = ports({ loadPrefs: async () => ({ enabled: false }) }); await processRow(row, x.p, settings); return x.finished[0]; })()).skip_reason).toBe('disabled');
  });
  it('skips when no valid recipient exists', async () => {
    const { p, finished } = ports({ loadOwner: async () => ({ email: 'not-an-email', company_name: null, preferred_language: null }) });
    expect(await processRow(row, p, settings)).toBe('skipped');
    expect(finished[0].skip_reason).toBe('no_recipient');
  });
  it('adds team members only when include_team is on', async () => {
    const off = ports();
    await processRow(row, off.p, settings);
    expect(off.sent).toEqual(['owner@a.test']);
    const on = ports({ loadPrefs: async () => ({ include_team: true }) });
    await processRow(row, on.p, settings);
    expect(on.sent).toEqual(['owner@a.test', 't1@a.test']);
  });
  it('dry run sends nothing and records dry_run', async () => {
    const { p, sent, finished } = ports();
    expect(await processRow(row, p, { ...settings, dryRun: true })).toBe('skipped');
    expect(sent).toEqual([]);
    expect(finished[0].skip_reason).toBe('dry_run');
  });
  it('partial success is final (no re-send to those who already got it) and the error carries no address', async () => {
    const { p, sent, finished } = ports({
      loadPrefs: async () => ({ include_team: true }),
      send: async (to) => (to === 't1@a.test' ? { ok: false, error: 'rejected t1@a.test: mailbox full' } : { ok: true }),
    });
    expect(await processRow(row, p, settings)).toBe('sent');
    expect(sent).toEqual([]);
    expect(finished[0]).toMatchObject({ status: 'sent', recipients_count: 1 });
    expect(finished[0].last_error).toContain('1 of 2 failed');
    expect(finished[0].last_error).not.toContain('t1@a.test');
  });
  it('total failure retries with backoff, then dies at max attempts', async () => {
    const failing = { send: async () => ({ ok: false, error: 'Resend 503' }) };
    const a = ports(failing);
    expect(await processRow({ ...row, attempts: 2 }, a.p, settings)).toBe('failed');
    expect(a.finished[0].next_attempt_at).toBe(new Date(NOW + 480_000).toISOString());
    const b = ports(failing);
    expect(await processRow({ ...row, attempts: 5 }, b.p, settings)).toBe('dead');
    expect(b.finished[0].next_attempt_at).toBeUndefined();
  });
  it('a thrown port error becomes a retry, never an unhandled rejection', async () => {
    const { p, finished } = ports({ loadCall: async () => { throw new Error('db down for owner@a.test'); } });
    expect(await processRow(row, p, settings)).toBe('failed');
    expect(finished[0].last_error).toBe('db down for [email]');
  });
});

describe('flood protection, expiry, time zone', () => {
  it('defers (not drops) an ordinary call once the hourly cap is reached, without consuming an attempt', async () => {
    const { p, sent, finished } = ports({ recentSentCount: async () => 30 });
    expect(await processRow({ ...row, attempts: 2 }, p, settings)).toBe('deferred');
    expect(sent).toEqual([]);
    expect(finished[0]).toMatchObject({ status: 'pending', attempts: 1, last_error: null });
    expect(finished[0].next_attempt_at).toBe(new Date(NOW + 600_000).toISOString());
  });
  it('lets an emergency call through the ordinary cap but not the hard cap', async () => {
    const emergency = { ...call, is_emergency: true };
    const a = ports({ recentSentCount: async () => 30, loadCall: async () => emergency });
    expect(await processRow(row, a.p, settings)).toBe('sent');
    const b = ports({ recentSentCount: async () => 100, loadCall: async () => emergency });
    expect(await processRow(row, b.p, settings)).toBe('deferred');
  });
  it('asks for the recent count only for the row tenant and only for the last hour', async () => {
    const seen: Array<[string, string]> = [];
    const { p } = ports({ recentSentCount: async (u, since) => { seen.push([u, since]); return 0; } });
    await processRow(row, p, settings);
    expect(seen).toEqual([['u1', new Date(NOW - 3600_000).toISOString()]]);
  });
  it('dry run never touches the rate counter', async () => {
    let asked = false;
    const { p } = ports({ recentSentCount: async () => { asked = true; return 0; } });
    await processRow(row, p, { ...settings, dryRun: true });
    expect(asked).toBe(false);
  });
  it('skips a row that waited longer than maxAge (stale summaries are not sent)', async () => {
    const { p, sent, finished } = ports();
    const old = { ...row, created_at: new Date(NOW - 25 * 3600_000).toISOString() };
    expect(await processRow(old, p, settings)).toBe('skipped');
    expect(sent).toEqual([]);
    expect(finished[0].skip_reason).toBe('expired');
    const fresh = ports();
    expect(await processRow({ ...row, created_at: new Date(NOW - 3600_000).toISOString() }, fresh.p, settings)).toBe('sent');
  });
  it("renders the time in the owner's zone when one is set, UTC otherwise", async () => {
    const withTz = ports({ loadTimeZone: async () => 'America/Chicago' });
    await processRow(row, withTz.p, settings);
    expect(withTz.htmls[0]).not.toContain(' UTC');
    const noTz = ports();
    await processRow(row, noTz.p, settings);
    expect(noTz.htmls[0]).toContain(' UTC');
  });
});

describe('safeError', () => {
  it('masks emails, collapses whitespace, caps length', () => {
    expect(safeError('x a@b.co\n y')).toBe('x [email] y');
    expect(safeError('z'.repeat(1000))).toHaveLength(300);
    expect(safeError(undefined)).toBe('unknown error');
  });
});
