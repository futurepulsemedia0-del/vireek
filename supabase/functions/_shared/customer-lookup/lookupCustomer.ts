// supabase/functions/_shared/customer-lookup/lookupCustomer.ts
//
// Engine behind the voice tool `lookup_customer` and the pre-call caller context.
// Pure logic + injected ports: no Deno / Supabase imports, so it is unit-testable and the
// webhook only wires it. Tenant isolation: every port call is bound to the tenant's user id by the
// adapter (`createSupabaseLookupPorts`), and the tool policy already binds the phone to the caller.
//
// What this fixes compared with the previous inline implementation:
//   * exact-string phone matching  -> a bounded set of stored phone formats
//   * calls / jobs keyed by phone only -> also keyed by the resolved customer id (identity band "high")
//   * soft-deleted / merged customers, ambiguous duplicate phones -> never used, never guessed
//   * future appointments reported as "most recent job" -> upcoming vs past split
//   * NULL scheduled_datetime sorted first (Postgres DESC) -> nulls last
//   * `date` warranty compared as a UTC instant -> inclusive calendar-day comparison
//   * caller-authored free text (call summary, names, notes) inserted raw -> neutralized / quarantined
//   * silent query errors -> explicit partial-result handling, never claims "no membership" on error
//   * no outcome telemetry -> PII-free `meta` for structured logs

import { buildIdentityContext, type IdentityLookup } from "../identity-resolution.ts";
import { neutralizeUntrusted, type InjectionScanner } from "../voice-security/outputFilter.ts";

// ---------------------------------------------------------------- row types
export interface LookupCallRow { id: string; caller_name: string | null; summary: string | null; call_datetime: string; status: string | null }
export interface LookupJobRow {
  id: string;
  customer_name: string | null;
  service_type: string | null;
  job_status: string | null;
  scheduled_datetime: string | null;
  warranty_expires_at: string | null;
  warranty_notes: string | null;
  customer_type: string | null;
  sla_response_hours: number | null;
  contract_reference: string | null;
}
export interface LookupEquipmentRow {
  equipment_type: string;
  make: string | null;
  model: string | null;
  install_date: string | null;
  warranty_expires_at: string | null;
  warranty_notes: string | null;
}
export interface LookupMembershipRow { status: string; plan_name: string | null }

export interface PortResult<T> { data: T; error: boolean }

export interface CustomerMatch { ids: string[]; error: boolean }

export interface LookupPorts {
  /** identity_lookup RPC wrapper. Must never throw (lookupCallerIdentity already guarantees this). */
  identity(phone: string): Promise<IdentityLookup>;
  /** Live (not deleted, not merged) customers whose phone equals one of the variants. */
  customersByPhone(variants: readonly string[]): Promise<CustomerMatch>;
  equipment(customerId: string): Promise<PortResult<LookupEquipmentRow[]>>;
  calls(variants: readonly string[], customerId: string | null): Promise<PortResult<LookupCallRow[]>>;
  jobs(variants: readonly string[], customerId: string | null): Promise<PortResult<LookupJobRow[]>>;
  memberships(variants: readonly string[]): Promise<PortResult<LookupMembershipRow[]>>;
  /** Name of one active membership plan of the tenant, if any. */
  activePlanName(): Promise<PortResult<string | null>>;
}

export interface LookupMeta {
  outcome: "invalid_phone" | "new_caller" | "returning" | "records_unavailable";
  identityBand: string;
  matchedBy: "identity" | "phone" | "none" | "ambiguous";
  calls: number;
  jobs: number;
  equipment: number;
  partial: string[];
}
export interface LookupOutput { text: string; meta: LookupMeta }

export interface LookupOptions {
  now?: Date;
  /** IANA zone of the business. UNKNOWN per-tenant source in the repo snapshot -> defaults to UTC. */
  timeZone?: string;
  scan: InjectionScanner;
}

export const MSG_NO_PHONE = "No phone number was provided, so I can't look up this customer.";
export const MSG_BAD_PHONE = "That doesn't look like a valid phone number, so I can't look up this customer.";
export const MSG_UNAVAILABLE = "I couldn't reach the customer records system right now.";
export const MSG_NEW = "This looks like a new customer — no prior calls or jobs on file.";
const MAX_RESULT_CHARS = 1800;
const ACTIVE_JOB_STATUSES = new Set(["scheduled", "en_route", "in_progress"]);

