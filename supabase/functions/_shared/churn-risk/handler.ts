// Weekly churn-risk run. Pure request handler: no Deno / npm imports, so vitest can run it.
// Reads signals through one service-role RPC, scores them with scoring.ts, writes the weekly snapshot
// through another. It sends nothing to customers and changes nothing about any account.

import { MODEL_VERSION, parseSignals, scoreAccount } from './scoring.ts';

export interface RpcClient {
  rpc(fn: string, args?: Record<string, unknown>): PromiseLike<{ data: unknown; error: { message: string } | null }>;
}

export interface ChurnRunDeps {
  secret: string; // expected shared secret (from env). Empty => always 401 (fail closed).
  admin: RpcClient;
  now?: () => Date;
  log?: (msg: string, extra?: Record<string, unknown>) => void;
}

export const WRITE_BATCH = 200; // keep <= the cap inside churn_risk_upsert
const MAX_ACCOUNTS = 5000;

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, x-churn-secret, apikey, x-client-info',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Monday (UTC) of the week containing `d`, as YYYY-MM-DD. */
export function weekStartUtc(d: Date): string {
  const day = d.getUTCDay(); // 0 = Sunday
  const back = (day + 6) % 7;
  const monday = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - back));
  return monday.toISOString().slice(0, 10);
}

export async function handleChurnRiskWeekly(req: Request, deps: ChurnRunDeps): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 200, headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const provided = req.headers.get('x-churn-secret') ?? '';
  if (!deps.secret || !safeEqual(provided, deps.secret)) return json({ error: 'Unauthorized' }, 401);

  const log = deps.log ?? (() => {});
  const week = weekStartUtc((deps.now ?? (() => new Date()))());

  const collected = await deps.admin.rpc('churn_risk_collect_signals', { p_limit: MAX_ACCOUNTS });
  if (collected.error) {
    log('churn-risk: collect failed', { message: collected.error.message });
    return json({ error: 'collect_failed' }, 500);
  }
  const signals = parseSignals(collected.data);
  const scored = signals.map(scoreAccount);

  let written = 0;
  let skipped = 0;
  for (let i = 0; i < scored.length; i += WRITE_BATCH) {
    const rows = scored.slice(i, i + WRITE_BATCH).map((s, j) => ({
      account_id: s.account_id,
      score: s.score,
      band: s.band,
      reasons: s.reasons,
      signals: signals[i + j],
      model_version: s.model_version,
    }));
    const res = await deps.admin.rpc('churn_risk_upsert', { p_week: week, p_rows: rows });
    if (res.error) {
      // Earlier batches are already saved and re-running the job is idempotent for the same week.
      log('churn-risk: write failed', { message: res.error.message, written });
      return json({ error: 'write_failed', week, written }, 500);
    }
    const d = (res.data ?? {}) as { written?: unknown; skipped?: unknown };
    written += typeof d.written === 'number' ? d.written : 0;
    skipped += typeof d.skipped === 'number' ? d.skipped : 0;
  }

  return json({ ok: true, week, model_version: MODEL_VERSION, accounts: scored.length, written, skipped });
}
