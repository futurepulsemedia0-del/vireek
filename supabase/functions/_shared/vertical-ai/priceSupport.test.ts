// supabase/functions/_shared/vertical-ai/priceSupport.test.ts
import { describe, expect, it } from "vitest";
import { verifyPriceAccuracy } from "../ai-core/priceEnforcement.ts";
import type { PriceItemLite } from "../price-book/match.ts";
import { buildLoggedItems, fetchActivePriceBook, loadTaxability, PRICE_BOOK_MAX_PAGES, PRICE_BOOK_PAGE_SIZE, resolveTaxability } from "./priceSupport.ts";
import { lookupPriceDeterministic } from "./runtime.ts";
import { pricesAreGrounded, resolvePrice } from "./pricing.ts";
import { getToolSpec, sanitizeArgs } from "../voice-security/toolPolicy.ts";

const item = (over: Partial<PriceItemLite> = {}): PriceItemLite => ({
  id: "i1", service_name: "Water Heater Flush", category: "plumbing", pricing_model: "flat", price_cents: 15000,
  price_max_cents: null, unit_label: null, keywords: ["flush"], tax_class_id: null, ...over,
});

// ---- minimal chainable fake of the supabase-js query builder ----------------------------------------------------
type Tables = Record<string, { rows?: Record<string, unknown>[]; error?: { code: string } | null; single?: Record<string, unknown> | null }>;
function fakeAdmin(tables: Tables, inserts: { table: string; row: Record<string, unknown> }[] = [], ranges: [number, number][] = []) {
  return {
    rpc: () => Promise.resolve({ data: null, error: null }),
    from(table: string) {
      const t = tables[table] ?? { rows: [] };
      let lo = 0, hi = Infinity;
      const b: Record<string, unknown> = {};
      const chain = () => b;
      b.select = chain; b.eq = chain; b.in = chain; b.order = chain;
      b.range = (a: number, z: number) => { lo = a; hi = z; ranges.push([a, z]); return b; };
      b.maybeSingle = () => Promise.resolve({ data: t.single ?? null, error: t.error ?? null });
      b.insert = (row: Record<string, unknown>) => { inserts.push({ table, row }); return Promise.resolve({ data: null, error: t.error ?? null }); };
      b.then = (res: (v: unknown) => unknown) => res({ data: t.error ? null : (t.rows ?? []).slice(lo, hi === Infinity ? undefined : hi + 1), error: t.error ?? null });
      return b;
    },
  };
}

describe("fetchActivePriceBook", () => {
  it("reads one page for a normal book and is not truncated", async () => {
    const ranges: [number, number][] = [];
    const rows = Array.from({ length: 40 }, (_, i) => ({ id: `r${i}`, service_name: `S${i}` }));
    const r = await fetchActivePriceBook(fakeAdmin({ price_book_items: { rows } }, [], ranges), "u1");
    expect(r).toMatchObject({ ok: true, truncated: false });
    expect(r.ok && r.items.length).toBe(40);
    expect(ranges).toEqual([[0, PRICE_BOOK_PAGE_SIZE - 1]]);
  });
  it("pages past 1000 rows and reports truncation at the page cap", async () => {
    const rows = Array.from({ length: PRICE_BOOK_PAGE_SIZE * PRICE_BOOK_MAX_PAGES + 10 }, (_, i) => ({ id: `r${i}` }));
    const ranges: [number, number][] = [];
    const r = await fetchActivePriceBook(fakeAdmin({ price_book_items: { rows } }, [], ranges), "u1");
    expect(r.ok && r.truncated).toBe(true);
    expect(r.ok && r.items.length).toBe(PRICE_BOOK_PAGE_SIZE * PRICE_BOOK_MAX_PAGES);
    expect(ranges.length).toBe(PRICE_BOOK_MAX_PAGES);
  });
  it("1500 rows are fully read across two pages", async () => {
    const rows = Array.from({ length: 1500 }, (_, i) => ({ id: `r${i}` }));
    const r = await fetchActivePriceBook(fakeAdmin({ price_book_items: { rows } }), "u1");
    expect(r.ok && r.items.length).toBe(1500);
    expect(r.ok && r.truncated).toBe(false);
  });
  it("a read error is reported, never an empty book", async () => {
    expect(await fetchActivePriceBook(fakeAdmin({ price_book_items: { error: { code: "x" } } }), "u1")).toEqual({ ok: false });
  });
});

