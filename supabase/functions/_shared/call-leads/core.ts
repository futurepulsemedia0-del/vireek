// Pure rules for turning a call into a lead. No I/O.

export interface LeadFields {
  name: string | null;
  phone: string | null;
  address: string | null;
  problem: string | null;
}

export const EMPTY_LEAD: LeadFields = { name: null, phone: null, address: null, problem: null };

const PLACEHOLDER_RE = /^(unknown|n\/?a|none|null|undefined|not (provided|given|stated|mentioned)|caller|customer)$/i;
// eslint-disable-next-line no-control-regex
const CONTROL_RE = /[\u0000-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;

function clean(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  const s = v.normalize("NFKC").replace(CONTROL_RE, " ").replace(/\s+/g, " ").trim().slice(0, max);
  return s && !PLACEHOLDER_RE.test(s) ? s : null;
}

/** Normalises untrusted model output (post-call JSON or live tool arguments). */
export function normalizeLeadFields(raw: unknown): LeadFields {
  if (!raw || typeof raw !== "object") return { ...EMPTY_LEAD };
  const r = raw as Record<string, unknown>;
  const phone = clean(r.callback_phone ?? r.phone, 32);
  const digits = phone?.replace(/\D/g, "").length ?? 0;
  return {
    name: clean(r.caller_name ?? r.name, 120),
    phone: digits >= 7 && digits <= 15 ? phone : null,
    address: clean(r.service_address ?? r.address, 300),
    problem: clean(r.problem, 500),
  };
}

/**
 * Drops post-call values that cannot be found in what was actually said, so a model guess never becomes a
 * customer record. The problem is a paraphrase by design and is not checked.
 */
export function groundLeadFields(fields: LeadFields, transcript: string): LeadFields {
  const text = transcript.normalize("NFKC").toLowerCase();
  const digits = text.replace(/\D/g, "");
  const said = (value: string) =>
    value.toLowerCase().split(/[\s,.#-]+/).filter((w) => w.length > 1).some((w) => text.includes(w));
  const houseNumber = fields.address?.match(/\d+/)?.[0];
  return {
    name: fields.name && said(fields.name) ? fields.name : null,
    phone: fields.phone && digits.includes(fields.phone.replace(/\D/g, "").slice(-7)) ? fields.phone : null,
    address: fields.address && (houseNumber ? digits.includes(houseNumber) : said(fields.address)) ? fields.address : null,
    problem: fields.problem,
  };
}

const NON_LEAD_INTENT_RE = /spam|wrong_?number|complaint|reschedul|cancel|billing|invoice|payment|solicit|vendor/i;

export interface PostCallSignals {
  callKind: "inbound" | "outbound" | "web" | "unknown";
  alreadyCaptured: boolean;
  intent: string | null;
  bookingOutcome: string | null;
  leadScore: number | null;
  durationSeconds: number | null;
  transcript: string | null;
  problem: string | null;
}

export function shouldCaptureAfterCall(s: PostCallSignals): boolean {
  if (s.alreadyCaptured) return true;
  if (s.callKind !== "inbound") return false;
  if (s.bookingOutcome === "booked") return true;
  if (s.bookingOutcome === "already_scheduled") return false;
  if (s.intent && NON_LEAD_INTENT_RE.test(s.intent)) return false;
  if (s.intent !== null) return !!s.problem || (s.leadScore ?? 0) >= 40;
  // AI analysis unavailable: keep any real conversation rather than silently lose a customer.
  return !!s.transcript?.trim() && (s.durationSeconds ?? 0) >= 20;
}

export function liveToolReply(status: string, missing: readonly string[]): string {
  if (status === "skipped") {
    return "The details could not be saved yet. Ask for the caller's name and the best number to reach them, then try once more.";
  }
  const ask = missing.length
    ? ` Still missing: ${missing.join(", ")}. Ask for each once; if the caller declines, move on.`
    : "";
  return `Details saved for the office.${ask} Do not read stored details back, and do not promise a time unless a booking tool confirms it.`;
}
