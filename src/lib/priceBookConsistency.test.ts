// @vitest-environment node
// Price-book governance: the pricing page, Stripe ids / Payment Links, billed overage and every doc that prints a
// price must agree with supabase/functions/_shared/billing/pricingCatalog.ts, and the recorded version history must be
// intact and current. If this fails: fix the stale copy (or record the change in pricing_changes + the ledger) — do not
// delete the guard. Policy: docs/pricing/price-book.md.
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { PRICING_PLANS, STRIPE_CHECKOUT_LINKS } from './pricing';
import { PURCHASABLE_PLANS, OVERAGE_CENTS_PER_MINUTE, detectPriceDrift } from '../../supabase/functions/_shared/billing/planCatalog';
import {
  buildPriceBookSnapshot, canonicalJson, collectProseDisagreements, collectSurfaceDisagreements, collectTableDisagreements, diffPriceBooks,
  needsNoticeReview, nextHistoryEntry, snapshotHash, stripePriceProblems, verifyHistory, type HistoryFile, type PriceBookSnapshot,
} from '../../supabase/functions/_shared/billing/priceBookSnapshot';

const ROOT = path.resolve(__dirname, '..', '..');
const read = (rel: string) => readFileSync(path.join(ROOT, rel), 'utf8');

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) { if (name !== 'node_modules') walk(full, out); }
    else if (/\.(ts|tsx)$/.test(name)) out.push(full);
  }
  return out;
}

const priceEnv = Object.fromEntries(PURCHASABLE_PLANS.map((p) => [p.id, p.priceEnv]));
const snapshot = buildPriceBookSnapshot({ priceEnv, paymentLinks: STRIPE_CHECKOUT_LINKS as Record<string, Record<'monthly' | 'annual', string>> });

function checkoutEnvMap(): Record<string, string> {
  const src = read('supabase/functions/create-checkout-session/index.ts');
  const block = /PRICE_ENV_BY_PLAN[^=]*=\s*\{([^}]*)\}/.exec(src)?.[1] ?? '';
  return Object.fromEntries([...block.matchAll(/(\w+):\s*"([A-Z0-9_]+)"/g)].map((m) => [m[1]!, m[2]!]));
}
function stripeTokens(): string[] {
  const files = [...walk(path.join(ROOT, 'supabase', 'functions')), ...walk(path.join(ROOT, 'src'))].filter((f) => !/\.test\.tsx?$/.test(f) && !f.endsWith('priceBookConsistency.test.ts'));
  return files.flatMap((f) => [...readFileSync(f, 'utf8').matchAll(/STRIPE_PRICE_[A-Z0-9_]*/g)].map((m) => m[0]));
}
// Disagreements that are real but need an OWNER decision (changing them changes what customers are billed).
// Each entry is listed in the delivery report; delete it when fixed.
const OPEN_DECISIONS: Array<{ match: RegExp; why: string }> = [
  { match: /OVERAGE_CENTS_PER_MINUTE\.(starter|professional|business)/, why: 'planCatalog bills overage at the LEGACY 20/15/12 cents; the page and catalog say 25. Deriving it would also overcharge grandfathered customers. Record a pricing_changes entry (grandfathering rule) first.' },
];
const unresolved = (list: string[]) => list.filter((m) => !OPEN_DECISIONS.some((d) => d.match.test(m)));
const surfaces = () => ({
  snapshot,
  displayPlans: PRICING_PLANS,
  purchasable: PURCHASABLE_PLANS as unknown as Array<{ id: string; priceEnv: string; minutesIncluded: number; monthlyPriceCents?: number }>,
  overageCentsByPlan: OVERAGE_CENTS_PER_MINUTE as Record<string, number>,
  checkoutEnvByPlan: checkoutEnvMap(),
  stripeEnvTokensInCode: stripeTokens(),
  environmentDoc: read('ENVIRONMENT.md'),
});

