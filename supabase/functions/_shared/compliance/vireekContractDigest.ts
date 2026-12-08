// Vireek contract reminders: turns the rows claimed by vireek_contract_claim_reminders() into one staff e-mail.
// Pure (no I/O). Every value comes from the register; nothing is estimated or invented.
// Used by supabase/functions/vireek-contract-reminders.

import { escapeHtml } from "./vendorReviewDigest.ts";

export type ContractReminderKind = "notice_soon" | "notice_passed" | "expiring_soon" | "expired";
export type ContractType = "msa" | "dpa" | "order_form";

export interface ClaimedContractReminder {
  log_id: string;
  contract_id: string;
  kind: ContractReminderKind;
  deadline_on: string;
  days_left: number;
  contract_type: ContractType;
  title: string;
  customer_name: string;
}

export interface ContractDigest {
  subject: string;
  html: string;
  text: string;
  counts: Record<ContractReminderKind, number>;
  listed: number;
  total: number;
}

const KINDS: readonly ContractReminderKind[] = ["notice_soon", "notice_passed", "expiring_soon", "expired"];
const TYPES: readonly ContractType[] = ["msa", "dpa", "order_form"];
const KIND_RANK: Record<ContractReminderKind, number> = { expired: 0, notice_passed: 1, notice_soon: 2, expiring_soon: 3 };
const KIND_LABEL: Record<ContractReminderKind, string> = {
  expired: "Expired",
  notice_passed: "Notice date passed (auto-renews)",
  notice_soon: "Non-renewal notice deadline approaching",
  expiring_soon: "Expiring soon",
};
const TYPE_LABEL: Record<ContractType, string> = { msa: "MSA", dpa: "DPA", order_form: "Order Form" };
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export const DEFAULT_MAX_LINES = 40;

const isStr = (v: unknown): v is string => typeof v === "string";

/** Defensive parse of the RPC result: malformed rows are dropped, never trusted. */
export function parseClaimedContracts(raw: unknown): ClaimedContractReminder[] {
  if (!Array.isArray(raw)) return [];
  const out: ClaimedContractReminder[] = [];
  for (const r of raw) {
    if (!r || typeof r !== "object") continue;
    const o = r as Record<string, unknown>;
    if (!isStr(o.log_id) || !isStr(o.contract_id) || !isStr(o.title) || !isStr(o.customer_name)) continue;
    if (!KINDS.includes(o.kind as ContractReminderKind) || !TYPES.includes(o.contract_type as ContractType)) continue;
    if (!isStr(o.deadline_on) || !ISO_DATE.test(o.deadline_on) || typeof o.days_left !== "number" || !Number.isFinite(o.days_left)) continue;
    out.push({
      log_id: o.log_id,
      contract_id: o.contract_id,
      kind: o.kind as ContractReminderKind,
      deadline_on: o.deadline_on,
      days_left: Math.trunc(o.days_left),
      contract_type: o.contract_type as ContractType,
      title: o.title,
      customer_name: o.customer_name,
    });
  }
  return out;
}

export function sortContractReminders(items: ClaimedContractReminder[]): ClaimedContractReminder[] {
  return [...items].sort(
    (a, b) => KIND_RANK[a.kind] - KIND_RANK[b.kind] || a.deadline_on.localeCompare(b.deadline_on) || a.title.localeCompare(b.title),
  );
}

function when(r: ClaimedContractReminder): string {
  if (r.days_left < 0) return `${r.deadline_on} (${-r.days_left} d ago)`;
  if (r.days_left === 0) return `${r.deadline_on} (today)`;
  return `${r.deadline_on} (in ${r.days_left} d)`;
}

/** One digest for all claimed reminders. Returns null when there is nothing to send. */
export function buildContractDigest(claimed: ClaimedContractReminder[], maxLines = DEFAULT_MAX_LINES): ContractDigest | null {
  if (claimed.length === 0) return null;
  const sorted = sortContractReminders(claimed);
  const listed = sorted.slice(0, Math.max(1, maxLines));
  const counts = { notice_soon: 0, notice_passed: 0, expiring_soon: 0, expired: 0 } as Record<ContractReminderKind, number>;
  for (const r of sorted) counts[r.kind] += 1;

  const n = sorted.length;
  const subject = `Vireek contracts: ${n} ${n === 1 ? "agreement needs" : "agreements need"} attention`;
  const more = sorted.length - listed.length;
  const textLines = listed.map(
    (r) => `- [${KIND_LABEL[r.kind]}] ${TYPE_LABEL[r.contract_type]} · ${r.customer_name} · ${r.title} · ${when(r)}`,
  );
  if (more > 0) textLines.push(`…and ${more} more. Open Staff > Contracts.`);
  const text = [subject, "", ...textLines, "", "Open Staff > Contracts to review. Dates come from the register."].join("\n");

  const items = listed
    .map(
      (r) =>
        `<li><strong>${escapeHtml(KIND_LABEL[r.kind])}</strong>: ${escapeHtml(TYPE_LABEL[r.contract_type])} · ${escapeHtml(r.customer_name)} · ${escapeHtml(r.title)} · ${escapeHtml(when(r))}</li>`,
    )
    .join("");
  const html =
    `<p>${escapeHtml(subject)}</p><ul>${items}</ul>` +
    (more > 0 ? `<p>…and ${more} more. Open Staff &gt; Contracts.</p>` : "") +
    `<p>Open Staff &gt; Contracts to review. Dates come from the register.</p>`;

  return { subject, html, text, counts, listed: listed.length, total: n };
}
