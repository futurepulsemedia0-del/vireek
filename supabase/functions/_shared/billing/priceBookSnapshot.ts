// supabase/functions/_shared/billing/priceBookSnapshot.ts
//
// Company PRICE BOOK governance (Vireek's own plans, not the contractor price book in src/lib/priceBook.ts).
// Pure (no I/O, no Deno globals; WebCrypto only for sha256). Source of truth stays ./pricingCatalog.ts; this file:
//   - turns it (+ Stripe env names + Payment Links) into a canonical, hashable SNAPSHOT,
//   - chains snapshots into a tamper-evident VERSION HISTORY (docs/pricing/price-book-history.json),
//   - DIFFs two snapshots and classifies customer impact (to decide notice / counsel review),
//   - lists DISAGREEMENTS between the catalog and every other surface (pricing page, Stripe ids, docs).
// Approvals are NOT re-implemented: every history entry points at a pricing_changes.change_ref
// (supabase/migrations/20290307000000_pricing_changes.sql, policy docs/pricing/change-control.md).

import { CATALOG_PLANS, TRIAL } from "./pricingCatalog.ts";

export type Cycle = "monthly" | "annual";

export interface SnapshotPlan {
  id: string;
  rank: number;
  monthlyCents: number;
  annualCents: number | null;
  quoted: boolean;
  minutesIncluded: number;
  overageCentsPerMin: number;
  seats: number | null;
  locations: number | null;
}

export interface PriceBookSnapshot {
  schema: 1;
  trial: { days: number; minutes: number; cardRequired: boolean };
  plans: SnapshotPlan[];
  stripe: {
    /** Supabase secret NAMES holding Stripe price ids (never the ids themselves). */
    priceEnv: Record<string, string>;
    /** Public Stripe Payment Link URLs per paid plan and cycle. */
    paymentLinks: Record<string, Record<Cycle, string>>;
  };
}

export interface SnapshotInputs {
  plans?: readonly SnapshotPlan[];
  trial?: { days: number; minutes: number; cardRequired: boolean };
  priceEnv: Record<string, string>;
  paymentLinks: Record<string, Record<Cycle, string>>;
}

export function buildPriceBookSnapshot(i: SnapshotInputs): PriceBookSnapshot {
  const plans = (i.plans ?? CATALOG_PLANS).map((p) => ({
    id: p.id, rank: p.rank, monthlyCents: p.monthlyCents, annualCents: p.annualCents, quoted: p.quoted,
    minutesIncluded: p.minutesIncluded, overageCentsPerMin: p.overageCentsPerMin, seats: p.seats, locations: p.locations,
  }));
  const t = i.trial ?? TRIAL;
  return {
    schema: 1,
    trial: { days: t.days, minutes: t.minutes, cardRequired: t.cardRequired },
    plans,
    stripe: { priceEnv: { ...i.priceEnv }, paymentLinks: JSON.parse(JSON.stringify(i.paymentLinks)) },
  };
}

