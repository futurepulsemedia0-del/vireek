// Dispatcher for the READ-ONLY import platforms. ads-sync calls this once per account.
import type { CampaignSnapshot } from "./google.ts";
import type { AdAccountRow } from "./common.ts";
import { type ImportDaily, type ImportPlatform } from "./importCommon.ts";
import { fetchMicrosoftCampaigns, fetchMicrosoftDaily } from "./microsoft.ts";
import { fetchLinkedinCampaigns, fetchLinkedinDaily } from "./linkedin.ts";
import { fetchTiktokCampaigns, fetchTiktokDaily } from "./tiktok.ts";

export async function importFromPlatform(
  platform: ImportPlatform, token: string, acc: Pick<AdAccountRow, "external_account_id" | "login_customer_id">, since: string, until: string,
): Promise<{ campaigns: CampaignSnapshot[]; daily: ImportDaily[] }> {
  const id = acc.external_account_id;
  switch (platform) {
    case "microsoft_ads":
      return { campaigns: await fetchMicrosoftCampaigns(token, id, acc.login_customer_id), daily: await fetchMicrosoftDaily(token, id, acc.login_customer_id, since, until) };
    case "linkedin_ads":
      return { campaigns: await fetchLinkedinCampaigns(token, id), daily: await fetchLinkedinDaily(token, id, since, until) };
    case "tiktok_ads":
      return { campaigns: await fetchTiktokCampaigns(token, id), daily: await fetchTiktokDaily(token, id, since, until) };
  }
}
