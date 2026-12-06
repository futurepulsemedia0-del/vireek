// Server-rendered public pages for ACH authorization (no JavaScript, no external assets).
// Everything dynamic goes through esc(); the page never reflects raw query/form input.

export const esc = (v: unknown): string =>
  String(v ?? "").replace(/[&<>"'`]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;", "`": "&#96;" } as Record<string, string>)[c]);

/**
 * `formAction` lists extra origins a form may be redirected to (the consent form is answered with a 303 to Stripe Checkout,
 * and Chromium enforces form-action on redirects). The revocation page stays on 'self'.
 * Referrer-Policy: no-referrer keeps the revocation token out of Referer headers.
 */
export function securityHeaders(formAction: string[] = []): Record<string, string> {
  return {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
    "Content-Security-Policy": `default-src 'none'; style-src 'unsafe-inline'; form-action 'self'${formAction.length ? ` ${formAction.join(" ")}` : ""}; frame-ancestors 'none'; base-uri 'none'`,
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "X-Frame-Options": "DENY",
  };
}

const STYLE = `body{font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;max-width:560px;margin:8vh auto;padding:0 20px;color:#1C1B15;line-height:1.5}
h1{font-size:20px;margin:0 0 12px}p{color:#3d3c36;margin:0 0 12px}.box{border:1px solid #d8d6cc;border-radius:12px;padding:16px;background:#faf9f5;margin:16px 0}
.box p{white-space:pre-line;font-size:14px}label{display:flex;gap:10px;align-items:flex-start;font-size:15px;margin:16px 0;color:#1C1B15}input[type=checkbox]{width:22px;height:22px;margin:2px 0 0;flex:none}
button{font:inherit;font-weight:600;border-radius:10px;border:1px solid #1C1B15;padding:14px 18px;min-height:48px;cursor:pointer;width:100%;margin:6px 0;background:#1C1B15;color:#fff}
button.secondary{background:#fff;color:#1C1B15}.err{color:#9b1c1c;font-weight:600}.meta{font-size:13px;color:#595852}`;

function shell(title: string, body: string): string {
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${esc(title)}</title><style>${STYLE}</style><body><main><h1>${esc(title)}</h1>${body}</main></body></html>`;
}

/** Authorization text → paragraphs (blank-line separated); "- " lines stay together inside one paragraph. */
function textBlocks(text: string): string {
  return text.split(/\n{2,}/).map((p) => `<p>${esc(p)}</p>`).join("");
}

export interface ConsentPageInput {
  merchantName: string;
  version: string;
  hash: string;
  body: string;
  /** Short line describing what the customer is paying, e.g. "Deposit — Jane Roe". */
  payingFor: string;
  error?: "needs_agreement" | "text_changed" | null;
  type: "recurring" | "single";
}

export function renderConsentPage(i: ConsentPageInput): string {
  const err = i.error === "needs_agreement"
    ? `<p class="err" role="alert">Please check the box to pay by bank account, or choose card.</p>`
    : i.error === "text_changed"
      ? `<p class="err" role="alert">The terms were updated. Please review them again.</p>`
      : "";
  const body = `<p>${esc(i.merchantName)} — ${esc(i.payingFor)}.</p>${err}
<form method="post">
<input type="hidden" name="v" value="${esc(i.version)}"><input type="hidden" name="h" value="${esc(i.hash)}">
<div class="box" role="region" aria-label="Bank debit authorization">${textBlocks(i.body)}</div>
<label><input type="checkbox" name="agree" aria-describedby="agree-help"><span>I have read and agree to this bank debit authorization.</span></label>
<p id="agree-help" class="meta">Required only if you pay by bank account.</p>
<button type="submit" name="choice" value="bank">Agree and pay by bank account</button>
<button type="submit" name="choice" value="card" class="secondary">Pay by card instead (no bank authorization)</button>
</form>`;
  return shell("Choose how to pay", body);
}

export interface CopyPageInput {
  merchantName: string;
  status: string;
  type: "recurring" | "single";
  text: string | null;
  version: string | null;
  consentedAt: string | null;
  revokedAt: string | null;
  bankLabel: string | null;
  justRevoked?: boolean;
}

export function renderAuthorizationCopyPage(i: CopyPageInput): string {
  const live = i.status === "active" || i.status === "pending";
  const head = i.justRevoked
    ? `<p><strong>Your authorization has been revoked.</strong> ${esc(i.merchantName)} will not debit your bank account${i.bankLabel ? ` (${esc(i.bankLabel)})` : ""} again under it. A debit already in progress may still complete.</p>`
    : live
      ? `<p>This is your copy of the bank debit authorization you gave ${esc(i.merchantName)}${i.consentedAt ? ` on ${esc(i.consentedAt.slice(0, 10))}` : ""}.</p>`
      : `<p>This authorization is no longer active${i.revokedAt ? ` (revoked ${esc(i.revokedAt.slice(0, 10))})` : ""}.</p>`;
  const text = i.text ? `<div class="box" role="region" aria-label="Authorization text">${textBlocks(i.text)}</div>${i.version ? `<p class="meta">Wording version ${esc(i.version)}</p>` : ""}` : "";
  const form = live && !i.justRevoked
    ? `<form method="post"><button type="submit" name="confirm" value="revoke">Revoke this authorization</button></form><p class="meta">Revoking stops future bank debits. You can still pay by card or by a new authorization.</p>`
    : "";
  return shell(i.justRevoked ? "Authorization revoked" : "Your bank debit authorization", `${head}${text}${form}`);
}

export const simplePage = (title: string, message: string): string => shell(title, `<p>${esc(message)}</p>`);