// ---- canonical JSON + hashing ---------------------------------------------------------------------------------------
export function canonicalJson(v: unknown): string {
  if (v === null || typeof v !== "object") return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(canonicalJson).join(",")}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o).sort().filter((k) => o[k] !== undefined).map((k) => `${JSON.stringify(k)}:${canonicalJson(o[k])}`).join(",")}}`;
}

export async function sha256Hex(text: string): Promise<string> {
  const buf = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export const GENESIS_HASH = "0".repeat(64);

export interface HistoryEntry {
  version: number;
  change_ref: string;
  summary: string;
  snapshot: PriceBookSnapshot;
  snapshot_sha256: string;
  prev_hash: string;
  entry_hash: string;
}
export interface HistoryFile { schema_version: 1; versions: HistoryEntry[] }

export const snapshotHash = (s: PriceBookSnapshot) => sha256Hex(canonicalJson(s));
export const entryHash = (prev: string, version: number, changeRef: string, snapSha: string) =>
  sha256Hex(`${prev}:${version}:${changeRef}:${snapSha}`);

/** Builds the next ledger entry to paste into docs/pricing/price-book-history.json. */
export async function nextHistoryEntry(prev: HistoryEntry | null, changeRef: string, summary: string, snapshot: PriceBookSnapshot): Promise<HistoryEntry> {
  const version = (prev?.version ?? 0) + 1;
  const snapshot_sha256 = await snapshotHash(snapshot);
  const prev_hash = prev?.entry_hash ?? GENESIS_HASH;
  return { version, change_ref: changeRef, summary, snapshot, snapshot_sha256, prev_hash, entry_hash: await entryHash(prev_hash, version, changeRef, snapshot_sha256) };
}

/** Problems with the ledger itself (empty array = intact). `approvedRefs` = change_refs present in docs/pricing/pricing-changes.json. */
export async function verifyHistory(h: HistoryFile, approvedRefs: ReadonlySet<string>): Promise<string[]> {
  const out: string[] = [];
  if (h.schema_version !== 1) out.push("history: unsupported schema_version");
  if (h.versions.length === 0) out.push("history: needs at least the baseline version");
  const refs = new Set<string>();
  let prev = GENESIS_HASH;
  for (const [idx, e] of h.versions.entries()) {
    const tag = `history v${e.version}`;
    if (e.version !== idx + 1) out.push(`${tag}: versions must be consecutive starting at 1 (expected ${idx + 1})`);
    if (!/^PC-\d{4}-\d{4}$/.test(e.change_ref)) out.push(`${tag}: change_ref must look like PC-YYYY-NNNN`);
    if (refs.has(e.change_ref)) out.push(`${tag}: change_ref ${e.change_ref} already used by an earlier version`);
    refs.add(e.change_ref);
    if (!approvedRefs.has(e.change_ref)) out.push(`${tag}: ${e.change_ref} is not in docs/pricing/pricing-changes.json (no approval record)`);
    if (e.summary.trim().length < 10) out.push(`${tag}: summary is too short`);
    const snap = await snapshotHash(e.snapshot);
    if (snap !== e.snapshot_sha256) out.push(`${tag}: snapshot_sha256 does not match its snapshot (edited after recording?)`);
    if (e.prev_hash !== prev) out.push(`${tag}: prev_hash does not match the previous entry`);
    const want = await entryHash(e.prev_hash, e.version, e.change_ref, e.snapshot_sha256);
    if (want !== e.entry_hash) out.push(`${tag}: entry_hash is wrong (chain broken)`);
    prev = e.entry_hash;
  }
  return out;
}

// ---- diff -----------------------------------------------------------------------------------------------------------
export type Impact = "price_increase" | "price_decrease" | "allowance_reduction" | "allowance_increase" | "plan_added" | "plan_removed" | "stripe" | "trial" | "other";
export interface PriceChange {
  path: string;
  label: string;
  kind: "added" | "removed" | "changed";
  before: string | number | boolean | null;
  after: string | number | boolean | null;
  impact: Impact;
}

type Scalar = string | number | boolean | null;
function flatten(s: PriceBookSnapshot): Map<string, Scalar> {
  const m = new Map<string, Scalar>();
  m.set("trial.days", s.trial.days); m.set("trial.minutes", s.trial.minutes); m.set("trial.cardRequired", s.trial.cardRequired);
  for (const p of s.plans) {
    for (const k of ["rank", "monthlyCents", "annualCents", "quoted", "minutesIncluded", "overageCentsPerMin", "seats", "locations"] as const) m.set(`plans.${p.id}.${k}`, p[k]);
  }
  for (const [id, env] of Object.entries(s.stripe.priceEnv)) m.set(`stripe.priceEnv.${id}`, env);
  for (const [id, links] of Object.entries(s.stripe.paymentLinks)) for (const c of ["monthly", "annual"] as const) m.set(`stripe.paymentLinks.${id}.${c}`, links[c] ?? null);
  return m;
}

function classify(path: string, before: Scalar | undefined, after: Scalar | undefined): Impact {
  if (path.startsWith("stripe.")) return "stripe";
  if (path.startsWith("trial.")) return "trial";
  const field = path.split(".")[2];
  const b = typeof before === "number" ? before : null;
  const a = typeof after === "number" ? after : null;
  if (b === null || a === null || a === b) return "other";
  if (field === "monthlyCents" || field === "annualCents" || field === "overageCentsPerMin") return a > b ? "price_increase" : "price_decrease";
  if (field === "minutesIncluded" || field === "seats" || field === "locations") return a < b ? "allowance_reduction" : "allowance_increase";
  return "other";
}

const LABELS: Record<string, string> = {
  monthlyCents: "Monthly price (cents)", annualCents: "Annual price (cents)", minutesIncluded: "Included minutes", overageCentsPerMin: "Overage (cents/min)",
  seats: "Seats", locations: "Locations", quoted: "Quoted (custom price)", rank: "Rank", days: "Trial days", minutes: "Trial minutes", cardRequired: "Trial needs a card",
};

export function diffPriceBooks(before: PriceBookSnapshot | null, after: PriceBookSnapshot): PriceChange[] {
  const a = before ? flatten(before) : new Map<string, Scalar>();
  const b = flatten(after);
  const out: PriceChange[] = [];
  for (const path of new Set([...a.keys(), ...b.keys()])) {
    const hasA = a.has(path);
    const hasB = b.has(path);
    const x = hasA ? a.get(path)! : null;
    const y = hasB ? b.get(path)! : null;
    if (hasA && hasB && x === y) continue;
    const parts = path.split(".");
    const planId = parts[0] === "plans" ? parts[1] : parts[0] === "stripe" ? parts[2] : undefined;
    const field = parts[0] === "plans" ? parts[2]! : parts[parts.length - 1]!;
    const kind = !hasA ? "added" : !hasB ? "removed" : "changed";
    let impact = classify(path, x, y);
    if (parts[0] === "plans" && field === "rank" && kind !== "changed") impact = kind === "added" ? "plan_added" : "plan_removed";
    out.push({ path, kind, before: x, after: y, impact, label: `${planId ? `${planId}: ` : ""}${parts[0] === "stripe" ? path.replace("stripe.", "Stripe ") : LABELS[field] ?? field}` });
  }
  return out.sort((p, q) => p.path.localeCompare(q.path));
}

/** True when a diff touches what existing customers pay or get: it should be recorded with notice_required and counsel review in pricing_changes. [COUNSEL] decides the legal question. */
export function needsNoticeReview(changes: readonly PriceChange[]): boolean {
  return changes.some((c) => c.impact === "price_increase" || c.impact === "allowance_reduction" || c.impact === "plan_removed");
}

// ---- consistency across surfaces -----------------------------------------------------------------------------------
export interface DisplayPlanLite { id: string; seats: string; locations: string }
export interface PurchasableLite { id: string; priceEnv: string; minutesIncluded: number; monthlyPriceCents?: number }

export interface Surfaces {
  snapshot: PriceBookSnapshot;
  displayPlans: readonly DisplayPlanLite[];
  purchasable: readonly PurchasableLite[];
  /** planCatalog.ts OVERAGE_CENTS_PER_MINUTE */
  overageCentsByPlan: Readonly<Record<string, number>>;
  /** Env names read by create-checkout-session (parsed from its source). */
  checkoutEnvByPlan: Readonly<Record<string, string>>;
  /** Every STRIPE_PRICE_* token found in code (supabase/functions + src). */
  stripeEnvTokensInCode: readonly string[];
  /** ENVIRONMENT.md text. */
  environmentDoc: string;
}

/** Seats/locations display strings -> number|null ("Custom seats" -> null). */
export function parseCount(display: string): number | null {
  const m = /(\d[\d,]*)/.exec(display);
  return m ? Number(m[1]!.replace(/,/g, "")) : null;
}

const PAYMENT_LINK_RE = /^https:\/\/buy\.stripe\.com\/[A-Za-z0-9]{10,}$/;

export function collectSurfaceDisagreements(s: Surfaces): string[] {
  const out: string[] = [];
  const eq = (label: string, got: unknown, want: unknown) => { if (got !== want) out.push(`${label}: got ${String(got)}, catalog says ${String(want)}`); };
  const paid = s.snapshot.plans.filter((p) => !p.quoted);

  // pricing page: seats / locations strings
  for (const p of s.snapshot.plans) {
    const d = s.displayPlans.find((x) => x.id === p.id);
    if (!d) { out.push(`pricing.ts: missing display plan ${p.id}`); continue; }
    if (p.quoted) continue; // quoted plans show "Custom ..." on purpose
    eq(`pricing.ts ${p.id} seats`, parseCount(d.seats), p.seats);
    eq(`pricing.ts ${p.id} locations`, parseCount(d.locations), p.locations);
  }

  // planCatalog.ts (Stripe mapping + billed overage)
  for (const p of paid) {
    const def = s.purchasable.find((x) => x.id === p.id);
    if (!def) { out.push(`planCatalog: missing purchasable plan ${p.id}`); continue; }
    eq(`planCatalog ${p.id} priceEnv`, def.priceEnv, `STRIPE_PRICE_${p.id.toUpperCase()}`);
    eq(`planCatalog ${p.id} priceEnv vs snapshot`, def.priceEnv, s.snapshot.stripe.priceEnv[p.id]);
    eq(`planCatalog ${p.id} monthlyPriceCents (used by detectPriceDrift)`, def.monthlyPriceCents, p.monthlyCents);
    eq(`planCatalog OVERAGE_CENTS_PER_MINUTE.${p.id} (what Stripe is billed)`, s.overageCentsByPlan[p.id], p.overageCentsPerMin);
    eq(`create-checkout-session env for ${p.id}`, s.checkoutEnvByPlan[p.id], def.priceEnv);
  }
  const envNames = s.purchasable.map((x) => x.priceEnv);
  if (new Set(envNames).size !== envNames.length) out.push("planCatalog: two plans share one Stripe price env name");

  // Stripe env tokens: only names derived from the catalog (+ _ANNUAL / _LEGACY) and the documented top-up are allowed
  const allowed = new Set<string>(["STRIPE_PRICE_TOPUP_100"]);
  for (const p of paid) for (const suffix of ["", "_ANNUAL", "_LEGACY"]) allowed.add(`STRIPE_PRICE_${p.id.toUpperCase()}${suffix}`);
  for (const t of new Set(s.stripeEnvTokensInCode)) {
    if (t !== "STRIPE_PRICE_" && !allowed.has(t)) out.push(`code reads unknown Stripe price env ${t} (typo or a plan missing from the catalog)`);
  }
  // ENVIRONMENT.md must document every monthly env name
  for (const p of paid) if (!s.environmentDoc.includes(`STRIPE_PRICE_${p.id.toUpperCase()}`)) out.push(`ENVIRONMENT.md does not document STRIPE_PRICE_${p.id.toUpperCase()}`);

  // Payment Links: exactly paid plans x {monthly, annual}, well formed, unique
  const links = s.snapshot.stripe.paymentLinks;
  const seen = new Set<string>();
  for (const p of paid) {
    for (const c of ["monthly", "annual"] as const) {
      const url = links[p.id]?.[c];
      if (!url) { out.push(`Stripe Payment Link missing for ${p.id} ${c}`); continue; }
      if (!PAYMENT_LINK_RE.test(url)) out.push(`Stripe Payment Link for ${p.id} ${c} is not a https://buy.stripe.com/... URL`);
      if (seen.has(url)) out.push(`Stripe Payment Link for ${p.id} ${c} duplicates another link`);
      seen.add(url);
    }
  }
  for (const id of Object.keys(links)) if (!paid.some((p) => p.id === id)) out.push(`Stripe Payment Link exists for non-self-serve plan ${id}`);
  return out;
}

