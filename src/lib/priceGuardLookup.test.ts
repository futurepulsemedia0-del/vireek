import { describe, expect, it } from 'vitest';
import { lookupPriceDeterministic } from '../../supabase/functions/_shared/vertical-ai/runtime';

const item = { id: '1', service_name: 'Tune-up', category: null, pricing_model: 'flat', price_cents: 8900, price_max_cents: null, unit_label: null, keywords: [] };

function admin() {
  const logged: { matched_items: { price_cents: number }[] }[] = [];
  return {
    logged,
    from: (table: string) => ({
      select: () => ({ eq: () => ({ eq: async () => ({ data: [item], error: null }) }) }),
      insert: async (row: { matched_items: { price_cents: number }[] }) => { if (table === 'price_lookup_log') logged.push(row); return { error: null }; },
    }),
  };
}
const base = { query: 'tune-up', userId: 'u', vapiCallId: 'c', afterHours: true, emergency: false, afterHoursFee: 50 };

describe('lookup_price grounding log', () => {
  it('logs the base price and the after-hours total the assistant was told to say', async () => {
    const a = admin();
    await lookupPriceDeterministic(a as never, null, base);
    expect(a.logged[0].matched_items.map((m) => m.price_cents)).toEqual([8900, 13900]);
  });
  it('logs nothing for a quote held for human approval', async () => {
    const a = admin();
    const out = await lookupPriceDeterministic(a as never, null, { ...base, commitGate: async () => 'A manager must approve this price.' });
    expect(out).toContain('manager');
    expect(a.logged).toHaveLength(0);
  });
});
