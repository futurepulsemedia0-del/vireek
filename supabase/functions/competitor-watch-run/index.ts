// supabase/functions/competitor-watch-run/index.ts
// @not-cron
//
// Staff-only "check now" for the competitive-intelligence tracker (table competitor_watch).
// POST { watch_id?: uuid }  -> checks that one enabled source, or (no id) up to 25 enabled sources, oldest check first.
//
// Fetching: public https pages only (never a logged-in area), robots.txt honoured and fail-closed, SSRF-guarded,
// identified user agent (VireekCompetitorWatch). Redirects may stay on the same site only.
// A source can be checked at most once per 10 minutes: the claim below is an atomic compare-and-set on
// last_checked_at, so two staff members (or a retry) cannot fetch the same page twice or record a change twice.
//
// Auth: signed-in Vireek staff (is_vireek_staff). Deploy:  supabase functions deploy competitor-watch-run
// Secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (platform). No third-party key is needed.

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.57.4';
import { fetchWithRobots, loadRobots, type RobotsRules, type SafeFetchOptions } from '../_shared/sarah-learn/safeFetch.ts';
import { BOT_TOKEN, BOT_USER_AGENT, checkSource, type CheckOutcome } from '../_shared/competitor-watch/check.ts';

const CORS = {
  'Access-Control-Allow-Origin': '*', // bearer-JWT endpoint; no cookies involved
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type, apikey, X-Client-Info',
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const MIN_INTERVAL_MS = 10 * 60 * 1000;
const MAX_SOURCES_PER_RUN = 25;
const KEEP_SNAPSHOTS = 100;

async function resolveHost(host: string): Promise<string[]> {
  const out: string[] = [];
  for (const t of ['A', 'AAAA'] as const) {
    try {
      out.push(...(await Deno.resolveDns(host, t)));
    } catch {
      /* no records of this type */
    }
  }
  return out;
}

interface WatchRow {
  id: string;
  competitor: string;
  source_url: string;
  content_hash: string | null;
  content_text: string | null;
}

interface ResultItem {
  id: string;
  competitor: string;
  status: CheckOutcome['status'] | 'skipped_recent' | 'skipped_busy';
  code?: string;
  summary?: string;
}

async function runOne(admin: SupabaseClient, row: WatchRow, robotsCache: Map<string, Promise<RobotsRules>>): Promise<ResultItem> {
  const base = { id: row.id, competitor: row.competitor };
  const now = new Date();

  // Atomic claim: only one caller wins per interval.
  const cutoff = new Date(now.getTime() - MIN_INTERVAL_MS).toISOString();
  const { data: claimed, error: claimErr } = await admin
    .from('competitor_watch')
    .update({ last_checked_at: now.toISOString() })
    .eq('id', row.id)
    .eq('enabled', true)
    .or(`last_checked_at.is.null,last_checked_at.lt.${cutoff}`)
    .select('id');
  if (claimErr) return { ...base, status: 'failed', code: 'DB_ERROR' };
  if (!claimed || claimed.length === 0) return { ...base, status: 'skipped_recent' };

  const fetchOpts: SafeFetchOptions = { resolveDns: resolveHost, maxBytes: 1_200_000, timeoutMs: 8000, userAgent: BOT_USER_AGENT, uaToken: BOT_TOKEN };
  const outcome = await checkSource(row, {
    getRobots: (origin) => {
      const key = origin.origin;
      let p = robotsCache.get(key);
      if (!p) {
        p = loadRobots(origin, fetchOpts);
        robotsCache.set(key, p);
      }
      return p;
    },
    fetchPage: (url, robots) => fetchWithRobots(url, robots, fetchOpts),
  });

  const stamp = new Date().toISOString();
  if (outcome.status === 'failed' || outcome.status === 'blocked_robots') {
    await admin.from('competitor_watch').update({ last_status: outcome.status, last_error_code: outcome.code }).eq('id', row.id);
    return { ...base, status: outcome.status, code: outcome.code };
  }
  if (outcome.status === 'unchanged') {
    await admin.from('competitor_watch').update({ last_status: 'unchanged', last_error_code: null }).eq('id', row.id);
    return { ...base, status: 'unchanged' };
  }

  // first_snapshot | changed: history first (unique transition makes a duplicate harmless), then the baseline.
  const snapshot =
    outcome.status === 'changed'
      ? {
          watch_id: row.id,
          previous_hash: outcome.previousHash,
          content_hash: outcome.hash,
          added_count: outcome.diff.addedCount,
          removed_count: outcome.diff.removedCount,
          diff: { added: outcome.diff.added, removed: outcome.diff.removed, truncated: outcome.diff.truncated },
          summary: outcome.summary,
        }
      : { watch_id: row.id, previous_hash: null, content_hash: outcome.hash, diff: {}, summary: outcome.summary };
  const { error: snapErr } = await admin.from('competitor_watch_snapshots').insert(snapshot);
  if (snapErr) {
    if (snapErr.code === '23505') return { ...base, status: 'skipped_busy' }; // another run recorded this exact change
    return { ...base, status: 'failed', code: 'DB_ERROR' };
  }
  const { error: updErr } = await admin
    .from('competitor_watch')
    .update({
      last_status: outcome.status,
      last_error_code: null,
      last_changed_at: stamp,
      change_summary: outcome.summary,
      content_hash: outcome.hash,
      content_text: outcome.text,
    })
    .eq('id', row.id);
  if (updErr) return { ...base, status: 'failed', code: 'DB_ERROR' };

  // Keep the newest KEEP_SNAPSHOTS rows per source.
  const { data: old } = await admin
    .from('competitor_watch_snapshots')
    .select('id')
    .eq('watch_id', row.id)
    .order('checked_at', { ascending: false })
    .range(KEEP_SNAPSHOTS, KEEP_SNAPSHOTS + 499);
  if (old && old.length > 0) {
    await admin.from('competitor_watch_snapshots').delete().in('id', old.map((r: { id: string }) => r.id));
  }
  return { ...base, status: outcome.status, summary: outcome.summary };
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return json({ ok: false, error: 'method_not_allowed' }, 405);

  const url = Deno.env.get('SUPABASE_URL');
  const svc = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !svc) return json({ ok: false, error: 'server_not_configured' }, 500);
  const admin = createClient(url, svc, { auth: { persistSession: false, autoRefreshToken: false } });

  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return json({ ok: false, error: 'unauthorized' }, 401);
  const { data: u, error: uErr } = await admin.auth.getUser(token);
  if (uErr || !u.user) return json({ ok: false, error: 'unauthorized' }, 401);
  const { data: isStaff } = await admin.rpc('is_vireek_staff', { uid: u.user.id });
  if (isStaff !== true) return json({ ok: false, error: 'forbidden' }, 403);

  let body: Record<string, unknown> = {};
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    /* an empty body means "check everything due" */
  }
  const watchId = typeof body.watch_id === 'string' ? body.watch_id : '';
  if (watchId && !UUID_RE.test(watchId)) return json({ ok: false, error: 'invalid_id' }, 400);

  let query = admin.from('competitor_watch').select('id, competitor, source_url, content_hash, content_text').eq('enabled', true);
  query = watchId ? query.eq('id', watchId) : query.order('last_checked_at', { ascending: true, nullsFirst: true }).limit(MAX_SOURCES_PER_RUN);
  const { data: rows, error } = await query;
  if (error) {
    console.error(JSON.stringify({ event: 'competitor_watch_load_failed', code: error.code }));
    return json({ ok: false, error: 'server_error' }, 500);
  }
  if (watchId && (!rows || rows.length === 0)) return json({ ok: false, error: 'not_found_or_disabled' }, 404);

  const robotsCache = new Map<string, Promise<RobotsRules>>();
  const results: ResultItem[] = [];
  for (const row of (rows ?? []) as WatchRow[]) {
    try {
      results.push(await runOne(admin, row, robotsCache));
    } catch (e) {
      console.error(JSON.stringify({ event: 'competitor_watch_check_failed', id: row.id, error: e instanceof Error ? e.name : 'unknown' }));
      results.push({ id: row.id, competitor: row.competitor, status: 'failed', code: 'UNKNOWN' });
    }
  }
  return json({ ok: true, results });
});