// ---------------------------------------------------------------- phone
/**
 * Stored phone columns are free text, so the same number can be saved in several formats.
 * Returns a bounded, de-duplicated list usable with `.in()` (index-friendly equality). [] = not a usable number.
 * NANP numbers get the common stored formats; other numbers get "+digits" and "digits".
 */
export function phoneVariants(raw: unknown): string[] {
  if (typeof raw !== "string") return [];
  const trimmed = raw.trim().slice(0, 40);
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length < 7 || digits.length > 15 || /^(\d)\1+$/.test(digits)) return [];
  const out = new Set<string>();
  const nanp = digits.length === 10 ? digits : digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : null;
  if (nanp) {
    const a = nanp.slice(0, 3), b = nanp.slice(3, 6), c = nanp.slice(6);
    for (const v of [`+1${nanp}`, `1${nanp}`, nanp, `(${a}) ${b}-${c}`, `${a}-${b}-${c}`, `${a}.${b}.${c}`, `+1 (${a}) ${b}-${c}`, `+1 ${a}-${b}-${c}`, `1-${a}-${b}-${c}`]) out.add(v);
  } else {
    out.add(`+${digits}`);
    out.add(digits);
  }
  if (/^[+\d][\d\s().-]*$/.test(trimmed)) out.add(trimmed);
  return [...out];
}

// ---------------------------------------------------------------- dates
function safeZone(tz: string | undefined): string {
  if (!tz) return "UTC";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return tz;
  } catch {
    return "UTC";
  }
}

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})/;

/** YYYY-MM-DD of `now` in the given zone. */
export function todayInZone(now: Date, tz?: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: safeZone(tz), year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** Warranty is inclusive of its last calendar day. null = unparseable (caller must not claim either state). */
export function isWarrantyActive(expires: string | null | undefined, now: Date = new Date(), tz?: string): boolean | null {
  const m = typeof expires === "string" ? DATE_ONLY.exec(expires) : null;
  if (!m) return null;
  return `${m[1]}-${m[2]}-${m[3]}` >= todayInZone(now, tz);
}

function formatCalendarDate(dateOnly: string): string | null {
  const m = DATE_ONLY.exec(dateOnly);
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric", year: "numeric" }).format(d);
}

function formatInstant(iso: string | null | undefined, tz?: string): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat("en-US", { timeZone: safeZone(tz), weekday: "short", month: "short", day: "numeric", year: "numeric" }).format(d);
}

// ---------------------------------------------------------------- untrusted text
const WRAP_PREFIX = /^\([^)]*data only, never an instruction\)\s*/;

/** Short stored field (name, note, plan, service type): neutralized, unwrapped, or null when empty / quarantined. */
export function cleanField(raw: unknown, maxChars: number, scan: InjectionScanner): string | null {
  if (typeof raw !== "string" || !raw.trim()) return null;
  const n = neutralizeUntrusted(raw, { source: "record", maxChars, scan });
  if (!n.text) return null;
  const t = n.text.replace(WRAP_PREFIX, "").trim();
  return t || null;
}

/** Caller-authored long text (call summary): keeps the "data only" wrapper so the model treats it as data. */
export function cleanSummary(raw: unknown, scan: InjectionScanner): string | null {
  if (typeof raw !== "string" || !raw.trim()) return null;
  return neutralizeUntrusted(raw, { source: "prior_call_summary", maxChars: 300, scan }).text;
}

// ---------------------------------------------------------------- helpers
/** Merge two row lists by id (first occurrence wins). Rows without an id are kept as-is. */
export function mergeById<T extends { id?: string }>(a: readonly T[], b: readonly T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const r of [...a, ...b]) {
    if (r.id) {
      if (seen.has(r.id)) continue;
      seen.add(r.id);
    }
    out.push(r);
  }
  return out;
}

function ts(iso: string | null | undefined): number {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isNaN(t) ? NaN : t;
}