// ---- text surfaces (docs, llms-full.txt, FAQ, index.html) ------------------------------------------------------------
const toCents = (s: string): number | null => {
  const m = /\$\s*([\d,]+(?:\.\d{1,2})?)/.exec(s);
  return m ? Math.round(Number(m[1]!.replace(/,/g, "")) * 100) : null;
};
const toInt = (s: string): number | null => { const m = /(\d[\d,]*)/.exec(s); return m ? Number(m[1]!.replace(/,/g, "")) : null; };

/** Reads markdown tables whose header has Plan + Monthly/Annual/minutes/Overage/Seats/Locations and compares each plan row. */
export function collectTableDisagreements(docName: string, text: string, snapshot: PriceBookSnapshot): string[] {
  const out: string[] = [];
  const lines = text.split("\n");
  let rows = 0;
  for (let i = 0; i < lines.length; i++) {
    const head = lines[i]!;
    if (!head.trim().startsWith("|") || !/\bplan\b/i.test(head) || !/monthly/i.test(head)) continue;
    const cols = head.split("|").slice(1, -1).map((c) => c.trim().toLowerCase());
    const col = (re: RegExp) => cols.findIndex((c) => re.test(c));
    const idx = { plan: col(/^plan/), monthly: col(/monthly/), annual: col(/annual/), minutes: col(/minutes/), overage: col(/overage/), seats: col(/seats/), locations: col(/locations/) };
    for (let j = i + 2; j < lines.length && lines[j]!.trim().startsWith("|"); j++) {
      const cells = lines[j]!.split("|").slice(1, -1).map((c) => c.trim());
      const name = (cells[idx.plan] ?? "").toLowerCase();
      const plan = snapshot.plans.find((p) => name === p.id || name.startsWith(`${p.id} `));
      if (!plan) continue;
      rows++;
      const where = `${docName}: ${plan.id}`;
      const cell = (k: keyof typeof idx) => (idx[k] >= 0 ? cells[idx[k]] ?? "" : null);
      const monthly = cell("monthly"); const annual = cell("annual"); const minutes = cell("minutes"); const overage = cell("overage"); const seats = cell("seats"); const locations = cell("locations");
      // A quoted plan may say "custom" instead of a number; a number, when present, must match.
      if (monthly !== null && !(plan.quoted && toCents(monthly) === null)) eq(out, `${where} monthly`, toCents(monthly), plan.monthlyCents);
      if (annual !== null && plan.annualCents !== null) eq(out, `${where} annual`, toCents(annual), plan.annualCents);
      if (minutes !== null) eq(out, `${where} minutes`, toInt(minutes), plan.minutesIncluded);
      if (overage !== null) eq(out, `${where} overage`, toCents(overage), plan.overageCentsPerMin);
      if (seats !== null && plan.seats !== null) eq(out, `${where} seats`, toInt(seats), plan.seats);
      if (locations !== null && plan.locations !== null) eq(out, `${where} locations`, toInt(locations), plan.locations);
    }
  }
  if (rows === 0) out.push(`${docName}: no plan table found (parser out of date, or the table was removed)`);
  return out;
}
function eq(out: string[], label: string, got: unknown, want: unknown) { if (got !== want) out.push(`${label}: got ${String(got)}, catalog says ${String(want)}`); }