describe("buildLoggedItems", () => {
  const ctx = { afterHours: true, emergency: false, afterHoursFeeCents: 5000 };
  it("logs the spoken total and the fee, so the post-call check does not flag a grounded quote", () => {
    const res = resolvePrice([item()], "water heater flush", ctx);
    expect(pricesAreGrounded(res.candidates[0].spoken, res)).toBe(true);
    const logged = buildLoggedItems(res.candidates);
    expect(logged.map((l) => l.price_cents)).toEqual([15000, 20000, 5000]);
    const transcript = `AI: ${res.candidates[0].spoken}`;
    const book = [{ service_name: "Water Heater Flush", pricing_model: "flat" as const, price_cents: 15000, price_max_cents: null }];
    // Before: only the base row was logged -> the spoken $200 and $50 had no grounding.
    const before = verifyPriceAccuracy(transcript, book, [{ query: "q", matched_items: [book[0]] }]);
    expect(before.price_accuracy_status).toBe("mismatch");
    const after = verifyPriceAccuracy(transcript, book, [{ query: "q", matched_items: logged }]);
    expect(after.price_accuracy_status).toBe("verified");
  });
  it("without adjustments the log equals the base rows only", () => {
    const res = resolvePrice([item()], "water heater flush", { afterHours: false, emergency: false });
    expect(buildLoggedItems(res.candidates)).toEqual([{ service_name: "Water Heater Flush", pricing_model: "flat", price_cents: 15000, price_max_cents: null }]);
  });
  it("ranges keep from <= to and starting_at keeps its model", () => {
    const r = resolvePrice([item({ pricing_model: "range", price_cents: 10000, price_max_cents: 20000 })], "water heater flush", ctx);
    const q = buildLoggedItems(r.candidates).find((l) => l.service_name.endsWith("(quoted)"))!;
    expect(q).toMatchObject({ pricing_model: "range", price_cents: 15000, price_max_cents: 25000 });
    const s = resolvePrice([item({ pricing_model: "starting_at" })], "water heater flush", ctx);
    expect(buildLoggedItems(s.candidates).find((l) => l.service_name.endsWith("(quoted)"))!.pricing_model).toBe("starting_at");
  });
});

describe("resolveTaxability", () => {
  const classes = [{ id: "c1", default_taxable: true }, { id: "c2", default_taxable: false }];
  const rules = [{ tax_class_id: "c1", state: "TX", taxable: false }];
  const base = { classes, rules, collectInStates: ["TX", "CA"], state: "CA" as string | null };
  it("taxable class in a collecting state -> true", () => expect(resolveTaxability(base)({ tax_class_id: "c1" })).toBe(true));
  it("state rule overrides the class default", () => expect(resolveTaxability({ ...base, state: "TX" })({ tax_class_id: "c1" })).toBe(false));
  it("non-taxable class -> false", () => expect(resolveTaxability(base)({ tax_class_id: "c2" })).toBe(false));
  it("taxable class but tenant does not collect in that state -> false", () => expect(resolveTaxability({ ...base, state: "NY" })({ tax_class_id: "c1" })).toBe(false));
  it("unknown state with a contradicting rule -> unknown", () => expect(resolveTaxability({ ...base, state: null })({ tax_class_id: "c1" })).toBeNull());
  it("empty collect list, no class, or unknown class -> unknown", () => {
    expect(resolveTaxability({ ...base, collectInStates: [] })({ tax_class_id: "c1" })).toBeNull();
    expect(resolveTaxability(base)({ tax_class_id: null })).toBeNull();
    expect(resolveTaxability(base)({ tax_class_id: "zz" })).toBeNull();
  });
  it("garbage state strings are treated as unknown", () => expect(resolveTaxability({ ...base, state: "texas" })({ tax_class_id: "c1" })).toBeNull());
});

describe("loadTaxability", () => {
  const items = [{ tax_class_id: "c1" }];
  it("no tax classes on the matched items: no reads at all", async () => {
    const f = await loadTaxability(fakeAdmin({}), "u1", [{ tax_class_id: null }], () => { throw new Error("must not resolve state"); });
    expect(f({ tax_class_id: null })).toBeNull();
  });
  it("reads configuration and resolves", async () => {
    const f = await loadTaxability(fakeAdmin({
      tax_classes: { rows: [{ id: "c1", default_taxable: true }] }, tax_class_state_rules: { rows: [] }, tax_settings: { single: { collect_in_states: ["TX"] } },
    }), "u1", items, async () => "TX");
    expect(f({ tax_class_id: "c1" })).toBe(true);
  });
  it("any read error means unknown, never a guess", async () => {
    const f = await loadTaxability(fakeAdmin({ tax_classes: { error: { code: "42703" } } }), "u1", items, async () => "TX");
    expect(f({ tax_class_id: "c1" })).toBeNull();
  });
});

