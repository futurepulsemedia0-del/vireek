// Microsoft Advertising (Bing Ads) — READ-ONLY import of campaigns + daily spend/conversions.
// NOT LIVE-VERIFIED: written from Microsoft's public docs, never run against a real account. TODO(owner): run a
// sync against a real account and check every URL/field below against the current API reference (VERIFY).
// Secrets: MICROSOFT_ADS_CLIENT_ID, MICROSOFT_ADS_CLIENT_SECRET, MICROSOFT_ADS_DEVELOPER_TOKEN
// Optional URL overrides (default to the documented v13 hosts): MS_ADS_CUSTOMER_URL, MS_ADS_CAMPAIGN_URL, MS_ADS_REPORTING_URL

import { fetchJson, HttpError } from "./common.ts";
import type { CampaignSnapshot } from "./google.ts";
import { type ImportDaily, normalizeDay, parseCsv, readOnlyCampaign, splitDate, toConversions, toCount, moneyToCents } from "./importCommon.ts";
import { unzipFirstFile } from "./zip.ts";

const AUTH = "https://login.microsoftonline.com/common/oauth2/v2.0";
const SCOPE = "https://ads.microsoft.com/msads.manage offline_access";
const CUSTOMER = () => Deno.env.get("MS_ADS_CUSTOMER_URL") ?? "https://clientcenter.api.bingads.microsoft.com/CustomerManagement/v13";
const CAMPAIGN = () => Deno.env.get("MS_ADS_CAMPAIGN_URL") ?? "https://campaign.api.bingads.microsoft.com/CampaignManagement/v13";
const REPORTING = () => Deno.env.get("MS_ADS_REPORTING_URL") ?? "https://reporting.api.bingads.microsoft.com/Reporting/v13";

export function microsoftAuthUrl(redirectUri: string, state: string): string {
  const u = new URL(`${AUTH}/authorize`);
  u.searchParams.set("client_id", Deno.env.get("MICROSOFT_ADS_CLIENT_ID") ?? "");
  u.searchParams.set("response_type", "code");
  u.searchParams.set("redirect_uri", redirectUri);
  u.searchParams.set("scope", SCOPE);
  u.searchParams.set("state", state);
  u.searchParams.set("prompt", "select_account");
  return u.toString();
}

