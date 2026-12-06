// supabase/functions/_shared/compliance/dsarLifecycle.ts
//
// Pure decisions + email bodies for the DSAR access / correct flows. No I/O (tested in dsarLifecycle.test.ts).

import { escapeHtml, type DsarKind } from "./dsar.ts";
import { EXPORT_LINK_TTL_HOURS } from "./dsarExport.ts";

export type VerifiedOutcome = "export_preparing" | "correction_review" | "queued";
export type IdentityAssurance = "email_code" | "email_code+account_email_match";

export interface VerifiedPlan {
  identityAssurance: IdentityAssurance;
  /** Outcome shown to the requester / used in the receipt email (delete is handled by the existing flow). */
  outcome: VerifiedOutcome;
  /** True when dsar-fulfill must be asked to build the export. */
  queueExport: boolean;
}

/**
 * What happens right after the one-time code was accepted.
 *  - The code proves control of the inbox. Only when that address is ALSO the account owner's profile email
 *    do we treat the requester as the account holder ("email_code+account_email_match"); without that match
 *    nothing is released automatically and nothing is changed.
 *  - access  + owner -> export is queued
 *  - correct + owner -> staff review, applied through dsar_apply_correction
 *  - everything else -> queued for manual handling exactly as before
 */
export function planVerifiedRequest(kind: DsarKind, ownerMatched: boolean): VerifiedPlan {
  const identityAssurance: IdentityAssurance = ownerMatched ? "email_code+account_email_match" : "email_code";
  if (ownerMatched && kind === "access") return { identityAssurance, outcome: "export_preparing", queueExport: true };
  if (ownerMatched && kind === "correct") return { identityAssurance, outcome: "correction_review", queueExport: false };
  return { identityAssurance, outcome: "queued", queueExport: false };
}

/** `<owner>/<dsar>.zip` inside the tenant's own region bucket. Both ids must be UUIDs: no traversal, no guessing. */
export function exportObjectPath(ownerId: string, dsarId: string): string {
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (!uuid.test(ownerId) || !uuid.test(dsarId)) throw new Error("exportObjectPath: ids must be UUIDs");
  return `${ownerId.toLowerCase()}/${dsarId.toLowerCase()}.zip`;
}

export function exportBucketFor(region: string): string {
  if (!/^[a-z]{2}$/.test(region)) throw new Error("exportBucketFor: bad region");
  return `dsar-exports-${region}`;
}

interface Email { subject: string; html: string; text: string }

function wrap(title: string, inner: string): string {
  return `<div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#1c1b15">
<h1 style="font-size:20px;margin:0 0 16px">${escapeHtml(title)}</h1>${inner}
<p style="margin-top:32px;font-size:12px;color:#73726c">Vireek &middot; You are receiving this because a data request was verified with this address. If that was not you, write to us right away.</p></div>`;
}

export function buildExportReadyEmail(p: { name: string; reference: string; url: string; sizeBytes: number; hours?: number }): Email {
  if (!/^https:\/\//.test(p.url)) throw new Error("export link must be https");
  const hours = p.hours ?? EXPORT_LINK_TTL_HOURS;
  const mb = Math.max(0.1, Math.round((p.sizeBytes / 1_048_576) * 10) / 10);
  return {
    subject: `Your data copy is ready — request ${p.reference}`,
    html: wrap("Your data copy is ready", `<p>Hi ${escapeHtml(p.name)},</p>
<p>The copy of your data for request <strong>${escapeHtml(p.reference)}</strong> is ready (${mb} MB, a ZIP with JSON and CSV files).</p>
<p><a href="${escapeHtml(p.url)}" style="display:inline-block;padding:10px 16px;background:#1c1b15;color:#fff;border-radius:8px;text-decoration:none">Download your data</a></p>
<p>The link works for ${hours} hours and anyone who has it can download the file, so please do not forward this email.</p>`),
    text: `Hi ${p.name},\n\nThe copy of your data for request ${p.reference} is ready (${mb} MB, ZIP with JSON and CSV files).\n\nDownload: ${p.url}\n\nThe link works for ${hours} hours and anyone who has it can download the file, so please do not forward this email.`,
  };
}

export function buildCorrectionDoneEmail(p: { name: string; reference: string; fields: string[] }): Email {
  const list = [...new Set(p.fields)].sort();
  return {
    subject: `Your correction was applied — request ${p.reference}`,
    html: wrap("Your correction was applied", `<p>Hi ${escapeHtml(p.name)},</p>
<p>We updated the following on request <strong>${escapeHtml(p.reference)}</strong>:</p>
<ul>${list.map((f) => `<li>${escapeHtml(f)}</li>`).join("")}</ul>
<p>Reply to this email if anything still looks wrong.</p>`),
    text: `Hi ${p.name},\n\nWe updated the following on request ${p.reference}:\n${list.map((f) => `- ${f}`).join("\n")}\n\nReply to this email if anything still looks wrong.`,
  };
}

export function buildRefusalEmail(p: { name: string; reference: string; reason: string }): Email {
  return {
    subject: `About your request ${p.reference}`,
    html: wrap("About your request", `<p>Hi ${escapeHtml(p.name)},</p><p>We could not complete request <strong>${escapeHtml(p.reference)}</strong>.</p><p>${escapeHtml(p.reason)}</p>`),
    text: `Hi ${p.name},\n\nWe could not complete request ${p.reference}.\n\n${p.reason}`,
  };
}