describe("lookupPriceDeterministic (end to end with a fake database)", () => {
  const input = { userId: "u1", query: "water heater flush", afterHours: true, afterHoursFee: 50, emergency: false, vapiCallId: "call-1" };
  it("says 'Plus applicable tax.' only from the tenant's tax configuration, logs spoken amounts, never throws on a log error", async () => {
    const inserts: { table: string; row: Record<string, unknown> }[] = [];
    const admin = fakeAdmin({
      price_book_items: { rows: [item({ tax_class_id: "c1" }) as unknown as Record<string, unknown>] },
      tax_classes: { rows: [{ id: "c1", default_taxable: true }] }, tax_class_state_rules: { rows: [] }, tax_settings: { single: { collect_in_states: ["TX"] } },
    }, inserts);
    const out = await lookupPriceDeterministic(admin, null, { ...input, resolveState: async () => "TX" });
    expect(out).toContain("$200");
    expect(out).toContain("after-hours fee");
    expect(out).toContain("Plus applicable tax.");
    expect((inserts[0].row.matched_items as { price_cents: number }[]).map((m) => m.price_cents)).toEqual([15000, 20000, 5000]);

    const failing = fakeAdmin({ price_book_items: { rows: [item() as unknown as Record<string, unknown>] }, price_lookup_log: { error: { code: "23503" } } });
    await expect(lookupPriceDeterministic(failing, null, input)).resolves.toContain("$200");
  });
  it("no tax configuration keeps the previous wording (no tax sentence)", async () => {
    const admin = fakeAdmin({ price_book_items: { rows: [item() as unknown as Record<string, unknown>] } });
    expect(await lookupPriceDeterministic(admin, null, input)).not.toContain("tax");
  });
  it("a book larger than the read cap hands off instead of quoting from a partial list", async () => {
    const rows = Array.from({ length: PRICE_BOOK_PAGE_SIZE * PRICE_BOOK_MAX_PAGES }, (_, i) => ({ ...item({ id: `r${i}`, service_name: `Svc ${i}` }) }));
    const out = await lookupPriceDeterministic(fakeAdmin({ price_book_items: { rows } }), null, input);
    expect(out).toContain("team member will confirm");
    expect(out).not.toMatch(/\$\d/);
  });
  it("an unreadable book hands off", async () => {
    const out = await lookupPriceDeterministic(fakeAdmin({ price_book_items: { error: { code: "x" } } }), null, input);
    expect(out).toContain("team member will confirm");
  });
});

describe("lookup_price argument allowlist (voice-security gate)", () => {
  it("keeps state and address, still drops everything else", () => {
    const spec = getToolSpec("lookup_price")!;
    const r = sanitizeArgs(spec.args, { service: "flush", state: "TX", address: "12 Oak St 78701", role: "admin", __proto__: { x: 1 } }, Date.now());
    expect(r.args).toEqual({ service: "flush", state: "TX", address: "12 Oak St 78701" });
    expect(r.dropped).toEqual(["role"]);
  });
  it("caps lengths", () => {
    const r = sanitizeArgs(getToolSpec("lookup_price")!.args, { service: "x", state: "T".repeat(500), address: "A".repeat(900) }, Date.now());
    expect((r.args.state as string).length).toBe(40);
    expect((r.args.address as string).length).toBe(300);
  });
});
describe("partial matches ask for confirmation without changing amounts", () => {
  const input = { userId: "u1", afterHours: false, afterHoursFee: null, emergency: false, vapiCallId: "c" };
  const flush = item({ keywords: ["water heater"] });
  it("a more specific query than the book entry is confirmed, amount unchanged", async () => {
    const out = await lookupPriceDeterministic(fakeAdmin({ price_book_items: { rows: [flush as unknown as Record<string, unknown>] } }), null, { ...input, query: "water heater replacement" });
    expect(out).toContain("$150");
    expect(out).toContain("only partly matches");
    expect(out).toContain("confirm that is the service they mean");
  });
  it("an exact match gets no extra sentence", async () => {
    const out = await lookupPriceDeterministic(fakeAdmin({ price_book_items: { rows: [flush as unknown as Record<string, unknown>] } }), null, { ...input, query: "water heater flush" });
    expect(out).not.toContain("partly");
  });
});
