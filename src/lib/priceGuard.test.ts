import { describe, expect, it, vi } from 'vitest';
import { extractAmounts, findUngroundedQuotes } from '../../supabase/functions/_shared/price-guard/engine';
import { runPriceGuard } from '../../supabase/functions/_shared/price-guard/runtime';
import { verifyPriceAccuracy } from '../../supabase/functions/_shared/ai-core/priceEnforcement';

const flat = { service_name: 's', pricing_model: 'flat' as const, price_cents: 8900, price_max_cents: null };
const cents = (t: string) => extractAmounts(t).map((a) => a.cents);

describe('price guard engine', () => {
  it('reads digits, grouped digits and English words', () => {
    expect(cents('It is $1500, or 1,500 dollars, or eighty-nine dollars.')).toEqual([150000, 150000, 8900]);
    expect(cents('$89 dollars')).toEqual([8900]);
    expect(cents('We open at 9 and have two technicians.')).toEqual([]);
  });
  it('rejects rounding but accepts exact, range and fee amounts', () => {
    expect(findUngroundedQuotes('It is $94.', [flat], []).map((a) => a.cents)).toEqual([9400]);
    expect(findUngroundedQuotes('It is $89 plus a $50 fee.', [flat], [5000])).toEqual([]);
    expect(findUngroundedQuotes('Around $150.', [{ pricing_model: 'range', price_cents: 10000, price_max_cents: 20000 }], [])).toEqual([]);
    expect(findUngroundedQuotes('Your balance is $312.', [flat], [])).toEqual([]);
  });
  it('post-call verifier no longer misreads or over-tolerates', () => {
    const status = (t: string, price: number) =>
      verifyPriceAccuracy(t, [{ ...flat, price_cents: price }], []).price_accuracy_status;
    expect(status('AI: It is $1500.', 150000)).toBe('unverified');
    expect(status('AI: It is $94.', 8900)).toBe('mismatch');
  });
});

function fakeAdmin(mode: string, opts: { dupe?: boolean; bookError?: boolean } = {}) {
  const updates: unknown[] = [];
  const rows: Record<string, unknown> = {
    price_guard_settings: { mode, correction_message: null },
    price_book_items: [flat],
    price_lookup_log: [],
    membership_plans: [],
  };
  const from = (table: string) => {
    let op = 'select';
    const result = () => {
      if (table === 'price_book_items' && opts.bookError) return { data: null, error: { message: 'down' } };
      if (op === 'insert') return opts.dupe ? { data: null, error: { code: '23505' } } : { data: { id: 'e1' }, error: null };
      return { data: rows[table], error: null, count: 0 };
    };
    const q: Record<string, unknown> = {
      select: () => q, eq: () => q, in: () => q,
      insert: () => { op = 'insert'; return q; },
      update: (v: unknown) => { updates.push(v); return q; },
      maybeSingle: () => Promise.resolve(result()),
      then: (ok: (v: unknown) => unknown) => Promise.resolve(result()).then(ok),
    };
    return q;
  };
  return { from, updates };
}

describe('price guard runtime', () => {
  const msg = (controlUrl: string) => ({
    type: 'transcript', role: 'assistant', transcriptType: 'final', transcript: 'It is $94.',
    call: { id: 'c1', monitor: { controlUrl } },
  });
  const run = async (mode: string, url = 'https://x.vapi.ai/c1/control', opts = {}) => {
    const admin = fakeAdmin(mode, opts);
    const fetch = vi.fn(async () => new Response('{}'));
    await runPriceGuard(admin, msg(url), 'r', async () => ({ userId: 'u' }), { getEnv: () => undefined, fetch });
    return { admin, fetch };
  };
  it('enforce sends one correction with no figure in it', async () => {
    const { admin, fetch } = await run('enforce');
    expect(fetch).toHaveBeenCalledTimes(1);
    const body = JSON.parse(String((fetch.mock.calls[0] as unknown as [string, RequestInit])[1].body));
    expect(body.type).toBe('say');
    expect(body.content).not.toMatch(/\d|\$/);
    expect(admin.updates).toEqual([{ outcome: 'corrected' }]);
  });
  it('stays silent in shadow, off, replay and data errors', async () => {
    for (const r of [await run('shadow'), await run('off'), await run('enforce', undefined, { dupe: true }), await run('enforce', undefined, { bookError: true })]) {
      expect(r.fetch).not.toHaveBeenCalled();
    }
  });
  it('refuses a non-Vapi control URL', async () => {
    const { fetch, admin } = await run('enforce', 'https://evil.example/control');
    expect(fetch).not.toHaveBeenCalled();
    expect(admin.updates).toEqual([{ outcome: 'failed' }]);
  });
});
