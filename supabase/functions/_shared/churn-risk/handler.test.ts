import { describe, expect, it } from 'vitest';
import { WRITE_BATCH, handleChurnRiskWeekly, safeEqual, weekStartUtc, type RpcClient } from './handler.ts';

const SECRET = 's3cret';
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const sig = (n: number, over: Record<string, unknown> = {}) => ({
  account_id: uuid(n), account_age_days: 100, subscription_status: 'active', dunning_stage: 0,
  payment_failures_90d: 0, calls_30d: 20, calls_prev_30d: 20, tickets_30d: 0, ...over,
});

type Call = { fn: string; args?: Record<string, unknown> };
function fakeAdmin(collect: unknown, opts: { collectError?: boolean; failWriteAt?: number } = {}) {
  const calls: Call[] = [];
  let writes = 0;
  const admin: RpcClient = {
    async rpc(fn, args) {
      calls.push({ fn, args });
      if (fn === 'churn_risk_collect_signals') return opts.collectError ? { data: null, error: { message: 'boom' } } : { data: collect, error: null };
      writes += 1;
      if (opts.failWriteAt === writes) return { data: null, error: { message: 'write boom' } };
      return { data: { ok: true, written: (args?.p_rows as unknown[]).length, skipped: 0 }, error: null };
    },
  };
  return { admin, calls };
}
const req = (headers: Record<string, string> = { 'x-churn-secret': SECRET }, method = 'POST') => new Request('https://x.test/churn-risk-weekly', { method, headers });
const NOW = () => new Date('2026-06-17T09:30:00Z'); // a Wednesday

describe('weekStartUtc', () => {
  it('returns the Monday of the week (UTC)', () => {
    expect(weekStartUtc(new Date('2026-06-17T09:30:00Z'))).toBe('2026-06-15');
    expect(weekStartUtc(new Date('2026-06-15T00:00:00Z'))).toBe('2026-06-15');
    expect(weekStartUtc(new Date('2026-06-21T23:59:59Z'))).toBe('2026-06-15');
    expect(weekStartUtc(new Date('2026-06-22T00:00:00Z'))).toBe('2026-06-22');
  });
});

describe('safeEqual', () => {
  it('compares exactly', () => {
    expect(safeEqual('abc', 'abc')).toBe(true);
    expect(safeEqual('abc', 'abd')).toBe(false);
    expect(safeEqual('abc', 'ab')).toBe(false);
  });
});

describe('auth and method', () => {
  it('rejects a missing or wrong secret and never touches the database', async () => {
    const { admin, calls } = fakeAdmin([]);
    expect((await handleChurnRiskWeekly(req({}), { secret: SECRET, admin })).status).toBe(401);
    expect((await handleChurnRiskWeekly(req({ 'x-churn-secret': 'nope' }), { secret: SECRET, admin })).status).toBe(401);
    expect(calls).toHaveLength(0);
  });
  it('fails closed when the server secret is empty', async () => {
    const { admin } = fakeAdmin([]);
    expect((await handleChurnRiskWeekly(req({ 'x-churn-secret': '' }), { secret: '', admin })).status).toBe(401);
  });
  it('rejects GET and answers OPTIONS', async () => {
    const { admin } = fakeAdmin([]);
    expect((await handleChurnRiskWeekly(req(undefined, 'GET'), { secret: SECRET, admin })).status).toBe(405);
    expect((await handleChurnRiskWeekly(req(undefined, 'OPTIONS'), { secret: SECRET, admin })).status).toBe(200);
  });
});

describe('run', () => {
  it('scores every account and writes the Monday week with the model version', async () => {
    const { admin, calls } = fakeAdmin([sig(1), sig(2, { subscription_status: 'suspended' })]);
    const res = await handleChurnRiskWeekly(req(), { secret: SECRET, admin, now: NOW });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, week: '2026-06-15', accounts: 2, written: 2, skipped: 0, model_version: 'rules-v1' });
    const write = calls.find((c) => c.fn === 'churn_risk_upsert')!;
    expect(write.args?.p_week).toBe('2026-06-15');
    const rows = write.args?.p_rows as { account_id: string; score: number; band: string; signals: { account_id: string } }[];
    expect(rows.map((r) => [r.account_id, r.score, r.band])).toEqual([[uuid(1), 0, 'low'], [uuid(2), 40, 'medium']]);
    expect(rows[1].signals.account_id).toBe(uuid(2)); // each row carries its own signals
  });
  it('writes in batches of WRITE_BATCH', async () => {
    const many = Array.from({ length: WRITE_BATCH + 1 }, (_, i) => sig(i + 1));
    const { admin, calls } = fakeAdmin(many);
    const body = await (await handleChurnRiskWeekly(req(), { secret: SECRET, admin, now: NOW })).json();
    expect(calls.filter((c) => c.fn === 'churn_risk_upsert')).toHaveLength(2);
    expect(body.written).toBe(WRITE_BATCH + 1);
  });
  it('does nothing harmful with no accounts', async () => {
    const { admin, calls } = fakeAdmin([]);
    const body = await (await handleChurnRiskWeekly(req(), { secret: SECRET, admin, now: NOW })).json();
    expect(body).toMatchObject({ ok: true, accounts: 0, written: 0 });
    expect(calls.filter((c) => c.fn === 'churn_risk_upsert')).toHaveLength(0);
  });
  it('drops malformed signal rows instead of scoring guesses', async () => {
    const { admin } = fakeAdmin([sig(1), { account_id: 'bad' }]);
    expect((await (await handleChurnRiskWeekly(req(), { secret: SECRET, admin, now: NOW })).json()).accounts).toBe(1);
  });
  it('returns 500 when collecting fails and writes nothing', async () => {
    const { admin, calls } = fakeAdmin([], { collectError: true });
    const res = await handleChurnRiskWeekly(req(), { secret: SECRET, admin, now: NOW });
    expect(res.status).toBe(500);
    expect(calls.some((c) => c.fn === 'churn_risk_upsert')).toBe(false);
  });
  it('stops and reports a write failure with how many rows were already saved', async () => {
    const many = Array.from({ length: WRITE_BATCH * 2 }, (_, i) => sig(i + 1));
    const { admin } = fakeAdmin(many, { failWriteAt: 2 });
    const res = await handleChurnRiskWeekly(req(), { secret: SECRET, admin, now: NOW });
    expect(res.status).toBe(500);
    expect(await res.json()).toMatchObject({ error: 'write_failed', written: WRITE_BATCH });
  });
});
