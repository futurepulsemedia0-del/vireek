// @vitest-environment node
// call-inspector: authentication order, audit-before-read, error mapping, redaction and sandbox replay.
// Real index.ts is loaded through edgeHarness; the Supabase client is faked per key (anon = caller, service = admin).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadHandler, post, get, options, jsonOf, type Handler } from './edgeHarness.ts';

const ANON_KEY = 'anon-key-public';
const SERVICE_KEY = 'service-role-key-for-tests';
const ENV = { SUPABASE_URL: 'http://db.test', SUPABASE_ANON_KEY: ANON_KEY, SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY };

type RpcResult = { error: { code?: string; message?: string } | null };
const st = vi.hoisted(() => ({
  create: ((): unknown => { throw new Error('createClient not wired'); }) as (...a: unknown[]) => unknown,
}));
vi.mock('npm:@supabase/supabase-js@2.57.4', () => ({ createClient: (...a: unknown[]) => st.create(...a) }));

interface World {
  users: Record<string, { id: string; is_anonymous?: boolean } | null>;
  rpc: RpcResult;
  tables: Record<string, unknown>;
}
interface Spy { rpcCalls: Array<{ name: string; args: unknown }>; adminFrom: string[]; callerHeaders: Array<Record<string, string> | undefined>; adminCreated: number }

function wire(world: World): Spy {
  const spy: Spy = { rpcCalls: [], adminFrom: [], callerHeaders: [], adminCreated: 0 };
  st.create = (_url: unknown, key: unknown, opts: unknown) => {
    if (key === SERVICE_KEY) {
      spy.adminCreated += 1;
      return {
        from: (table: string) => {
          spy.adminFrom.push(table);
          const chain: Record<string, unknown> = {};
          for (const m of ['select', 'eq', 'order', 'limit']) chain[m] = () => chain;
          chain.maybeSingle = async () => ({ data: world.tables[table] ?? null, error: null });
          return chain;
        },
      };
    }
    spy.callerHeaders.push((opts as { global?: { headers?: Record<string, string> } })?.global?.headers);
    return {
      auth: { getUser: async (jwt: string) => (world.users[jwt] ? { data: { user: world.users[jwt] }, error: null } : { data: { user: null }, error: { message: 'invalid JWT' } }) },
      rpc: async (name: string, args: unknown) => { spy.rpcCalls.push({ name, args }); return world.rpc; },
    };
  };
  return spy;
}

const bearer = (t: string): Record<string, string> => ({ Authorization: `Bearer ${t}` });
const OK_BODY = { action: 'transcript', vapiCallId: 'call-123', reason: 'support ticket 4521' };
let world: World;
let spy: Spy;
const boot = (): Promise<Handler> => loadHandler(() => import('../../call-inspector/index.ts'), ENV);

beforeEach(() => {
  world = { users: { 'staff-jwt': { id: 'staff-1', is_anonymous: false }, 'anon-session': { id: 'a1', is_anonymous: true } }, rpc: { error: null }, tables: {} };
  spy = wire(world);
});
afterEach(() => { vi.restoreAllMocks(); });

describe('call-inspector: transport and authentication', () => {
  it('OPTIONS → 204, GET → 405', async () => {
    const h = await boot();
    expect((await h(options())).status).toBe(204);
    expect((await h(get())).status).toBe(405);
  });
  it.each([
    ['no header', {}],
    ['Basic scheme', { Authorization: 'Basic abc' }],
    ['public anon key', bearer(ANON_KEY)],
    ['anonymous session', bearer('anon-session')],
    ['forged token', bearer('forged.jwt.value')],
  ])('%s → 401 and nothing else is touched', async (_n, headers) => {
    const h = await boot();
    const res = await h(post(OK_BODY, headers as Record<string, string>));
    expect(res.status).toBe(401);
    expect(spy.rpcCalls).toHaveLength(0);
    expect(spy.adminCreated).toBe(0);
  });
  it('missing server config → 500', async () => {
    const h = await loadHandler(() => import('../../call-inspector/index.ts'), { SUPABASE_URL: 'http://db.test' });
    expect((await h(post(OK_BODY, bearer('staff-jwt')))).status).toBe(500);
  });
});

