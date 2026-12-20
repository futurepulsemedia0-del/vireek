// @vitest-environment node
/* eslint-disable @typescript-eslint/no-explicit-any */
// Receiver-level tests for knowledge-embed: real index.ts, hand-rolled fake Supabase client, mocked Cohere fetch.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadHandler, jsonOf, type Handler } from '../_shared/testing/edgeHarness.ts';

const sb = vi.hoisted(() => ({ create: ((): unknown => { throw new Error('createClient not wired'); }) as (...a: unknown[]) => unknown }));
vi.mock('npm:@supabase/supabase-js@2.57.4', () => ({ createClient: (...a: unknown[]) => sb.create(...a) }));

const SERVICE = 'service-role-key';
const post = (headers: Record<string, string> = { Authorization: `Bearer ${SERVICE}` }, body: unknown = {}) =>
  new Request('http://edge.test/knowledge-embed', { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });

interface World {
  queue: any[]; raced: Set<string>; updates: Array<{ id: string; version: unknown }>; rpcCalls: Array<{ fn: string; args: any }>;
  usageRows: any[]; userIdFilter: string | null; fetchedBatches: number; authedUser: boolean; ownerId: unknown;
}
let w: World;
let handler: Handler;
let embedCalls = 0;

function client(_url: string, key: string) {
  const isAdmin = key === SERVICE;
  return {
    auth: { getUser: () => Promise.resolve({ data: { user: w.authedUser ? { id: 'caller' } : null } }) },
    rpc: (fn: string, args: any) => {
      w.rpcCalls.push({ fn, args });
      if (fn === 'get_account_owner_id') return Promise.resolve({ data: w.ownerId, error: null });
      return Promise.resolve({ data: 0, error: null });
    },
    from: (table: string) => {
      if (table === 'cost_usage_events') return { upsert: (row: any) => { w.usageRows.push(row); return Promise.resolve({ error: null }); } };
      if (!isAdmin) throw new Error('only the admin client may touch knowledge_articles');
      return {
        select: () => {
          const q: any = {};
          q.eq = (col: string, val: string) => { if (col === 'user_id') w.userIdFilter = val; return q; };
          q.neq = () => q; q.order = () => q; q.limit = () => q;
          q.then = (res: any) => { w.fetchedBatches++; const rows = w.queue.splice(0); return Promise.resolve({ data: rows, error: null }).then(res); };
          return q;
        },
        update: () => {
          const rec: { id?: string; version?: unknown } = {};
          const u: any = {};
          u.eq = (col: string, val: any) => { if (col === 'id') rec.id = val; if (col === 'version') rec.version = val; return u; };
          u.select = () => { w.updates.push({ id: rec.id!, version: rec.version }); return Promise.resolve({ data: w.raced.has(rec.id!) ? [] : [{ id: rec.id }], error: null }); };
          return u;
        },
      };
    },
  };
}

const art = (id: string, over: any = {}) => ({ id, user_id: 'tenantA', version: 3, title: `T${id}`, summary: 'sum', body: 'body', keywords: ['k'], category: null, ...over });

beforeEach(async () => {
  w = { queue: [], raced: new Set(), updates: [], rpcCalls: [], usageRows: [], userIdFilter: null, fetchedBatches: 0, authedUser: true, ownerId: 'tenantA' };
  embedCalls = 0;
  sb.create = client as never;
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.stubGlobal('fetch', vi.fn(async (_u: string, init: any) => {
    embedCalls++;
    const n = JSON.parse(init.body).texts.length;
    return { ok: true, status: 200, json: async () => ({ embeddings: { float: Array.from({ length: n }, () => [0.1, 0.2]) }, meta: { billed_units: { input_tokens: 40 } } }) };
  }));
  handler = await loadHandler(() => import('./index.ts'), {
    SUPABASE_URL: 'http://db.test', SUPABASE_SERVICE_ROLE_KEY: SERVICE, SUPABASE_ANON_KEY: 'anon', COHERE_API_KEY: 'k', COHERE_EMBED_MODEL: 'embed-test-v1',
  });
});

describe('knowledge-embed', () => {
  it('skips quietly without an embedding provider', async () => {
    handler = await loadHandler(() => import('./index.ts'), { SUPABASE_URL: 'http://db.test', SUPABASE_SERVICE_ROLE_KEY: SERVICE });
    expect(await jsonOf(await handler(post()))).toMatchObject({ skipped: true, embedded: 0 });
  });
  it('rejects a caller that is neither the service role nor a signed-in user', async () => {
    w.authedUser = false;
    expect((await handler(post({ Authorization: 'Bearer nope' }))).status).toBe(401);
  });
  it('rejects a signed-in user without an account', async () => {
    w.ownerId = null;
    expect((await handler(post({ Authorization: 'Bearer user-jwt' }))).status).toBe(403);
  });
  it('scopes a signed-in user to its own account and ignores a tenant id in the body', async () => {
    w.queue = [art('a1')];
    await handler(post({ Authorization: 'Bearer user-jwt' }, { user_id: 'someone-else' }));
    expect(w.userIdFilter).toBe('tenantA');
    expect(w.rpcCalls.find((c) => c.fn === 'knowledge_requeue_model_mismatch')!.args).toMatchObject({ p_model: 'embed-test-v1', p_user_id: 'tenantA' });
  });
  it('embeds the queue, pins each write to the version it read, and attributes usage to the tenant', async () => {
    w.queue = [art('a1'), art('a2', { user_id: 'tenantB', version: 7 })];
    expect(await jsonOf(await handler(post()))).toEqual({ embedded: 2, failed: 0, skipped: 0, model: 'embed-test-v1' });
    expect(w.updates).toEqual([{ id: 'a1', version: 3 }, { id: 'a2', version: 7 }]);
    expect(w.usageRows.map((r) => r.user_id).sort()).toEqual(['tenantA', 'tenantB']);
  });
  it('does not mark an article fresh when it was edited while embedding', async () => {
    w.queue = [art('a1'), art('a2')]; w.raced.add('a2');
    expect(await jsonOf(await handler(post()))).toMatchObject({ embedded: 1, skipped: 1, failed: 0 });
  });
  it('writes nothing when the provider fails', async () => {
    w.queue = [art('a1')];
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 429 })));
    expect(await jsonOf(await handler(post()))).toMatchObject({ embedded: 0, failed: 1 });
    expect(w.updates).toHaveLength(0);
    expect(embedCalls).toBe(0);
  });
});
