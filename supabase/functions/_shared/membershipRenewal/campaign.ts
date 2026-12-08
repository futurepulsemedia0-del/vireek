// Renewal campaign list: pure segment filters, reminder eligibility and CSV export. No runtime APIs.
import { NOTICE_DAYS, type NoticeKey } from "./logic.ts";

export const SEGMENTS = ["all", "price_up", "no_card", "declined", "not_reminded", "at_risk"] as const;
export type Segment = (typeof SEGMENTS)[number];
export const isSegment = (v: unknown): v is Segment => typeof v === "string" && (SEGMENTS as readonly string[]).includes(v);

/** Same member is not re-nudged more often than this. */
export const REMINDER_COOLDOWN_HOURS = 72;
export const MAX_REMINDERS_PER_REQUEST = 25;
export const MIN_WINDOW_DAYS = 1;
export const MAX_WINDOW_DAYS = 90;

export const clampWindowDays = (n: unknown): number => {
  const v = typeof n === "number" && Number.isFinite(n) ? Math.round(n) : 60;
  return Math.min(MAX_WINDOW_DAYS, Math.max(MIN_WINDOW_DAYS, v));
};

export interface CampaignCycle {
  stage: string;
  quote_status: string;
  payment_route: "card_on_file" | "pay_link";
  amount_cents: number;
  previous_amount_cents: number;
  notices_sent: string[] | null;
  price_change_notice_sent_at?: string | null;
  last_outreach_at?: string | null;
}

export function matchesSegment(c: CampaignCycle, seg: Segment): boolean {
  switch (seg) {
    case "all": return true;
    case "price_up": return c.amount_cents > c.previous_amount_cents;
    case "no_card": return c.payment_route === "pay_link";
    case "declined": return c.quote_status === "declined";
    case "not_reminded": return !(c.notices_sent?.length) && !c.last_outreach_at;
    case "at_risk": return c.stage === "past_due" || c.quote_status === "declined" || (c.payment_route === "pay_link" && (c.stage === "upcoming_7" || c.stage === "due"));
  }
}

/** Reminder text key for how close the renewal is: >30d -> "60", 8-30d -> "30", <=7d -> "7". */
export function noticeKeyForDays(daysLeft: number): NoticeKey {
  const [first, second] = NOTICE_DAYS.yearly; // 60, 30
  return daysLeft > second ? (String(first) as NoticeKey) : daysLeft > 7 ? (String(second) as NoticeKey) : "7";
}

export type ReminderBlock = "not_open" | "declined" | "no_contact" | "cooldown" | "renewal_passed";

export function reminderBlock(input: {
  now: Date;
  periodEnd: Date | string;
  outcome: string | null;
  quoteStatus: string;
  membershipStatus: string;
  autoRenew: boolean;
  hasPhone: boolean;
  hasEmail: boolean;
  lastOutreachAt?: string | null;
}): ReminderBlock | null {
  if (input.outcome !== null || input.membershipStatus !== "active") return "not_open";
  if (!input.autoRenew || input.quoteStatus === "declined") return "declined"; // never nudge someone who opted out
  if (new Date(input.periodEnd).getTime() <= input.now.getTime()) return "renewal_passed";
  if (!input.hasPhone && !input.hasEmail) return "no_contact";
  if (input.lastOutreachAt && input.now.getTime() - new Date(input.lastOutreachAt).getTime() < REMINDER_COOLDOWN_HOURS * 3_600_000) return "cooldown";
  return null;
}

/** CSV cell safe against spreadsheet formula injection (names/emails are customer-controlled). */
export function csvCell(v: unknown): string {
  let s = v === null || v === undefined ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(header: string[], rows: unknown[][]): string {
  return [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

export interface RenewalAccessInput {
  role?: string | null;
  teamPermissions?: Record<string, unknown> | null;
  customRolePermissions?: Record<string, unknown> | null;
}

/** Renewal outreach touches billing amounts and customer contact data: owner, or `can_view_billing` (custom role overrides). */
export function canManageRenewals(a: RenewalAccessInput): boolean {
  if (a.role === "owner") return true;
  const custom = a.customRolePermissions?.can_view_billing;
  if (typeof custom === "boolean") return custom;
  return a.teamPermissions?.can_view_billing === true;
}
