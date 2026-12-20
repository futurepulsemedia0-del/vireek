// @vitest-environment node
// Handler tests for observability-alerts: caller auth, single-flight lease (fails open), and fail-closed reads/saves.
// `deno check` remains the authoritative type check for index.ts.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { jsonOf, loadHandler, post, get, type Handler } from '../_shared/testing/edgeHarness.ts';

const sb = vi.hoisted(() => ({ create: ((): unknown => { throw new Error('createClient not wired'); }) as (...a: unknown[]) => unknown }));
vi.mock('npm:@supabase/supabase-js@2.57.4', () => ({ createClient: (...a: unknown[]) => sb.create(...a) }));

type R = { data?: unknown; error?: { message: string; code?: string } | null; count?: number };
interface Cfg { rpc?: Record<string, (args: any) => R>; table?: (table: string, q: { op: string }) => R | undefined }

function fakeClient(cfg: Cfg = {}) {
  const rpcCalls: Array<{ name: string; args: any }> = [];
  const tableCalls: string[] = [];
  const rpcDefaults: Record<string, (a: any) => R> = {
    obs_voice_metrics: () => ({ data: [], error: null }),
    obs_agent_metrics: () => ({ data: [], error: null }),
    obs_sli_counts: () => ({ data: [], error: null }),
    obs_alert_lease_acquire: () => ({ data: true, error: null }),
    obs_alert_lease_release: () => ({ data: null, error: null }),
    synthetic_open_incident: () => ({ data: null, error: null }),
    synthetic_resolve_incident: () => ({ data: null, error: null }),
  };
  const client = {
    rpc: async (name: string, args: any) => { rpcCalls.push({ name, args }); return (cfg.rpc?.[name] ?? rpcDefaults[name])(args); },
    from: (table: string) => {
      const q: { op: string } = { op: 'select' };
      const chain: any = {
        select: () => chain, limit: () => chain, eq: () => chain, lte: () => chain, gte: () => chain,
        upsert: () => { q.op = 'upsert'; return chain; }, insert: () => { q.op = 'insert'; return chain; },
        then: (res: (v: R) => unknown, rej: (e: unknown) => unknown) => {
          tableCalls.push(`${table}:${q.op}`);
          const custom = cfg.table?.(table, q);
          const dflt: R = q.op === 'select' ? (table === 'observability_alert_log' ? { count: 0, error: null } : { data: [], error: null }) : { error: null };
          return Promise.resolve(custom ?? dflt).then(res, rej);
        },
      };
      return chain;
    },
  };
  return { client, rpcCalls, tableCalls };
}

const SECRET = 'cron-secret-1234567890';
const authed = () => post({}, { 'x-push-dispatch-secret': SECRET });

describe('observability-alerts handler', () => {
  let handler: Handler;
  beforeEach(async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    handler = await loadHandler(() => import('./index.ts'), { SUPABASE_URL: 'http://db.test', SUPABASE_SERVICE_ROLE_KEY: 'svc', PUSH_DISPATCH_SECRET: SECRET });
  });

  it('rejects non-POST and unauthenticated callers before touching the database', async () => {
    const f = fakeClient(); sb.create = () => f.client;
    expect((await handler(get())).status).toBe(405);
    expect((await handler(post({}))).status).toBe(401);
    expect((await handler(post({}, { 'x-push-dispatch-secret': 'wrong' }))).status).toBe(401);
    expect(f.rpcCalls).toEqual([]);
  });

  it('happy path: acquires the lease, runs the cycle, releases the same lease holder', async () => {
    const f = fakeClient(); sb.create = () => f.client;
    const res = await handler(authed());
    expect(res.status).toBe(200);
    expect(await jsonOf(res)).toMatchObject({ ok: true, state_save_failures: 0 });
    const acquire = f.rpcCalls.find((c) => c.name === 'obs_alert_lease_acquire')!;
    const release = f.rpcCalls.find((c) => c.name === 'obs_alert_lease_release')!;
    expect(acquire.args.p_ttl_seconds).toBeLessThan(120);
    expect(release.args.p_holder).toBe(acquire.args.p_holder);
  });

  it('skips the whole cycle while another run holds the lease', async () => {
    const f = fakeClient({ rpc: { obs_alert_lease_acquire: () => ({ data: false, error: null }) } }); sb.create = () => f.client;
    const res = await handler(authed());
    expect(await jsonOf(res)).toEqual({ ok: true, skipped: 'lease_held' });
    expect(f.rpcCalls.map((c) => c.name)).toEqual(['obs_alert_lease_acquire']);
    expect(f.tableCalls).toEqual([]);
  });

  it('fails OPEN when the lease RPC is unavailable: the cycle still runs, nothing to release', async () => {
    const f = fakeClient({ rpc: { obs_alert_lease_acquire: () => ({ data: null, error: { message: 'function does not exist', code: '42883' } }) } }); sb.create = () => f.client;
    const res = await handler(authed());
    expect(res.status).toBe(200);
    expect(f.rpcCalls.map((c) => c.name)).toContain('obs_voice_metrics');
    expect(f.rpcCalls.map((c) => c.name)).not.toContain('obs_alert_lease_release');
  });

  it.each([
    ['alert state read', 'observability_alert_state'],
    ['maintenance read', 'observability_maintenance'],
    ['page-budget read', 'observability_alert_log'],
  ])('fails closed (500, nothing sent or saved) when the %s fails, and still releases the lease', async (_label, failing) => {
    const f = fakeClient({ table: (t, q) => (t === failing && q.op === 'select' ? { data: null, count: undefined, error: { message: 'boom' } } : undefined) }); sb.create = () => f.client;
    const res = await handler(authed());
    expect(res.status).toBe(500);
    expect(await jsonOf(res)).toEqual({ ok: false, error: 'evaluation_failed' });
    expect(f.tableCalls.filter((c) => c.endsWith(':upsert') || c.endsWith(':insert'))).toEqual([]);
    expect(f.rpcCalls.map((c) => c.name)).toContain('obs_alert_lease_release');
  });

  it('returns 500 (so the job heartbeat counts a failure) when alert state cannot be saved', async () => {
    const f = fakeClient({ table: (t, q) => (t === 'observability_alert_state' && q.op === 'upsert' ? { error: { message: 'readonly' } } : undefined) }); sb.create = () => f.client;
    const res = await handler(authed());
    expect(res.status).toBe(500);
    const body = await jsonOf(res);
    expect(body.ok).toBe(false);
    expect(body.state_save_failures).toBeGreaterThan(0);
  });

  it('a failed obs_voice_metrics read aborts the cycle with 500', async () => {
    const f = fakeClient({ rpc: { obs_voice_metrics: () => ({ data: null, error: { message: 'forbidden' } }) } }); sb.create = () => f.client;
    expect((await handler(authed())).status).toBe(500);
  });
});