type Tok = { access_token: string; expires_in: number; refresh_token?: string };
const tokenCall = (params: Record<string, string>) =>
  fetchJson<Tok>(`${AUTH}/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: Deno.env.get("MICROSOFT_ADS_CLIENT_ID") ?? "",
      client_secret: Deno.env.get("MICROSOFT_ADS_CLIENT_SECRET") ?? "",
      scope: SCOPE, ...params,
    }),
  }, 1);
export const exchangeMicrosoftCode = (code: string, redirectUri: string) => tokenCall({ grant_type: "authorization_code", code, redirect_uri: redirectUri });
/** Microsoft rotates refresh tokens: the caller must store the new one when it is returned. */
export const refreshMicrosoftToken = (refresh_token: string) => tokenCall({ grant_type: "refresh_token", refresh_token });

const headers = (token: string, customerId?: string | null, accountId?: string) => {
  const h: Record<string, string> = {
    Authorization: `Bearer ${token}`, DeveloperToken: Deno.env.get("MICROSOFT_ADS_DEVELOPER_TOKEN") ?? "", "Content-Type": "application/json",
  };
  if (customerId) h.CustomerId = customerId;
  if (accountId) h.CustomerAccountId = accountId;
  return h;
};
const post = <T>(url: string, token: string, body: unknown, customerId?: string | null, accountId?: string) =>
  fetchJson<T>(url, { method: "POST", headers: headers(token, customerId, accountId), body: JSON.stringify(body) });

export interface MicrosoftAccount { id: string; name: string; currency: string; customerId: string }

/** Accounts the signed-in user can read: GetUser -> SearchAccounts. */
export async function listMicrosoftAccounts(token: string): Promise<MicrosoftAccount[]> {
  const user = await post<{ User?: { Id?: number | string } }>(`${CUSTOMER()}/User/Query`, token, { UserId: null });
  const userId = user.User?.Id;
  if (!userId) return [];
  const res = await post<{ Accounts?: { Id: number | string; Name: string; CurrencyCode?: string; AccountLifeCycleStatus?: string; ParentCustomerId?: number | string }[] }>(
    `${CUSTOMER()}/Accounts/Search`, token,
    { Predicates: [{ Field: "UserId", Operator: "Equals", Value: String(userId) }], Ordering: null, PageInfo: { Index: 0, Size: 100 } });
  return (res.Accounts ?? [])
    .filter((a) => !a.AccountLifeCycleStatus || a.AccountLifeCycleStatus === "Active")
    .map((a) => ({ id: String(a.Id), name: a.Name, currency: a.CurrencyCode ?? "USD", customerId: String(a.ParentCustomerId ?? "") }));
}

const statusOf = (s: string | undefined): CampaignSnapshot["status"] =>
  s === "Active" ? "enabled" : s === "Paused" || s === "BudgetPaused" || s === "BudgetAndManualPaused" ? "paused" : s === "Deleted" ? "removed" : "unknown";

export function parseMicrosoftCampaigns(json: { Campaigns?: { Id: number | string; Name: string; Status?: string }[] }): CampaignSnapshot[] {
  return (json.Campaigns ?? []).filter((c) => c && c.Id !== undefined && c.Status !== "Deleted")
    .map((c) => readOnlyCampaign({ external_id: String(c.Id), name: c.Name, status: statusOf(c.Status) }));
}

export async function fetchMicrosoftCampaigns(token: string, accountId: string, customerId: string | null): Promise<CampaignSnapshot[]> {
  const res = await post<{ Campaigns?: any[] }>(`${CAMPAIGN()}/Campaigns/QueryByAccountId`, token,
    { AccountId: accountId, CampaignType: "Search Shopping Audience DynamicSearchAds PerformanceMax" }, customerId, accountId);
  return parseMicrosoftCampaigns(res);
}

/** CampaignId, TimePeriod, Impressions, Clicks, Spend, Conversions -> ImportDaily (matched by header name, not position). */
export function parseMicrosoftReportCsv(csv: string): ImportDaily[] {
  const rows = parseCsv(csv);
  const hi = rows.findIndex((r) => r.includes("CampaignId") && r.includes("TimePeriod"));
  if (hi < 0) return [];
  const idx = Object.fromEntries(rows[hi].map((h, i) => [h, i]));
  const out: ImportDaily[] = [];
  for (const r of rows.slice(hi + 1)) {
    const day = normalizeDay(r[idx.TimePeriod] ?? "");
    const id = r[idx.CampaignId];
    if (!day || !id || !/^\d+$/.test(id)) continue; // skips footer/total lines
    out.push({
      external_id: id, day,
      impressions: toCount(r[idx.Impressions]), clicks: toCount(r[idx.Clicks]),
      cost_cents: moneyToCents(r[idx.Spend]),
      conversions: idx.Conversions === undefined ? null : toConversions(r[idx.Conversions]),
    });
  }
  return out;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function fetchMicrosoftDaily(
  token: string, accountId: string, customerId: string | null, since: string, until: string,
  opts: { pollMs?: number; maxPolls?: number } = {},
): Promise<ImportDaily[]> {
  const a = splitDate(since), b = splitDate(until);
  const submit = await post<{ ReportRequestId?: string }>(`${REPORTING()}/GenerateReport/Submit`, token, {
    ReportRequest: {
      Type: "CampaignPerformanceReportRequest", ReportName: "vireek-campaign-daily", Format: "Csv", FormatVersion: "2.0",
      Aggregation: "Daily", ExcludeReportHeader: true, ExcludeReportFooter: true, ReturnOnlyCompleteData: false,
      Columns: ["TimePeriod", "CampaignId", "Impressions", "Clicks", "Spend", "Conversions"],
      Scope: { AccountIds: [accountId] },
      Time: { CustomDateRangeStart: { Day: a.d, Month: a.m, Year: a.y }, CustomDateRangeEnd: { Day: b.d, Month: b.m, Year: b.y } },
    },
  }, customerId, accountId);
  if (!submit.ReportRequestId) throw new Error("Microsoft Ads did not accept the report request.");

  const pollMs = opts.pollMs ?? 3000, maxPolls = opts.maxPolls ?? 40;
  for (let i = 0; i < maxPolls; i++) {
    const poll = await post<{ ReportRequestStatus?: { Status?: string; ReportDownloadUrl?: string | null } }>(
      `${REPORTING()}/GenerateReport/Poll`, token, { ReportRequestId: submit.ReportRequestId }, customerId, accountId);
    const st = poll.ReportRequestStatus;
    if (st?.Status === "Error") throw new Error("Microsoft Ads report generation failed.");
    if (st?.Status === "Success") {
      if (!st.ReportDownloadUrl) return []; // success with no data (no rows in range)
      const res = await fetch(st.ReportDownloadUrl, { signal: AbortSignal.timeout(60_000) });
      if (!res.ok) throw new HttpError(res.status, `Report download failed (HTTP ${res.status}).`);
      const csv = new TextDecoder().decode(await unzipFirstFile(new Uint8Array(await res.arrayBuffer())));
      return parseMicrosoftReportCsv(csv);
    }
    await sleep(pollMs);
  }
  throw new Error("Microsoft Ads report timed out.");
}
