// supabase/functions/_shared/vertical-ai/priceSupport.ts
//
// Support code for the live `lookup_price` voice tool (lookupPriceDeterministic in ./runtime.ts).
//
//  1. fetchActivePriceBook   bounded, ordered, paginated read of a tenant's active price_book_items.
//                            Never returns a silently truncated book: when the cap is hit it says so.
//  2. buildLoggedItems       what goes into price_lookup_log.matched_items. Includes every amount the assistant may
//                            SPEAK (adjusted totals, after-hours fee), not only the base book price, so the post-call
//                            check in ai-core/priceEnforcement.ts does not report a grounded quote as a mismatch.
//  3. resolveTaxability /    per-service "plus applicable tax" decision from the tenant's own tax configuration
//     loadTaxability         (price_book_items.tax_class_id, tax_classes.default_taxable, tax_class_state_rules,
//                            tax_settings.collect_in_states). Any missing or unreadable input means "unknown" (null),
//                            which keeps today's behaviour: nothing about tax is said. No tax amount is ever computed.

import type { AdminLike } from "../observability/recorder.ts";
import type { PriceItemLite } from "../price-book/match.ts";
import type { PriceCandidate } from "./pricing.ts";

// ---- 1. bounded price book read ---------------------------------------------------------------------------------
export const PRICE_BOOK_COLUMNS = "id, service_name, category, pricing_model, price_cents, price_max_cents, unit_label, keywords, tax_class_id";
export const PRICE_BOOK_PAGE_SIZE = 1000;
export const PRICE_BOOK_MAX_PAGES = 5;

export type PriceBookRead =
  | { ok: true; items: PriceItemLite[]; truncated: boolean }
  | { ok: false };

export async function fetchActivePriceBook(admin: AdminLike, userId: string): Promise<PriceBookRead> {
  const items: PriceItemLite[] = [];
  for (let page = 0; page < PRICE_BOOK_MAX_PAGES; page++) {
    const from = page * PRICE_BOOK_PAGE_SIZE;
    const { data, error } = await admin.from("price_book_items")
      .select(PRICE_BOOK_COLUMNS)
      .eq("user_id", userId)
      .eq("active", true)
      .order("id", { ascending: true })
      .range(from, from + PRICE_BOOK_PAGE_SIZE - 1);
    if (error) return { ok: false };
    const rows = Array.isArray(data) ? (data as PriceItemLite[]) : [];
    items.push(...rows);
    if (rows.length < PRICE_BOOK_PAGE_SIZE) return { ok: true, items, truncated: false };
  }
  // Every page was full: there may be more rows than we are allowed to read.
  return { ok: true, items, truncated: true };
}

// ---- 2. what is written to price_lookup_log -------------------------------------------------------------------
export interface LoggedItem {
  service_name: string;
  pricing_model: "flat" | "starting_at" | "range" | "hourly";
  price_cents: number;
  price_max_cents: number | null;
}

function asModel(m: string): LoggedItem["pricing_model"] {
  return m === "starting_at" || m === "range" || m === "hourly" ? m : "flat";
}

/**
 * Base book rows first (unchanged from before), then, only when an adjustment changed the spoken amount, the quoted
 * total and the fee that is spoken with it. Deduplicated; every entry is derived from the candidate's own numbers.
 */
