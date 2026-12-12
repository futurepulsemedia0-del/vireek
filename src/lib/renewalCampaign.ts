// Client side of the renewal campaign list (/dashboard/memberships/renewals/campaign).
// Mirrors supabase/functions/_shared/membershipRenewal/campaign.ts (segments, limits, CSV safety). The edge function
// membership-renewal-campaign stays authoritative: it re-checks permissions, opt-out, the cooldown and the cap on every send.

export const SEGMENTS = ['all', 'price_up', 'no_card', 'declined', 'not_reminded', 'at_risk'] as const;
export type Segment = (typeof SEGMENTS)[number];

export const SEGMENT_LABELS: Record<Segment, string> = {
  all: 'All upcoming renewals',
  price_up: 'Price going up',
  no_card: 'No card on file',
  declined: 'Declined the renewal',
  not_reminded: 'Not reminded yet',
  at_risk: 'At risk',
};

/** "Renewing within" choices, in days. The server clamps to 1–90. */
export const WINDOWS = [7, 14, 30, 60, 90] as const;

/** Same cap as the server; one request never messages more people than this. */
export const MAX_REMINDERS_PER_REQUEST = 25;

export interface CampaignRow {
  id: string;
  period_end: string;
  stage: string;
  quote_status: string;
  payment_route: 'card_on_file' | 'pay_link';
  amount_cents: number;
  previous_amount_cents: number;
  notices_sent: string[];
  price_change_notice_sent_at: string | null;
  last_outreach_at: string | null;
  customer_name: string | null;
  customer_email: string | null;
  customer_phone: string | null;
  member_status: string | null;
  auto_renew: boolean | null;
  plan_name: string | null;
}

export interface ReminderResult {
  id: string;
  sent: boolean;
  blocked?: string;
}

/** Why a reminder was skipped, as shown in the toast. Unknown codes fall back to "Skipped" in the page. */
export const BLOCK_LABELS: Record<string, string> = {
  not_open: 'renewal no longer open',
  declined: 'opted out',
  renewal_passed: 'renewal date passed',
  no_contact: 'no phone or email',
  cooldown: 'contacted in the last 72 hours',
  not_found: 'not found',
  delivery_failed: 'delivery failed',
  error: 'error',
};

/** Members who opted out (auto-renew off or quote declined) are never selectable. The server re-checks this. */
export function isSelectable(r: Pick<CampaignRow, 'auto_renew' | 'quote_status'>): boolean {
  return r.auto_renew === true && r.quote_status !== 'declined';
}

export function capSelection(ids: string[]): string[] {
  return ids.slice(0, MAX_REMINDERS_PER_REQUEST);
}

/** Returns a new set with the id added, or removed if it was there. */
export function toggle(set: Set<string>, id: string): Set<string> {
  const next = new Set(set);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

/** CSV cell safe against spreadsheet formula injection (names and emails are customer-controlled). */
export function csvCell(v: unknown): string {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const CSV_HEADER = ['Customer', 'Email', 'Phone', 'Plan', 'Renews on', 'Price (USD)', 'Previous price (USD)', 'Payment', 'Stage', 'Last reminder'];

const usd = (cents: number) => (cents / 100).toFixed(2);

export function campaignCsv(rows: CampaignRow[]): string {
  const body = rows.map((r) => [
    r.customer_name,
    r.customer_email,
    r.customer_phone,
    r.plan_name,
    r.period_end.slice(0, 10),
    usd(r.amount_cents),
    usd(r.previous_amount_cents),
    r.payment_route === 'card_on_file' ? 'Card on file' : 'Pay link',
    r.stage,
    r.last_outreach_at ? r.last_outreach_at.slice(0, 10) : '',
  ]);
  return [CSV_HEADER, ...body].map((line) => line.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