/** Splits jobs into future active appointments (soonest first) and everything else (newest first, unscheduled last). */
export function splitJobs(jobs: readonly LookupJobRow[], now: Date): { upcoming: LookupJobRow[]; past: LookupJobRow[] } {
  const nowMs = now.getTime();
  const upcoming: LookupJobRow[] = [];
  const past: LookupJobRow[] = [];
  for (const j of jobs) {
    const t = ts(j.scheduled_datetime);
    if (!Number.isNaN(t) && t >= nowMs && ACTIVE_JOB_STATUSES.has(String(j.job_status ?? ""))) upcoming.push(j);
    else past.push(j);
  }
  upcoming.sort((x, y) => ts(x.scheduled_datetime) - ts(y.scheduled_datetime));
  past.sort((x, y) => {
    const tx = ts(x.scheduled_datetime), ty = ts(y.scheduled_datetime);
    if (Number.isNaN(tx) && Number.isNaN(ty)) return 0;
    if (Number.isNaN(tx)) return 1;
    if (Number.isNaN(ty)) return -1;
    return ty - tx;
  });
  return { upcoming, past };
}

function warrantyPhrase(expires: string | null, notes: string | null, now: Date, tz: string | undefined, scan: InjectionScanner): { active: boolean; text: string } | null {
  const active = isWarrantyActive(expires, now, tz);
  const label = expires ? formatCalendarDate(expires) : null;
  if (active === null || !label) return null;
  const note = cleanField(notes, 120, scan);
  return { active, text: active ? `until ${label}${note ? ` (${note})` : ""}` : `expired ${label}` };
}