describe('pricing page, Stripe ids and billing agree with the catalog', () => {
  it('seats, locations, Stripe env names, Payment Links and ENVIRONMENT.md match (open decisions excluded)', () => {
    expect(unresolved(collectSurfaceDisagreements(surfaces()))).toEqual([]);
  });
  it('every open decision below still reproduces (an entry that no longer fires must be deleted)', () => {
    const found = collectSurfaceDisagreements(surfaces());
    for (const d of OPEN_DECISIONS) expect(found.some((m) => d.match.test(m))).toBe(true);
  });
  it('detectPriceDrift accepts the catalog price and flags a different one', () => {
    for (const p of snapshot.plans.filter((x) => !x.quoted)) {
      expect(detectPriceDrift(p.id as 'starter', { amountMinor: p.monthlyCents, currency: 'usd', interval: 'month' })).toBeNull();
      expect(detectPriceDrift(p.id as 'starter', { amountMinor: p.monthlyCents + 100, currency: 'usd', interval: 'month' })).not.toBeNull();
    }
  });
  it('every paid CTA resolves to a Payment Link, never to a plan without one', () => {
    for (const p of PRICING_PLANS.filter((x) => x.id !== 'free' && x.id !== 'enterprise')) {
      expect(STRIPE_CHECKOUT_LINKS[p.id]?.monthly).toBeDefined();
      expect(STRIPE_CHECKOUT_LINKS[p.id]?.annual).toBeDefined();
    }
  });
});

describe('docs and public copy agree with the catalog', () => {
  it('llms-full.txt plan table', () => expect(collectTableDisagreements('public/llms-full.txt', read('public/llms-full.txt'), snapshot)).toEqual([]));
  it('release checklist plan table', () => expect(collectTableDisagreements('docs/pricing-overhaul-release-checklist.md', read('docs/pricing-overhaul-release-checklist.md'), snapshot)).toEqual([]));
  it('FAQ sentence and index.html "paid plans from"', () => {
    expect([
      ...collectProseDisagreements('src/components/sections/FAQ.tsx', read('src/components/sections/FAQ.tsx'), snapshot),
      ...collectProseDisagreements('index.html', read('index.html'), snapshot),
    ]).toEqual([]);
  });
});

describe('the detector itself works', () => {
  const mutate = (fn: (s: PriceBookSnapshot) => void): PriceBookSnapshot => { const c = JSON.parse(JSON.stringify(snapshot)) as PriceBookSnapshot; fn(c); return c; };
  it('flags a wrong seat count, a duplicated Payment Link, a typo env and a stale doc table', () => {
    expect(collectSurfaceDisagreements({ ...surfaces(), snapshot: mutate((s) => { s.plans[0]!.seats = 3; }) }).join('\n')).toMatch(/starter seats/);
    expect(collectSurfaceDisagreements({ ...surfaces(), snapshot: mutate((s) => { s.stripe.paymentLinks.business!.annual = s.stripe.paymentLinks.starter!.annual; }) }).join('\n')).toMatch(/duplicates/);
    expect(collectSurfaceDisagreements({ ...surfaces(), stripeEnvTokensInCode: ['STRIPE_PRICE_STARTR'] }).join('\n')).toMatch(/unknown Stripe price env/);
    expect(collectTableDisagreements('x', '| Plan | Monthly |\n| --- | --- |\n| Starter | $79 |', snapshot).join('\n')).toMatch(/starter monthly/);
    expect(collectTableDisagreements('x', 'no table here', snapshot)).toHaveLength(1);
  });
});

