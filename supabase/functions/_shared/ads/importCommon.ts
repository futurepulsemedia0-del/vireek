// Shared types + helpers for the READ-ONLY import platforms (Microsoft Ads, LinkedIn Ads, TikTok Ads).
// None of these adapters has been run against a live account: see LIVE_VERIFIED in src/lib/demandOs.ts.

import type { CampaignSnapshot } from "./google.ts";

export type ImportPlatform = "microsoft_ads" | "linkedin_ads" | "tiktok_ads";
export const IMPORT_PLATFORMS: ImportPlatform[] = ["microsoft_ads", "linkedin_ads", "tiktok_ads"];
export const isImportPlatform = (p: string): p is ImportPlatform => (IMPORT_PLATFORMS as string[]).includes(p);

export interface ImportDaily {
  external_id: string;
  day: string; // YYYY-MM-DD
  impressions: number;
  clicks: number;
  cost_cents: number;
  /** Platform-reported conversions; null when the platform did not report them. */
  conversions: number | null;
}

/** Campaigns from import platforms are never budget-editable: this layer is read-only. */
export const readOnlyCampaign = (c: { external_id: string; name: string; status: CampaignSnapshot["status"] }): CampaignSnapshot => ({
  ...c, daily_budget_cents: null, external_budget_ref: null, budget_editable: false,
});

/** "12.34" -> 1234. Non-finite or negative values become 0 so one bad row cannot poison a batch. */
export function moneyToCents(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0;
}
export function toCount(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}
export function toConversions(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
}

export const ymd = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

/** Accepts "2026-11-20", "2026-11-20 00:00:00" or "11/20/2026"; anything else -> null. */
export function normalizeDay(s: string): string | null {
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  return us ? ymd(Number(us[3]), Number(us[1]), Number(us[2])) : null;
}

export function splitDate(day: string): { y: number; m: number; d: number } {
  const [y, m, d] = day.split("-").map(Number);
  return { y, m, d };
}

/** Minimal RFC-4180 CSV parser (quoted fields, doubled quotes, CRLF). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], field = "", quoted = false;
  const src = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(field); field = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(field); field = "";
      if (row.some((c) => c !== "")) rows.push(row);
      row = [];
    } else field += ch;
  }
  row.push(field);
  if (row.some((c) => c !== "")) rows.push(row);
  return rows;
}
