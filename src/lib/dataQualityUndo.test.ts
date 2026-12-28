import { beforeEach, describe, expect, it, vi } from 'vitest';
import { csvCell } from './dataQualityExport';
import { applyBulkWithUndo } from './dataQualityUndo';

const writes: unknown[] = [];
let stillOurs = true;

vi.mock('@/lib/dataQualityApi', () => ({ applyFix: vi.fn(async () => ({ ok: true })) }));
vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: () => ({
      select: () => ({ eq: () => ({ single: async () => ({ data: { phone: null }, error: null }) }) }),
      update: (patch: unknown) => {
        writes.push(patch);
        return { eq: () => ({ eq: () => ({ select: async () => ({ data: stillOurs ? [{ id: 'c' }] : [], error: null }) }) }) };
      },
    }),
  },
}));

const fix = { type: 'backfill_customer' as const, customerId: 'c', patch: { phone: '123' } };

describe('applyBulkWithUndo', () => {
  beforeEach(() => { writes.length = 0; stillOurs = true; });
  it('restores the previous value', async () => {
    const { summary, undo } = await applyBulkWithUndo([fix]);
    expect(summary.applied).toBe(1);
    expect(await undo()).toEqual({ reverted: 1, skipped: 0 });
    expect(writes).toEqual([{ phone: null }]);
  });
  it('reports a field that was edited afterwards as skipped', async () => {
    const { undo } = await applyBulkWithUndo([fix]);
    stillOurs = false;
    expect(await undo()).toEqual({ reverted: 0, skipped: 1 });
  });
});

describe('csvCell', () => {
  it('escapes quotes and formulas', () => {
    expect(csvCell('=1+1')).toBe(`"'=1+1"`);
    expect(csvCell('a"b')).toBe('"a""b"');
  });
});
