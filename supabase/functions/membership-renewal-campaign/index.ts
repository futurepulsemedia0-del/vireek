// supabase/functions/membership-renewal-campaign/index.ts
//
// JWT-authenticated control plane for the renewal campaign list.
//   actions: list | send_reminder      (account owner, or team member with can_view_billing)
// Account is derived from the session, never from the body. Reminders reuse the pipeline's transactional notice text and
// the same fraud-guarded SMS sender; members who opted out, are closed, past their renewal date or were contacted within
// REMINDER_COOLDOWN_HOURS are never messaged. NOT LIVE-VERIFIED against real SMS/email delivery.
// Deploy: supabase functions deploy membership-renewal-campaign

import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import { sendEmail } from "../_shared/notify/deliver.ts";
import { sendGuardedSms } from "../_shared/messaging/gatedSend.ts";
import { MAX_REMINDERS_PER_REQUEST, canManageRenewals, clampWindowDays, isSegment, matchesSegment, noticeKeyForDays, reminderBlock } from "../_shared/membershipRenewal/campaign.ts";
import { cardLabel, daysUntil, escapeHtml, renewalNoticeMessage, renewalUrl, type PaymentRoute } from "../_shared/membershipRenewal/logic.ts";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey" };
const json = (d: unknown, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ROW_CAP = 500;
const MAX_BODY_BYTES = 8 * 1024;

const SELECT =
  "id, period_end, stage, quote_status, payment_route, amount_cents, previous_amount_cents, notices_sent, price_change_notice_sent_at, quote_token, outcome, " +
  "memberships:membership_id(customer_name, customer_email, customer_phone, status, auto_renew, card_brand, card_last4), membership_plans:plan_id(name)";

// deno-lint-ignore no-explicit-any
type Any = any;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const url = Deno.env.get("SUPABASE_URL"), svc = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !svc) return json({ error: "Server not configured" }, 500);
  const siteUrl = (Deno.env.get("SITE_URL") || "https://vireek.com").replace(/\/$/, "");
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "Unauthorized" }, 401);
  const admin = createClient(url, svc, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: u, error: uErr } = await admin.auth.getUser(token);
  if (uErr || !u?.user) return json({ error: "Unauthorized" }, 401);
  const user = u.user;

  const { data: profile } = await admin.from("profiles").select("id, role, email").eq("id", user.id).maybeSingle();
  let ownerId: string | null = profile?.role === "owner" ? user.id : null;
  let teamPermissions: Record<string, unknown> | null = null;
  let customRolePermissions: Record<string, unknown> | null = null;
  if (!ownerId) {
    const { data: tm } = await admin
      .from("team_members")
      .select("account_owner_id, permissions, custom_role:custom_roles(permissions)")
      .eq("member_email", profile?.email ?? user.email ?? "")
      .maybeSingle();
    if (tm?.account_owner_id) {
      ownerId = tm.account_owner_id as string;
      teamPermissions = (tm.permissions as Record<string, unknown> | null) ?? null;
      customRolePermissions = ((tm.custom_role as { permissions?: Record<string, unknown> } | null)?.permissions) ?? null;
    }
  }
  if (!ownerId) return json({ error: "No account" }, 403);
  if (!canManageRenewals({ role: profile?.role, teamPermissions, customRolePermissions })) return json({ error: "Forbidden" }, 403);
  const owner: string = ownerId;

  const raw = await req.text();
  if (raw.length > MAX_BODY_BYTES) return json({ error: "Payload too large" }, 413);
  let body: Record<string, unknown>;
  try { body = JSON.parse(raw) as Record<string, unknown>; } catch { return json({ error: "Invalid JSON" }, 400); }
  if (body === null || typeof body !== "object" || Array.isArray(body)) return json({ error: "Invalid JSON" }, 400);
  const action = String(body.action ?? "");
  const now = new Date();

  /** Latest outreach timestamp per cycle (reminders only count toward the cooldown). */
  async function lastOutreach(cycleIds: string[]): Promise<Map<string, string>> {
    const out = new Map<string, string>();
    if (!cycleIds.length) return out;
    const { data } = await admin.from("membership_renewal_outreach").select("cycle_id, created_at").eq("user_id", owner).eq("kind", "reminder").in("cycle_id", cycleIds).order("created_at", { ascending: false });
    for (const r of (data ?? []) as Any[]) if (!out.has(r.cycle_id)) out.set(r.cycle_id, r.created_at);
    return out;
  }

  switch (action) {
    case "list": {
      const segment = body.segment === undefined ? "all" : body.segment;
      if (!isSegment(segment)) return json({ error: "segment" }, 400);
      const windowDays = clampWindowDays(body.window_days);
      const from = new Date(now.getTime() - 30 * 86_400_000).toISOString();
      const to = new Date(now.getTime() + windowDays * 86_400_000).toISOString();
      const { data, error } = await admin.from("membership_renewal_cycles").select(SELECT).eq("user_id", owner).is("outcome", null).gte("period_end", from).lte("period_end", to).order("period_end", { ascending: true }).limit(ROW_CAP);
      if (error) return json({ error: "Could not load renewals" }, 500);
      const cycles = (data ?? []) as Any[];
      const last = await lastOutreach(cycles.map((c) => c.id));
      const rows = cycles
        .map((c) => ({
          id: c.id, period_end: c.period_end, stage: c.stage, quote_status: c.quote_status, payment_route: c.payment_route,
          amount_cents: c.amount_cents, previous_amount_cents: c.previous_amount_cents, notices_sent: c.notices_sent ?? [],
          price_change_notice_sent_at: c.price_change_notice_sent_at ?? null,
          last_outreach_at: last.get(c.id) ?? null,
          customer_name: c.memberships?.customer_name ?? null, customer_email: c.memberships?.customer_email ?? null,
          customer_phone: c.memberships?.customer_phone ?? null, member_status: c.memberships?.status ?? null,
          auto_renew: c.memberships?.auto_renew ?? null, plan_name: c.membership_plans?.name ?? null,
        }))
        .filter((r) => matchesSegment(r, segment));
      return json({ rows, truncated: cycles.length >= ROW_CAP });
    }

    case "send_reminder": {
      const ids = Array.isArray(body.cycle_ids) ? [...new Set((body.cycle_ids as unknown[]).map(String))] : [];
      if (ids.length === 0 || ids.length > MAX_REMINDERS_PER_REQUEST || !ids.every((i) => UUID.test(i))) return json({ error: "cycle_ids" }, 400);
      const { data, error } = await admin.from("membership_renewal_cycles").select(SELECT).eq("user_id", owner).in("id", ids);
      if (error) return json({ error: "Could not load renewals" }, 500);
      const found = new Map(((data ?? []) as Any[]).map((c) => [c.id as string, c]));
      const last = await lastOutreach([...found.keys()]);
      const results: { id: string; sent: boolean; blocked?: string }[] = [];

      for (const id of ids) {
        const c = found.get(id);
        if (!c) { results.push({ id, sent: false, blocked: "not_found" }); continue; }
        const m = c.memberships ?? {};
        const blocked = reminderBlock({
          now, periodEnd: c.period_end, outcome: c.outcome ?? null, quoteStatus: c.quote_status, membershipStatus: m.status ?? "",
          autoRenew: m.auto_renew === true, hasPhone: !!m.customer_phone, hasEmail: !!m.customer_email, lastOutreachAt: last.get(id) ?? null,
        });
        if (blocked) { results.push({ id, sent: false, blocked }); continue; }

        // Claim first (cooldown record), then send; roll the claim back if nothing could be sent.
        const channels = [m.customer_phone ? "sms" : null, m.customer_email ? "email" : null].filter((x): x is string => !!x);
        const { data: claim, error: claimErr } = await admin.from("membership_renewal_outreach").insert({ user_id: owner, cycle_id: id, kind: "reminder", channels, created_by: user.id }).select("id").single();
        if (claimErr || !claim) { results.push({ id, sent: false, blocked: "error" }); continue; }

        const msg = renewalNoticeMessage(noticeKeyForDays(daysUntil(c.period_end, now)), {
          customerName: m.customer_name ?? "", planName: c.membership_plans?.name ?? "your plan",
          amountCents: c.amount_cents, previousCents: c.previous_amount_cents, periodEnd: c.period_end,
          route: c.payment_route as PaymentRoute, cardLabel: cardLabel(m.card_brand, m.card_last4), url: renewalUrl(siteUrl, c.quote_token),
        });
        let delivered = false;
        if (m.customer_phone) {
          try {
            const r = (await sendGuardedSms(admin, owner, m.customer_phone, msg.text, { purpose: "service", source: "membership-renewal-campaign" })) as Any;
            if (!(r && r.ok === false)) delivered = true;
          } catch (e) { console.error(JSON.stringify({ event: "renewal_campaign_sms_failed", error: String(e) })); }
        }
        if (m.customer_email) {
          const html = `<p style="font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;font-size:15px;line-height:1.5">${escapeHtml(msg.text)}</p>`;
          try { await sendEmail(m.customer_email, msg.subject, html, msg.text); delivered = true; } catch (e) { console.error(JSON.stringify({ event: "renewal_campaign_email_failed", error: String(e) })); }
        }
        if (!delivered) {
          await admin.from("membership_renewal_outreach").delete().eq("id", claim.id);
          results.push({ id, sent: false, blocked: "delivery_failed" });
          continue;
        }
        // The reminder states the new and the old price: record it as the price-change notice if none is on file yet.
        if (c.amount_cents > c.previous_amount_cents && !c.price_change_notice_sent_at) {
          await admin.from("membership_renewal_cycles").update({ price_change_notice_sent_at: now.toISOString(), updated_at: now.toISOString() }).eq("id", id).eq("user_id", owner);
        }
        results.push({ id, sent: true });
      }
      return json({ results });
    }

    default:
      return json({ error: "Unknown action" }, 400);
  }
});
