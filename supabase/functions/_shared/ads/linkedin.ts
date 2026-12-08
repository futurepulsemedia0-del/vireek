// LinkedIn Marketing — READ-ONLY import of campaigns + daily spend/conversions.
// NOT LIVE-VERIFIED: written from LinkedIn's public docs, never run against a real account (VERIFY every endpoint/field).
// LinkedIn only grants these scopes (r_ads, r_ads_reporting) to apps approved for the Advertising API.
// Secrets: LINKEDIN_ADS_CLIENT_ID, LINKEDIN_ADS_CLIENT_SECRET
// Required env: LINKEDIN_API_VERSION  (YYYYMM; LinkedIn retires old versions, so there is deliberately NO default —
// TODO(owner): pin a currently supported version).

import { fetchJson } from "./common.ts";
import type { CampaignSnapshot } from "./google.ts";
import { type ImportDaily, moneyToCents, readOnlyCampaign, splitDate, toConversions, toCount, ymd } from "./importCommon.ts";

const REST = "https://api.linkedin.com/rest";

export function linkedinAuthUrl(redirectUri: string, state: string): string {
  const u = new URL("https://www.linkedin.com/oauth/v2/authorization");
  u.searchParams.set("response_type", "code");
  u.searchParams.set("client_id", Deno.env.get("LINKEDIN_ADS_CLIENT_ID") ?? "");
  u.searchParams.set("redirect_uri", redirectUri);
  u.searchParams.set("state", state);
  u.searchParams.set("scope", "r_ads r_ads_reporting");
  return u.toString();
}

type Tok = { access_token: string; expires_in: number; refresh_token?: string };
const tokenCall = (params: Record<string, string>) =>
  fetchJson<Tok>("https://www.linkedin.com/oauth/v2/accessToken", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: Deno.env.get("LINKEDIN_ADS_CLIENT_ID") ?? "", client_secret: Deno.env.get("LINKEDIN_ADS_CLIENT_SECRET") ?? "", ...params,
    }),
  }, 1);
export const exchangeLinkedinCode = (code: string, redirectUri: string) => tokenCall({ grant_type: "authorization_code", code, redirect_uri: redirectUri });
/** Only approved partner apps receive refresh tokens; others must reconnect when the (~60 day) access token ends. */
export const refreshLinkedinToken = (refresh_token: string) => tokenCall({ grant_type: "refresh_token", refresh_token });

function liHeaders(token: string): HeadersInit {
  const version = Deno.env.get("LINKEDIN_API_VERSION");
  if (!version) throw new Error("LINKEDIN_API_VERSION is not set on the server.");
  return { Authorization: `Bearer ${token}`, "Linkedin-Version": version, "X-Restli-Protocol-Version": "2.0.0" };
}

async function liPaged<T>(url: string, token: string): Promise<T[]> {
  const out: T[] = [];
  let pageToken: string | undefined;
  for (let guard = 0; guard < 100; guard++) {
    const u = new URL(url);
    if (pageToken) u.searchParams.set("pageToken", pageToken);
    const r = await fetchJson<{ elements?: T[]; metadata?: { nextPageToken?: string } }>(u.toString(), { headers: liHeaders(token) });
    out.push(...(r.elements ?? []));
    pageToken = r.metadata?.nextPageToken;
    if (!pageToken) break;
  }
  return out;
}

export async function listLinkedinAdAccounts(token: string) {
  const rows = await liPaged<{ id: number | string; name?: string; currency?: string; status?: string }>(
    `${REST}/adAccounts?q=search&search=(status:(values:List(ACTIVE)))&pageSize=100`, token);
  return rows.map((a) => ({ id: String(a.id), name: a.name ?? `LinkedIn account ${a.id}`, currency: a.currency ?? "USD" }));
}

const statusOf = (s: string | undefined): CampaignSnapshot["status"] =>
  s === "ACTIVE" ? "enabled" : s === "PAUSED" ? "paused" : s === "REMOVED" || s === "CANCELED" || s === "ARCHIVED" ? "removed" : "unknown";

export async function fetchLinkedinCampaigns(token: string, accountId: string): Promise<CampaignSnapshot[]> {
  const rows = await liPaged<{ id: number | string; name?: string; status?: string }>(`${REST}/adAccounts/${accountId}/adCampaigns?q=search&pageSize=100`, token);
  return rows.filter((c) => c.status !== "REMOVED" && c.status !== "ARCHIVED")
    .map((c) => readOnlyCampaign({ external_id: String(c.id), name: c.name ?? `Campaign ${c.id}`, status: statusOf(c.status) }));
}

interface LiAnalyticsRow {
  pivotValues?: string[];
  dateRange?: { start?: { year: number; month: number; day: number } };
  impressions?: number | string; clicks?: number | string;
  costInLocalCurrency?: number | string; externalWebsiteConversions?: number | string;
}

export function parseLinkedinAnalytics(json: { elements?: LiAnalyticsRow[] }): ImportDaily[] {
  const out: ImportDaily[] = [];
  for (const e of json.elements ?? []) {
    const urn = e.pivotValues?.[0] ?? "";
    const id = urn.split(":").pop() ?? "";
    const s = e.dateRange?.start;
    if (!/^\d+$/.test(id) || !s) continue;
    out.push({
      external_id: id, day: ymd(s.year, s.month, s.day),
      impressions: toCount(e.impressions), clicks: toCount(e.clicks),
      cost_cents: moneyToCents(e.costInLocalCurrency),
      conversions: toConversions(e.externalWebsiteConversions),
    });
  }
  return out;
}

export async function fetchLinkedinDaily(token: string, accountId: string, since: string, until: string): Promise<ImportDaily[]> {
  const a = splitDate(since), b = splitDate(until);
  const url = `${REST}/adAnalytics?q=analytics&pivot=CAMPAIGN&timeGranularity=DAILY` +
    `&dateRange=(start:(year:${a.y},month:${a.m},day:${a.d}),end:(year:${b.y},month:${b.m},day:${b.d}))` +
    `&accounts=List(urn%3Ali%3AsponsoredAccount%3A${encodeURIComponent(accountId)})` +
    `&fields=dateRange,pivotValues,impressions,clicks,costInLocalCurrency,externalWebsiteConversions`;
  return parseLinkedinAnalytics(await fetchJson(url, { headers: liHeaders(token) }));
}
