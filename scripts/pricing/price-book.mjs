#!/usr/bin/env node
// scripts/pricing/price-book.mjs  (Node >= 22.6; no install)
//   node scripts/pricing/price-book.mjs snapshot                      print the current snapshot + sha256
//   node scripts/pricing/price-book.mjs entry PC-2026-0002 "summary"  print the NEXT ledger entry to paste into
//                                                                      docs/pricing/price-book-history.json (never writes files)
//   STRIPE_SECRET_KEY=sk_... STRIPE_PRICE_STARTER=price_... node scripts/pricing/price-book.mjs verify-stripe
//                                                                      compares live Stripe prices with the catalog (needs network; read-only GETs)
// Policy: docs/pricing/price-book.md. Approvals live in pricing_changes (docs/pricing/change-control.md).
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
register('data:text/javascript,' + encodeURIComponent(`
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
export async function resolve(spec, ctx, next) {
  if ((spec.startsWith('.') || spec.startsWith('/')) && !/\\.[a-z]+$/i.test(spec) && ctx.parentURL) {
    const base = new URL(spec, ctx.parentURL);
    for (const ext of ['.ts', '/index.ts']) { const u = new URL(base.href + ext); if (existsSync(fileURLToPath(u))) return next(u.href, ctx); }
  }
  return next(spec, ctx);
}`), pathToFileURL(ROOT + '/'));
const imp = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href);
const [book, planCatalog, pricing] = await Promise.all([
  imp('supabase/functions/_shared/billing/priceBookSnapshot.ts'),
  imp('supabase/functions/_shared/billing/planCatalog.ts'),
  imp('src/lib/pricing.ts'),
]);

const priceEnv = Object.fromEntries(planCatalog.PURCHASABLE_PLANS.map((p) => [p.id, p.priceEnv]));
const snapshot = book.buildPriceBookSnapshot({ priceEnv, paymentLinks: pricing.STRIPE_CHECKOUT_LINKS });
const [cmd, ...args] = process.argv.slice(2);

if (cmd === 'snapshot') {
  console.log(JSON.stringify({ snapshot, snapshot_sha256: await book.snapshotHash(snapshot) }, null, 2));
} else if (cmd === 'entry') {
  const [ref, summary] = args;
  if (!/^PC-\d{4}-\d{4}$/.test(ref ?? '') || (summary ?? '').trim().length < 10) { console.error('usage: entry PC-YYYY-NNNN "summary (10+ chars)"'); process.exit(2); }
  const hist = JSON.parse(readFileSync(path.join(ROOT, 'docs/pricing/price-book-history.json'), 'utf8'));
  const prev = hist.versions.at(-1) ?? null;
  if (prev && prev.snapshot_sha256 === (await book.snapshotHash(snapshot))) { console.error('The catalog is identical to the latest recorded version: nothing to record.'); process.exit(1); }
  console.log(JSON.stringify(await book.nextHistoryEntry(prev, ref, summary, snapshot), null, 2));
  console.error('Paste this object at the END of "versions". The change_ref must already exist in docs/pricing/pricing-changes.json (approved).');
} else if (cmd === 'verify-stripe') {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) { console.error('STRIPE_SECRET_KEY is not set (use a restricted read-only key).'); process.exit(2); }
  const problems = [];
  for (const plan of snapshot.plans.filter((p) => !p.quoted)) {
    for (const cycle of ['monthly', 'annual']) {
      const env = cycle === 'annual' ? `${priceEnv[plan.id]}_ANNUAL` : priceEnv[plan.id];
      const id = process.env[env];
      if (!id) { problems.push(`${plan.id} ${cycle}: env ${env} is not set`); continue; }
      const res = await fetch(`https://api.stripe.com/v1/prices/${encodeURIComponent(id)}`, { headers: { Authorization: `Bearer ${key}` } });
      if (!res.ok) { problems.push(`${plan.id} ${cycle}: Stripe returned HTTP ${res.status} for ${env}`); continue; }
      problems.push(...book.stripePriceProblems(plan, cycle, await res.json()));
    }
  }
  console.log(problems.length ? `verify-stripe: FAILED (${problems.length})\n  - ${problems.join('\n  - ')}` : 'verify-stripe: PASSED');
  process.exit(problems.length ? 1 : 0);
} else {
  console.error('commands: snapshot | entry <PC-ref> "<summary>" | verify-stripe');
  process.exit(2);
}
