// Deploy: supabase functions deploy lead-scoring
// Actions (POST JSON, user JWT required): get_config | save_config | score | backtest
// Writes use the service role AFTER the owner / can_manage_team gate below. Everything is
// scoped to the resolved account owner id; client-supplied ids are only ever used as filters
// inside that scope.
import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import { DEFAULT_CONFIG, MODEL_VERSION, backtest, configHash, normalizeConfig, scoreLead, type BacktestSample } from "../_shared/lead-scoring/engine.ts";
import { loadLeads } from "../_shared/lead-scoring/load.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
const fail = (status: number, error: string, detail: string) => json({ error, detail }, status);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SCORE_MAX_LEADS = 500;
const BACKTEST_MAX_LEADS = 5000;
const SCORE_COOLDOWN_MS = 10_000;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 200, headers: corsHeaders });
  if (req.method !== "POST") return fail(405, "METHOD", "Method not allowed");

  const admin = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", { auth: { persistSession: false } });
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return fail(401, "UNAUTHENTICATED", "Missing Authorization header.");
  const { data: u, error: ue } = await admin.auth.getUser(token);
  if (ue || !u?.user) return fail(401, "UNAUTHENTICATED", "Invalid or expired session.");
  const user = u.user;

  const { data: profile } = await admin.from("profiles").select("id, role, email").eq("id", user.id).maybeSingle();
  let ownerId: string | null = profile?.role === "owner" ? user.id : null;
  let perms: Record<string, unknown> = {};
  if (!ownerId) {
    const { data: tm } = await admin
      .from("team_members")
      .select("account_owner_id, permissions, custom_role:custom_roles(permissions)")
      .eq("member_email", profile?.email ?? user.email ?? "")
      .maybeSingle();
    if (tm?.account_owner_id) {
      ownerId = tm.account_owner_id;
      perms = { ...((tm.permissions as Record<string, unknown>) ?? {}), ...(((tm.custom_role as { permissions?: Record<string, unknown> } | null)?.permissions) ?? {}) };
    }
  }
  if (!ownerId) return fail(403, "FORBIDDEN", "No account found for this user.");
  const isManager = profile?.role === "owner" || perms.can_manage_team === true;
  if (!isManager) return fail(403, "FORBIDDEN", "You don't have permission to manage lead scoring.");
  const accountOwnerId: string = ownerId;

  const args = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const action = String(args.action ?? "");

  async function effectiveConfig() {
    const { data } = await admin.from("lead_scoring_settings").select("config, updated_at").eq("user_id", accountOwnerId).maybeSingle();
    return { cfg: normalizeConfig(data?.config ?? {}), updatedAt: (data?.updated_at as string | null) ?? null };
  }

  try {
    switch (action) {
      case "get_config": {
        const { cfg, updatedAt } = await effectiveConfig();
        return json({ config: cfg, defaults: DEFAULT_CONFIG, configHash: configHash(cfg), modelVersion: MODEL_VERSION, updatedAt });
      }

      case "save_config": {
        const cfg = normalizeConfig(args.config);
        const { error } = await admin.from("lead_scoring_settings").upsert({ user_id: accountOwnerId, config: cfg, updated_by: user.id, updated_at: new Date().toISOString() });
        if (error) throw error;
        return json({ config: cfg, configHash: configHash(cfg), modelVersion: MODEL_VERSION });
      }

      case "score": {
        let leadIds: string[] | undefined;
        if (args.leadIds !== undefined) {
          if (!Array.isArray(args.leadIds) || args.leadIds.length > 200 || !args.leadIds.every((x) => typeof x === "string" && UUID_RE.test(x))) return fail(400, "INVALID", "leadIds must be up to 200 UUIDs.");
          leadIds = args.leadIds as string[];
        } else {
          // Bulk rescoring is rate limited per account.
          const { data: last } = await admin.from("lead_priority_scores").select("scored_at").eq("user_id", accountOwnerId).order("scored_at", { ascending: false }).limit(1).maybeSingle();
          if (last && Date.now() - Date.parse(last.scored_at as string) < SCORE_COOLDOWN_MS) return fail(429, "RATE_LIMITED", "Scored a moment ago — try again in a few seconds.");
        }
        const { cfg } = await effectiveConfig();
        const hash = configHash(cfg);
        const now = new Date();
        const leads = await loadLeads(admin, accountOwnerId, { leadIds, limit: SCORE_MAX_LEADS });
        const rows = leads.map(({ input }) => {
          const r = scoreLead(input, cfg, now);
          const { serviceZips: _z, ...inputs } = input;
          return { lead_id: input.id as string, user_id: accountOwnerId, score: r.score, grade: r.grade, reasons: r.reasons, inputs, model_version: r.modelVersion, config_hash: hash, scored_at: now.toISOString() };
        });
        for (let i = 0; i < rows.length; i += 200) {
          const { error } = await admin.from("lead_priority_scores").upsert(rows.slice(i, i + 200), { onConflict: "lead_id" });
          if (error) throw error;
        }
        return json({ scored: rows.length, configHash: hash });
      }

      case "backtest": {
        const maturityDays = Math.min(365, Math.max(7, Number.isFinite(Number(args.maturityDays)) ? Math.floor(Number(args.maturityDays)) : 45));
        const cfg = args.config ? normalizeConfig(args.config) : (await effectiveConfig()).cfg; // what-if configs are never saved here
        const now = new Date();
        const leads = await loadLeads(admin, accountOwnerId, { limit: BACKTEST_MAX_LEADS });
        const samples: BacktestSample[] = [];
        let open = 0;
        for (const l of leads) {
          const won = l.stage === "won" || l.hasJob;
          const lost = l.stage === "lost";
          const mature = (now.getTime() - Date.parse(l.input.createdAt)) / 86_400_000 >= maturityDays;
          if (won || lost || mature) samples.push({ lead: l.input, won });
          else open++;
        }
        const report = backtest(samples, cfg, now);
        return json({
          report,
          excludedStillOpen: open,
          loaded: leads.length,
          truncated: leads.length >= BACKTEST_MAX_LEADS,
          maturityDays,
          configHash: configHash(cfg),
          definition: "won = stage 'won' or a non-cancelled linked job; lost = stage 'lost' or no win after maturityDays; younger open leads are excluded. Prior-job counts use only jobs created before each lead.",
        });
      }

      default:
        return fail(400, "INVALID", "Unknown action.");
    }
  } catch (error) {
    console.error(JSON.stringify({ event: "lead_scoring_failed", action, error: error instanceof Error ? error.message : String(error) }));
    return fail(500, "INTERNAL", "Something went wrong. Please try again.");
  }
});