export function buildLoggedItems(candidates: readonly PriceCandidate[]): LoggedItem[] {
  const out: LoggedItem[] = [];
  const seen = new Set<string>();
  const push = (it: LoggedItem) => {
    const key = `${it.service_name}|${it.pricing_model}|${it.price_cents}|${it.price_max_cents ?? ""}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push(it);
  };
  for (const c of candidates) {
    push({ service_name: c.serviceName, pricing_model: asModel(c.model), price_cents: c.baseCents, price_max_cents: c.baseMaxCents });
  }
  for (const c of candidates) {
    if (c.adjustments.length === 0) continue;
    push({ service_name: `${c.serviceName} (quoted)`, pricing_model: asModel(c.model), price_cents: c.totalFromCents, price_max_cents: c.totalToCents });
    for (const a of c.adjustments) {
      if (a.kind === "after_hours_fee" && a.cents > 0) {
        push({ service_name: "After-hours fee", pricing_model: "flat", price_cents: a.cents, price_max_cents: null });
      }
    }
  }
  return out;
}

// ---- 3. taxability ----------------------------------------------------------------------------------------------
export interface TaxClassRow { id: string; default_taxable: boolean }
export interface TaxStateRuleRow { tax_class_id: string; state: string; taxable: boolean }

export interface TaxabilityInput {
  classes: readonly TaxClassRow[];
  rules: readonly TaxStateRuleRow[];
  /** tax_settings.collect_in_states; empty/null = the tenant has not said where it collects. */
  collectInStates: readonly string[] | null;
  /** Two-letter US state of the service address, or null when unknown. */
  state: string | null;
}

/** true = say "plus applicable tax"; false = tax-exempt/not collected here; null = unknown (say nothing). */
export function resolveTaxability(input: TaxabilityInput): (item: Pick<PriceItemLite, "tax_class_id">) => boolean | null {
  const classes = new Map(input.classes.map((c) => [c.id, c]));
  const state = input.state && /^[A-Z]{2}$/.test(input.state) ? input.state : null;
  const collect = (input.collectInStates ?? []).filter((s) => /^[A-Z]{2}$/.test(s));

  return (item) => {
    const classId = item.tax_class_id ?? null;
    if (!classId) return null;
    const cls = classes.get(classId);
    if (!cls) return null;

    const stateRules = input.rules.filter((r) => r.tax_class_id === classId);
    let classTaxable: boolean | null;
    if (state) {
      const rule = stateRules.find((r) => r.state === state);
      classTaxable = rule ? rule.taxable : cls.default_taxable;
    } else {
      // Without a state, the class default only counts when no state rule contradicts it.
      classTaxable = stateRules.some((r) => r.taxable !== cls.default_taxable) ? null : cls.default_taxable;
    }
    if (classTaxable === null) return null;
    if (classTaxable === false) return false;

    // Taxable class: the tenant must also collect tax in that state. Unknown state or unknown list = unknown.
    if (collect.length === 0 || !state) return null;
    return collect.includes(state) ? true : false;
  };
}

/** Reads the tenant's tax configuration for the matched items. Any failure resolves to "unknown" for every item. */
export async function loadTaxability(
  admin: AdminLike,
  userId: string,
  items: readonly Pick<PriceItemLite, "tax_class_id">[],
  resolveState: () => Promise<string | null>,
): Promise<(item: Pick<PriceItemLite, "tax_class_id">) => boolean | null> {
  const unknown = () => null;
  const ids = [...new Set(items.map((i) => i.tax_class_id).filter((x): x is string => typeof x === "string" && x.length > 0))];
  if (ids.length === 0) return unknown;
  try {
    const [classes, rules, settings] = await Promise.all([
      admin.from("tax_classes").select("id, default_taxable").eq("user_id", userId).in("id", ids),
      admin.from("tax_class_state_rules").select("tax_class_id, state, taxable").eq("user_id", userId).in("tax_class_id", ids),
      admin.from("tax_settings").select("collect_in_states").eq("user_id", userId).maybeSingle(),
    ]);
    if (classes.error || rules.error || settings.error) {
      console.warn(JSON.stringify({ event: "price_tax_config_unreadable" }));
      return unknown;
    }
    const state = await resolveState();
    return resolveTaxability({
      classes: (classes.data ?? []) as TaxClassRow[],
      rules: (rules.data ?? []) as TaxStateRuleRow[],
      collectInStates: (settings.data?.collect_in_states ?? null) as string[] | null,
      state,
    });
  } catch {
    console.warn(JSON.stringify({ event: "price_tax_config_unreadable" }));
    return unknown;
  }
}
