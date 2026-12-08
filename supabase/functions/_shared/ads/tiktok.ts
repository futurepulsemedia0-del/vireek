// TikTok Ads (Marketing API) — READ-ONLY import of campaigns + daily spend/conversions.
// NOT LIVE-VERIFIED: written from TikTok's public docs, never run against a real account (VERIFY every endpoint/field).
// Secrets: TIKTOK_ADS_APP_ID, TIKTOK_ADS_APP_SECRET
// TikTok answers HTTP 200 with a non-zero `code` on failure, so every call checks the body.

import { HttpError } from "./common.ts";
import type { CampaignSnapshot } from "./google.ts";
import { type ImportDaily, moneyToCents, normalizeDay, readOnlyCampaign, toConversions, toCount } from "./importCommon.ts";

const API = () => Deno.env.get("TIKTOK_ADS_API_BASE") ?? "https://business-api.tiktok.com/open_api/v1.3";

export function tiktokAuthUrl(redirectUri: string, state: string): string {
  const u = new URL("https://business-api.tiktok.com/portal/auth");
  u.searchParams.set("app_id", Deno.env.get("TIKTOK_ADS_APP_ID") ?? "");
  u.searchParams.set("state", state);
  u.searchParams.set("redirect_uri", redirectUri);
  return u.toString();
}

interface TtEnvelope<T> { code: number; message?: string; data?: T }

async function ttCall<T>(url: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(25_000) });
  const text = await res.text();
  let body: TtEnvelope<T>;
  try { body = JSON.parse(text) as TtEnvelope<T>; } catch { throw new HttpError(res.status, `TikTok returned an unreadable response (HTTP ${res.status}).`); }
  if (!res.ok || body.code !== 0) {
    const msg = body.message ?? `HTTP ${res.status}`;
    // Auth problems surface as "reconnect required" so ads-sync flags the account instead of retrying forever.
    if (res.status === 401 || /access.?token|auth/i.test(msg)) throw new Error(`TikTok authorization failed; reconnect required. ${msg}`);
    throw new HttpError(res.status === 200 ? 400 : res.status, msg);
  }
  return body.data as T;
}

const tt = <T>(path: string, token: string, params: Record<string, string | number>) => {
  const u = new URL(`${API()}${path}`);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, String(v));
  return ttCall<T>(u.toString(), { headers: { "Access-Token": token } });
};

export async function exchangeTiktokCode(authCode: string): Promise<{ access_token: string; advertiser_ids: string[] }> {
  const d = await ttCall<{ access_token: string; advertiser_ids?: (string | number)[] }>(`${API()}/oauth2/access_token/`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ app_id: Deno.env.get("TIKTOK_ADS_APP_ID") ?? "", secret: Deno.env.get("TIKTOK_ADS_APP_SECRET") ?? "", auth_code: authCode }),
  });
  return { access_token: d.access_token, advertiser_ids: (d.advertiser_ids ?? []).map(String) };
}

export async function listTiktokAdvertisers(token: string, ids: string[]) {
  if (!ids.length) return [];
  const d = await tt<{ list?: { advertiser_id: string | number; name?: string; currency?: string; status?: string }[] }>(
    "/advertiser/info/", token, { advertiser_ids: JSON.stringify(ids), fields: JSON.stringify(["name", "currency", "status"]) });
  return (d.list ?? []).filter((a) => !a.status || a.status === "STATUS_ENABLE")
    .map((a) => ({ id: String(a.advertiser_id), name: a.name ?? `TikTok ${a.advertiser_id}`, currency: a.currency ?? "USD" }));
}

const statusOf = (s: string | undefined): CampaignSnapshot["status"] =>
  s === "ENABLE" ? "enabled" : s === "DISABLE" ? "paused" : s === "DELETE" ? "removed" : "unknown";

export async function fetchTiktokCampaigns(token: string, advertiserId: string): Promise<CampaignSnapshot[]> {
  const out: CampaignSnapshot[] = [];
  for (let page = 1, pages = 1; page <= pages && page <= 100; page++) {
    const d = await tt<{ list?: { campaign_id: string | number; campaign_name?: string; operation_status?: string }[]; page_info?: { total_page?: number } }>(
      "/campaign/get/", token, { advertiser_id: advertiserId, page, page_size: 200 });
    pages = d.page_info?.total_page ?? 1;
    for (const c of d.list ?? []) {
      if (c.operation_status === "DELETE") continue;
      out.push(readOnlyCampaign({ external_id: String(c.campaign_id), name: c.campaign_name ?? `Campaign ${c.campaign_id}`, status: statusOf(c.operation_status) }));
    }
  }
  return out;
}

export function parseTiktokReport(list: { dimensions?: { campaign_id?: string | number; stat_time_day?: string }; metrics?: Record<string, string | number> }[]): ImportDaily[] {
  const out: ImportDaily[] = [];
  for (const r of list) {
    const day = normalizeDay(String(r.dimensions?.stat_time_day ?? ""));
    const id = String(r.dimensions?.campaign_id ?? "");
    if (!day || !/^\d+$/.test(id)) continue;
    const m = r.metrics ?? {};
    out.push({ external_id: id, day, impressions: toCount(m.impressions), clicks: toCount(m.clicks), cost_cents: moneyToCents(m.spend), conversions: toConversions(m.conversion) });
  }
  return out;
}

export async function fetchTiktokDaily(token: string, advertiserId: string, since: string, until: string): Promise<ImportDaily[]> {
  const out: ImportDaily[] = [];
  for (let page = 1, pages = 1; page <= pages && page <= 200; page++) {
    const d = await tt<{ list?: any[]; page_info?: { total_page?: number } }>("/report/integrated/get/", token, {
      advertiser_id: advertiserId, report_type: "BASIC", data_level: "AUCTION_CAMPAIGN",
      dimensions: JSON.stringify(["campaign_id", "stat_time_day"]),
      metrics: JSON.stringify(["spend", "impressions", "clicks", "conversion"]),
      start_date: since, end_date: until, page, page_size: 1000,
    });
    pages = d.page_info?.total_page ?? 1;
    out.push(...parseTiktokReport(d.list ?? []));
  }
  return out;
}
