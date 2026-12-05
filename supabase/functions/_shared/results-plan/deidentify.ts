// Results Plan — de-identification of Proof Ledger rows for an auditor-ready evidence package.
// Pure (WebCrypto only; runs in Deno, Node 20+ and the browser). No I/O, no env access.
//
// Principles
//  1. ALLOWLIST. Every output field is named below; anything else in `evidence` is dropped and only its key name is counted.
//  2. Direct identifiers never leave: tenant id, idempotency keys (they embed job ids), free text, transcript hashes.
//  3. Internal ids become keyed pseudonyms: HMAC-SHA256(per-export key, kind:id), first 96 bits. The key is derived from a server
//     secret and the export id, so the same id differs between exports (no cross-export linking) and the auditor cannot reverse it.
//  4. Timestamps are cut to the minute. Rare job types are folded into "other" (k-threshold).
//  5. Fail closed: a final scan rejects any email, phone-like number or raw UUID left in the output.
//
// What is NOT preserved: the ledger's `hash` covers the ORIGINAL evidence, so an auditor cannot recompute it from de-identified rows.
// The package keeps `prev_hash`/`hash` so chain linkage, order and gaps remain checkable; Vireek attests the full-chain recomputation
// in the manifest. See docs/trust/independent-validation.md §4.

export const DEID_VERSION = "deid-v1";
/** Smallest number of rows a job type must have before it is shown by name. TODO(owner): confirm with counsel/privacy. */
export const K_MIN = 5;
export const MAX_REASONS = 20;

export interface LedgerRowIn {
  seq: number;
  job_id: string | null;
  event_type: string;
  idempotency_key: string;
  rule_version: string;
  evidence: Record<string, unknown> | null;
  prev_hash: string;
  hash: string;
  created_at: string;
}

export interface DeidRow {
  seq: number;
  at: string; // UTC, minute precision
  event_type: string;
  rule_version: string;
  key_kind: string; // idempotency key prefix only, e.g. "qualified"
  job_ref: string | null;
  evidence: Record<string, unknown>;
  prev_hash: string;
  hash: string;
}

export interface DeidReport {
  rows: DeidRow[];
  droppedFields: Record<string, number>;
  suppressedJobTypes: number;
  invalidValues: number;
}

export class DeidentificationError extends Error {
  constructor(message: string) { super(message); this.name = "DeidentificationError"; }
}