describe('version history', () => {
  const history = JSON.parse(read('docs/pricing/price-book-history.json')) as HistoryFile;
  const approved = new Set<string>((JSON.parse(read('docs/pricing/pricing-changes.json')) as { entries: Array<{ change_ref: string }> }).entries.map((e) => e.change_ref));

  it('is intact: consecutive versions, hash chain, every version tied to an approval record', async () => {
    expect(await verifyHistory(history, approved)).toEqual([]);
  });
  it('the latest recorded version equals the current catalog (a price edit without a new version fails here)', async () => {
    const latest = history.versions.at(-1)!;
    expect(canonicalJson(latest.snapshot)).toBe(canonicalJson(snapshot));
    expect(latest.snapshot_sha256).toBe(await snapshotHash(snapshot));
  });
  it('detects tampering, a broken chain and a missing approval', async () => {
    const edited = JSON.parse(JSON.stringify(history)) as HistoryFile;
    edited.versions[0]!.snapshot.plans[0]!.monthlyCents = 1;
    expect((await verifyHistory(edited, approved)).join('\n')).toMatch(/snapshot_sha256 does not match/);
    expect((await verifyHistory(history, new Set())).join('\n')).toMatch(/no approval record/);
    const next = await nextHistoryEntry(history.versions.at(-1)!, 'PC-2030-0001', 'Test change for the chain check.', snapshot);
    expect(await verifyHistory({ ...history, versions: [...history.versions, { ...next, prev_hash: '1'.repeat(64) }] }, new Set([...approved, 'PC-2030-0001']))).not.toEqual([]);
    expect(await verifyHistory({ ...history, versions: [...history.versions, next] }, new Set([...approved, 'PC-2030-0001']))).toEqual([]);
  });
});

describe('diff view logic', () => {
  const bump = (fn: (s: PriceBookSnapshot) => void): PriceBookSnapshot => { const c = JSON.parse(JSON.stringify(snapshot)) as PriceBookSnapshot; fn(c); return c; };
  it('returns nothing for identical snapshots and lists everything against null', () => {
    expect(diffPriceBooks(snapshot, snapshot)).toEqual([]);
    expect(diffPriceBooks(null, snapshot).every((c) => c.kind === 'added')).toBe(true);
  });
  it('classifies price increases, allowance reductions and Stripe/trial changes', () => {
    const d = diffPriceBooks(snapshot, bump((s) => { s.plans[0]!.monthlyCents += 100; s.plans[1]!.minutesIncluded -= 50; s.plans[2]!.overageCentsPerMin -= 5; s.trial.minutes += 10; s.stripe.priceEnv.starter = 'STRIPE_PRICE_X'; }));
    const by = Object.fromEntries(d.map((c) => [c.path, c.impact]));
    expect(by['plans.starter.monthlyCents']).toBe('price_increase');
    expect(by['plans.professional.minutesIncluded']).toBe('allowance_reduction');
    expect(by['plans.business.overageCentsPerMin']).toBe('price_decrease');
    expect(by['trial.minutes']).toBe('trial');
    expect(by['stripe.priceEnv.starter']).toBe('stripe');
  });
  it('asks for notice review only when customers pay more or get less', () => {
    expect(needsNoticeReview(diffPriceBooks(snapshot, bump((s) => { s.plans[0]!.monthlyCents -= 100; })))).toBe(false);
    expect(needsNoticeReview(diffPriceBooks(snapshot, bump((s) => { s.plans[0]!.monthlyCents += 100; })))).toBe(true);
    expect(needsNoticeReview(diffPriceBooks(snapshot, bump((s) => { s.plans[2]!.seats = 10; })))).toBe(true);
  });
  it('marks added and removed plans', () => {
    const d = diffPriceBooks(snapshot, bump((s) => { s.plans.pop(); }));
    expect(d.some((c) => c.impact === 'plan_removed')).toBe(true);
  });
});

describe('live Stripe comparison (pure part)', () => {
  const plan = snapshot.plans[0]!;
  it('passes for a matching price and reports amount, interval, currency and archived problems', () => {
    expect(stripePriceProblems(plan, 'monthly', { unit_amount: plan.monthlyCents, currency: 'usd', recurring: { interval: 'month' }, active: true })).toEqual([]);
    expect(stripePriceProblems(plan, 'annual', { unit_amount: plan.annualCents, currency: 'usd', recurring: { interval: 'year' }, active: true })).toEqual([]);
    expect(stripePriceProblems(plan, 'monthly', { unit_amount: 7900, currency: 'eur', recurring: { interval: 'year' }, active: false })).toHaveLength(4);
  });
});