/** "Starter is $99/month and includes 200 minutes." style sentences, and "paid plans from $99". */
export function collectProseDisagreements(docName: string, text: string, snapshot: PriceBookSnapshot): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/\b(Starter|Professional|Business) is \$([\d,]+)\/month and includes ([\d,]+) minutes/g)) {
    const plan = snapshot.plans.find((p) => p.id === m[1]!.toLowerCase());
    if (!plan) continue;
    eq(out, `${docName}: ${plan.id} price in prose`, Number(m[2]!.replace(/,/g, "")) * 100, plan.monthlyCents);
    eq(out, `${docName}: ${plan.id} minutes in prose`, Number(m[3]!.replace(/,/g, "")), plan.minutesIncluded);
  }
  const from = /paid plans from \$([\d,]+)/i.exec(text);
  if (from) eq(out, `${docName}: "paid plans from"`, Number(from[1]!.replace(/,/g, "")) * 100, Math.min(...snapshot.plans.filter((p) => !p.quoted).map((p) => p.monthlyCents)));
  return out;
}

// ---- live Stripe check (used by scripts/pricing/price-book.mjs verify-stripe) ----------------------------------------
export interface LiveStripePrice { unit_amount: number | null; currency: string; recurring: { interval: string } | null; active: boolean }
export function stripePriceProblems(plan: SnapshotPlan, cycle: Cycle, live: LiveStripePrice): string[] {
  const want = cycle === "monthly" ? plan.monthlyCents : plan.annualCents;
  const out: string[] = [];
  const tag = `${plan.id} ${cycle}`;
  if (!live.active) out.push(`${tag}: Stripe price is archived`);
  if (live.currency.toLowerCase() !== "usd") out.push(`${tag}: currency ${live.currency}, expected usd`);
  if (live.recurring?.interval !== (cycle === "monthly" ? "month" : "year")) out.push(`${tag}: interval ${live.recurring?.interval ?? "one-time"}, expected ${cycle === "monthly" ? "month" : "year"}`);
  if (live.unit_amount !== want) out.push(`${tag}: Stripe charges ${live.unit_amount}, catalog says ${want}`);
  return out;
}