const UUID_RE = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i;
const EMAIL_RE = /[^\s@]+@[^\s@]+\.[^\s@]+/;
const PHONE_RE = /(?:\+?\d[\d\s().-]{7,}\d)/;
const HEX64_RE = /^[0-9a-f]{64}$/;
const MINUTE_TS_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z$/; // our own output format; digits and dashes would otherwise look like a phone number
const PSEUDONYM_RE = /^[a-z]{2,12}_[0-9a-f]{24}$/;
const TOKEN_RE = /^[a-z][a-z0-9_]{0,39}$/;
const LEVELS = new Set(["booked", "confirmed", "completed", "paid"]);
const CHANNELS = new Set(["call", "sms", "chat"]);
const ANSWERS = new Set(["yes", "no"]);
const CURRENCY_RE = /^[A-Z]{3}$/;
const JOB_TYPE_RE = /^[a-z0-9][a-z0-9 &'/-]{0,39}$/;
const ID_FIELDS = ["call_id", "charge_id", "confirmation_id", "terms_id"] as const;
const TIME_FIELDS = ["job_created_at", "call_at", "asked_at", "at", "cancelled_at"] as const;
const NUM_FIELDS: Record<string, [number, number]> = { amount_cents: [-1e9, 1e9], list_price_cents: [-1e9, 1e9], window_hours: [0, 720] };
const BOOL_FIELDS = ["via_fallback", "recording_available", "auto"] as const;
const KNOWN_KEYS = new Set<string>([
  ...ID_FIELDS, ...TIME_FIELDS, ...Object.keys(NUM_FIELDS), ...BOOL_FIELDS,
  "billing_level", "billed_at_level", "level", "channel", "answer", "currency", "bound_by", "reasons", "job_type", "transcript_excerpt_sha256",
]);

const enc = new TextEncoder();
const toHex = (buf: ArrayBuffer): string => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

async function hmac(keyBytes: Uint8Array, msg: string): Promise<ArrayBuffer> {
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return crypto.subtle.sign("HMAC", key, enc.encode(msg));
}

export async function sha256Hex(s: string): Promise<string> {
  return toHex(await crypto.subtle.digest("SHA-256", enc.encode(s)));
}

/** Per-export pseudonym key. `secret` must be a long random server secret; never log it or put it in the package. */
export async function derivePseudonymKey(secret: string, exportId: string): Promise<Uint8Array> {
  if (typeof secret !== "string" || secret.length < 32) throw new DeidentificationError("pseudonym secret missing or shorter than 32 characters");
  if (!/^[0-9a-f-]{36}$/i.test(exportId)) throw new DeidentificationError("export id must be a UUID");
  return new Uint8Array(await hmac(enc.encode(secret), `vireek-proof-export|${DEID_VERSION}|${exportId.toLowerCase()}`));
}

export async function pseudonym(key: Uint8Array, kind: string, id: string): Promise<string> {
  return `${kind}_${toHex(await hmac(key, `${kind}:${id.toLowerCase()}`)).slice(0, 24)}`;
}

/** Cut an ISO timestamp to the minute in UTC. Returns null if it does not parse. */
export function toMinute(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const ms = Date.parse(v);
  return Number.isNaN(ms) ? null : new Date(ms).toISOString().slice(0, 16) + "Z";
}

export function keyKind(idempotencyKey: string): string {
  const k = idempotencyKey.split(":")[0]?.toLowerCase() ?? "";
  return /^[a-z][a-z0-9_-]{0,30}$/.test(k) ? k : "other";
}

export function canonicalJson(v: unknown): string {
  if (v === null || typeof v !== "object") return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(canonicalJson).join(",")}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o).sort().filter((k) => o[k] !== undefined).map((k) => `${JSON.stringify(k)}:${canonicalJson(o[k])}`).join(",")}}`;
}

async function cleanEvidence(ev: Record<string, unknown>, key: Uint8Array, rep: { dropped: Record<string, number>; invalid: number }): Promise<Record<string, unknown>> {
  const out: Record<string, unknown> = {};
  const bad = () => { rep.invalid++; };
  for (const k of Object.keys(ev)) {
    if (!KNOWN_KEYS.has(k)) { const name = TOKEN_RE.test(k) ? k : "(unnamed)"; rep.dropped[name] = (rep.dropped[name] ?? 0) + 1; }
  }
  for (const f of ID_FIELDS) {
    const v = ev[f];
    if (v === undefined || v === null) continue;
    if (typeof v === "string" && UUID_RE.test(v) && v.length === 36) out[`${f.replace(/_id$/, "")}_ref`] = await pseudonym(key, f.replace(/_id$/, ""), v); else bad();
  }
  for (const f of TIME_FIELDS) {
    const v = ev[f];
    if (v === undefined || v === null) continue;
    const m = toMinute(v);
    if (m) out[f] = m; else bad();
  }
  for (const [f, [lo, hi]] of Object.entries(NUM_FIELDS)) {
    const v = ev[f];
    if (v === undefined || v === null) continue;
    if (typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi) out[f] = v; else bad();
  }
  for (const f of BOOL_FIELDS) {
    const v = ev[f];
    if (v === undefined || v === null) continue;
    if (typeof v === "boolean") out[f] = v; else bad();
  }
  for (const f of ["billing_level", "billed_at_level", "level"] as const) {
    const v = ev[f];
    if (v === undefined || v === null) continue;
    if (typeof v === "string" && LEVELS.has(v)) out[f] = v; else bad();
  }
  if (ev.channel !== undefined && ev.channel !== null) { if (typeof ev.channel === "string" && CHANNELS.has(ev.channel)) out.channel = ev.channel; else bad(); }
  if (ev.answer !== undefined && ev.answer !== null) { if (typeof ev.answer === "string" && ANSWERS.has(ev.answer)) out.answer = ev.answer; else bad(); }
  if (ev.currency !== undefined && ev.currency !== null) { if (typeof ev.currency === "string" && CURRENCY_RE.test(ev.currency)) out.currency = ev.currency; else bad(); }
  if (ev.bound_by !== undefined && ev.bound_by !== null) { if (typeof ev.bound_by === "string" && TOKEN_RE.test(ev.bound_by)) out.bound_by = ev.bound_by; else bad(); }
  if (ev.reasons !== undefined && ev.reasons !== null) {
    if (Array.isArray(ev.reasons) && ev.reasons.length <= MAX_REASONS && ev.reasons.every((r) => typeof r === "string" && TOKEN_RE.test(r))) out.reasons = [...(ev.reasons as string[])].sort(); else bad();
  }
  // job_type is free text on the job record: shape-check now, k-suppress later.
  if (ev.job_type !== undefined && ev.job_type !== null) {
    if (typeof ev.job_type === "string" && JOB_TYPE_RE.test(ev.job_type) && !/\d{5,}/.test(ev.job_type)) out.job_type = ev.job_type; else { out.job_type = "other"; bad(); }
  }
  // A transcript hash is a fingerprint of personal text: only its presence survives.
  if (ev.transcript_excerpt_sha256 !== undefined && ev.transcript_excerpt_sha256 !== null) out.transcript_hash_present = typeof ev.transcript_excerpt_sha256 === "string" && HEX64_RE.test(ev.transcript_excerpt_sha256);
  return out;
}

/** Defence in depth: throws if any string in the output still looks like an email, phone number or raw UUID, or if a forbidden key exists. */
export function assertNoPersonalData(value: unknown, path = "$"): void {
  if (typeof value === "string") {
    if (HEX64_RE.test(value) || MINUTE_TS_RE.test(value) || PSEUDONYM_RE.test(value)) return; // exact formats this module produces
    if (EMAIL_RE.test(value)) throw new DeidentificationError(`email-like value at ${path}`);
    if (UUID_RE.test(value)) throw new DeidentificationError(`raw UUID at ${path}`);
    if (PHONE_RE.test(value)) throw new DeidentificationError(`phone-like value at ${path}`);
    return;
  }
  if (Array.isArray(value)) { value.forEach((v, i) => assertNoPersonalData(v, `${path}[${i}]`)); return; }
  if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (k === "user_id" || k === "idempotency_key" || k === "job_id" || k === "phone" || k === "email" || k === "customer_phone") throw new DeidentificationError(`forbidden key ${k} at ${path}`);
      assertNoPersonalData(v, `${path}.${k}`);
    }
  }
}

export async function deidentifyRows(input: readonly LedgerRowIn[], key: Uint8Array, kMin: number = K_MIN): Promise<DeidReport> {
  const rep = { dropped: {} as Record<string, number>, invalid: 0 };
  const rows: DeidRow[] = [];
  for (const r of input) {
    if (!Number.isInteger(r.seq) || r.seq < 1) throw new DeidentificationError("invalid seq");
    if (!HEX64_RE.test(r.hash) || !HEX64_RE.test(r.prev_hash)) throw new DeidentificationError(`invalid hash at seq ${r.seq}`);
    const at = toMinute(r.created_at);
    if (!at) throw new DeidentificationError(`invalid created_at at seq ${r.seq}`);
    rows.push({
      seq: r.seq, at, event_type: String(r.event_type), rule_version: String(r.rule_version), key_kind: keyKind(String(r.idempotency_key)),
      job_ref: r.job_id ? await pseudonym(key, "job", r.job_id) : null,
      evidence: await cleanEvidence(r.evidence ?? {}, key, rep),
      prev_hash: r.prev_hash, hash: r.hash,
    });
  }
  // k-threshold on job types: count ROWS per type, fold rare ones.
  const counts = new Map<string, number>();
  for (const r of rows) { const t = r.evidence.job_type; if (typeof t === "string") counts.set(t, (counts.get(t) ?? 0) + 1); }
  let suppressed = 0;
  for (const r of rows) {
    const t = r.evidence.job_type;
    if (typeof t === "string" && t !== "other" && (counts.get(t) ?? 0) < kMin) { r.evidence.job_type = "other"; suppressed++; }
  }
  assertNoPersonalData(rows);
  return { rows, droppedFields: rep.dropped, suppressedJobTypes: suppressed, invalidValues: rep.invalid };
}