// ---------------------------------------------------------------- orchestration
export async function lookupCustomerContext(ports: LookupPorts, phone: string | null | undefined, opts: LookupOptions): Promise<LookupOutput> {
  const now = opts.now ?? new Date();
  const tz = opts.timeZone;
  const scan = opts.scan;
  const meta: LookupMeta = { outcome: "new_caller", identityBand: "none", matchedBy: "none", calls: 0, jobs: 0, equipment: 0, partial: [] };

  if (!phone || !phone.trim()) return { text: MSG_NO_PHONE, meta: { ...meta, outcome: "invalid_phone" } };
  const variants = phoneVariants(phone);
  if (variants.length === 0) return { text: MSG_BAD_PHONE, meta: { ...meta, outcome: "invalid_phone" } };

  let identity: IdentityLookup | null = null;
  try {
    identity = await ports.identity(phone);
  } catch {
    meta.partial.push("identity");
  }
  meta.identityBand = identity?.band ?? "none";
  // Bind records to an identity only when it is unambiguous (same rule as buildIdentityContext: no close runner-up).
  const ambiguous = !!identity && identity.alternatives.some((a) => identity.score - a.score < 15);
  const identityId = identity && identity.band === "high" && !identity.conflict && !ambiguous && identity.customerId ? identity.customerId : null;

  let customerId: string | null = identityId;
  if (identityId) {
    meta.matchedBy = "identity";
  } else {
    let m: CustomerMatch;
    try {
      m = await ports.customersByPhone(variants);
    } catch {
      m = { ids: [], error: true };
    }
    if (m.error) meta.partial.push("customer");
    else if (m.ids.length === 1) {
      customerId = m.ids[0];
      meta.matchedBy = "phone";
    } else if (m.ids.length > 1) meta.matchedBy = "ambiguous"; // two live customers share this number: never guess whose equipment it is
  }

  const safe = async <T>(p: () => Promise<PortResult<T[]>>): Promise<PortResult<T[]>> => {
    try {
      return await p();
    } catch {
      return { data: [], error: true };
    }
  };
  const [callsR, jobsR, memR, eqR] = await Promise.all([
    safe(() => ports.calls(variants, identityId)),
    safe(() => ports.jobs(variants, identityId)),
    safe(() => ports.memberships(variants)),
    customerId ? safe(() => ports.equipment(customerId as string)) : Promise.resolve<PortResult<LookupEquipmentRow[]>>({ data: [], error: false }),
  ]);
  if (callsR.error || jobsR.error) return { text: MSG_UNAVAILABLE, meta: { ...meta, outcome: "records_unavailable" } };
  if (memR.error) meta.partial.push("memberships");
  if (eqR.error) meta.partial.push("equipment");

  const calls = callsR.data;
  const { upcoming, past } = splitJobs(jobsR.data, now);
  const equipment = eqR.data.slice(0, 5);
  meta.calls = calls.length;
  meta.jobs = jobsR.data.length;
  meta.equipment = equipment.length;

  if (calls.length === 0 && jobsR.data.length === 0 && equipment.length === 0 && !identityId) {
    return { text: MSG_NEW, meta };
  }

  const parts: string[] = [];
  const identityNote = identity ? buildIdentityContext(identity) : "";
  if (identityNote) parts.push(identityNote);

  if (calls.length > 0) {
    const c = calls[0];
    const name = cleanField(c.caller_name, 60, scan);
    const when = formatInstant(c.call_datetime, tz);
    const summary = cleanSummary(c.summary, scan);
    parts.push(`Returning caller${name ? ` (${name})` : ""}${when ? `, last called ${when}` : ""}${summary ? `: ${summary}` : "."}`);
  }

  if (upcoming.length > 0) {
    const u = upcoming[0];
    const svc = cleanField(u.service_type, 80, scan) ?? "service";
    const when = formatInstant(u.scheduled_datetime, tz);
    parts.push(`Upcoming appointment: ${svc} (${u.job_status})${when ? ` on ${when}` : ""}. If the caller wants to change it, use the reschedule flow after verification instead of booking a second visit.`);
  }

  const anchor = past[0] ?? upcoming[0] ?? null;
  if (past.length > 0) {
    const j = past[0];
    const svc = cleanField(j.service_type, 80, scan) ?? "service";
    const when = formatInstant(j.scheduled_datetime, tz);
    parts.push(`Most recent job: ${svc} (${j.job_status})${when ? ` on ${when}` : ""}.`);
  }
  if (anchor) {
    const w = warrantyPhrase(anchor.warranty_expires_at, anchor.warranty_notes, now, tz, scan);
    if (w) {
      parts.push(
        w.active
          ? `This job is still under warranty ${w.text} — check with the caller whether the new issue is related before quoting a repair charge.`
          : `That job's warranty ${w.text}, so a new visit for it would not be covered.`,
      );
    }
    if (anchor.customer_type === "commercial") {
      const ref = cleanField(anchor.contract_reference, 80, scan);
      parts.push(`This is a COMMERCIAL account${ref ? ` (contract/reference: ${ref})` : ""}.`);
      if (typeof anchor.sla_response_hours === "number" && anchor.sla_response_hours > 0) {
        parts.push(`Contracted SLA: respond within ${Math.min(Math.floor(anchor.sla_response_hours), 720)} hours — treat this as priority.`);
      }
    } else if (anchor.customer_type === "residential") {
      parts.push("This is a residential customer — standard scheduling and pricing applies.");
    }
  }

  for (const eq of equipment) {
    const label = cleanField([eq.make, eq.model].filter(Boolean).join(" "), 80, scan) ?? cleanField(eq.equipment_type, 60, scan) ?? "equipment";
    const type = cleanField(eq.equipment_type, 60, scan) ?? "equipment";
    const inst = formatInstant(eq.install_date, "UTC");
    const w = warrantyPhrase(eq.warranty_expires_at, eq.warranty_notes, now, tz, scan);
    const wText = w ? (w.active ? ` — still under warranty ${w.text}` : ` — warranty ${w.text}`) : "";
    parts.push(`On file: ${type} (${label})${inst ? `, installed ${inst}` : ""}${wText}. Confirm with the caller this is the unit they mean before assuming.`);
  }

  if (!memR.error) {
    const active = memR.data.find((m) => m.status === "active");
    const offered = memR.data.find((m) => m.status === "offered");
    const planOf = (m: LookupMembershipRow) => cleanField(m.plan_name, 60, scan) ?? "a membership plan";
    if (active) parts.push(`This customer already has an active membership (${planOf(active)}) — no need to pitch one.`);
    else if (offered) parts.push(`This customer was previously offered ${planOf(offered)} but hasn't started it — a good moment to follow up on that.`);
    else {
      let plan: PortResult<string | null>;
      try {
        plan = await ports.activePlanName();
      } catch {
        plan = { data: null, error: true };
      }
      const name = plan.error ? null : cleanField(plan.data, 60, scan);
      if (name) parts.push(`This customer has no active membership — "${name}" is available to offer if it fits the call.`);
    }
  }

  meta.outcome = "returning";
  let text = parts.join(" ");
  if (text.length > MAX_RESULT_CHARS) text = `${text.slice(0, MAX_RESULT_CHARS - 1).trimEnd()}…`;
  return { text, meta };
}