describe('call-inspector: request validation happens after authentication', () => {
  it.each([
    ['unknown action', { ...OK_BODY, action: 'delete' }, 400],
    ['missing call id', { ...OK_BODY, vapiCallId: '' }, 400],
    ['reason too short', { ...OK_BODY, reason: 'short' }, 400],
  ])('%s → 400 without audit or data access', async (_n, body, status) => {
    const h = await boot();
    expect((await h(post(body, bearer('staff-jwt')))).status).toBe(status);
    expect(spy.rpcCalls).toHaveLength(0);
    expect(spy.adminFrom).toHaveLength(0);
  });
  it('non-object JSON → 400', async () => {
    const h = await boot();
    const req = new Request('http://edge.test/fn', { method: 'POST', headers: { ...bearer('staff-jwt'), 'Content-Type': 'application/json' }, body: 'null' });
    expect((await h(req)).status).toBe(400);
  });
  it('declared or actual oversize body → 413', async () => {
    const h = await boot();
    const big = JSON.stringify({ ...OK_BODY, reason: 'x'.repeat(5000) });
    const req = new Request('http://edge.test/fn', { method: 'POST', headers: { ...bearer('staff-jwt'), 'Content-Type': 'application/json' }, body: big });
    expect((await h(req)).status).toBe(413);
    expect(spy.rpcCalls).toHaveLength(0);
  });
});

describe('call-inspector: audit gate runs before any data is read', () => {
  it.each([
    ['not staff', { code: '42501', message: 'forbidden' }, 403, 'Forbidden'],
    ['step-up needed', { code: '42501', message: 'step_up_required' }, 403, 'Step-up required'],
    ['rate limited', { code: 'SR429', message: 'inspector_rate_limited' }, 429, 'Rate limited'],
    ['kill switch', { code: '55000', message: 'inspector_disabled' }, 503, 'Inspector is disabled'],
    ['database failure', { code: 'XX000', message: 'boom' }, 500, 'Audit failed'],
  ])('%s → %i and the service-role client is never created', async (_n, error, status, text) => {
    world.rpc = { error };
    const h = await boot();
    const res = await h(post(OK_BODY, bearer('staff-jwt')));
    expect(res.status).toBe(status);
    expect((await jsonOf(res)).error).toBe(text);
    expect(spy.adminCreated).toBe(0);
    expect(spy.adminFrom).toHaveLength(0);
  });
  it('audit RPC receives action, trimmed reason, call id and the caller JWT', async () => {
    world.tables.calls = { transcript: 'hello' };
    const h = await boot();
    await h(post({ ...OK_BODY, reason: '  support ticket 4521  ' }, bearer('staff-jwt')));
    expect(spy.rpcCalls[0]).toEqual({ name: 'inspector_log_access', args: { p_action: 'transcript', p_vapi_call_id: 'call-123', p_reason: 'support ticket 4521', p_target_user_id: null } });
    expect(spy.callerHeaders[0]).toEqual({ Authorization: 'Bearer staff-jwt' });
  });
});

describe('call-inspector: transcript', () => {
  it('masks phone, e-mail and card numbers and caps line count', async () => {
    const lines = Array.from({ length: 500 }, (_v, i) => (i === 0 ? 'Caller: call me on +1 415 555 0132 or a.b@example.com, card 4242 4242 4242 4242' : `line ${i}`));
    world.tables.calls = { transcript: lines.join('\n') };
    const h = await boot();
    const body = await jsonOf(await h(post(OK_BODY, bearer('staff-jwt'))));
    expect(body.sealed).toBe(false);
    expect(body.lines).toHaveLength(400);
    expect(body.lines[0]).not.toMatch(/415|example\.com|4242/);
    expect(body.lines[0]).toContain('[phone]');
    expect(body.lines[0]).toContain('[email]');
    expect(body.lines[0]).toContain('[card]');
  });
  it('tenant-sealed transcripts are never opened', async () => {
    world.tables.calls = { transcript: 'sealed://v1/abcdef' };
    const h = await boot();
    const body = await jsonOf(await h(post(OK_BODY, bearer('staff-jwt'))));
    expect(body).toMatchObject({ sealed: true, lines: [] });
  });
  it('no transcript → 404', async () => {
    const h = await boot();
    expect((await h(post(OK_BODY, bearer('staff-jwt')))).status).toBe(404);
  });
});

describe('call-inspector: sandbox replay', () => {
  it('no stored timeline → 404', async () => {
    const h = await boot();
    expect((await h(post({ ...OK_BODY, action: 'replay' }, bearer('staff-jwt')))).status).toBe(404);
  });
  it('re-evaluates numeric signals only and reports what would flag now', async () => {
    const summary = { turnCount: 6, turnP95: 1200, turnMax: 1500, toolFailed: 1, asrConfidenceAvg: 0.9, asrLowConfidenceTurns: 0 };
    world.tables.call_traces = { timeline: { vapiCallId: 'call-123', summary, events: [] }, flags: ['slow_response'] };
    const h = await boot();
    const res = await h(post({ ...OK_BODY, action: 'replay' }, bearer('staff-jwt')));
    expect(res.status).toBe(200);
    const { replay } = await jsonOf(res);
    expect(replay.wouldFlagNow).toContain('tool_failure');
    expect(replay.noLongerFlagged).toContain('slow_response');
    expect(replay.notReplayable).toEqual(['long_silence', 'repeated_ask', 'abrupt_hangup']);
  });
});
