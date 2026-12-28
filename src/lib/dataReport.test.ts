import { describe, expect, it, vi } from 'vitest';
import { compareWeek } from '@/components/DataWeeklyReport';
import { toFa } from './systemHealthFa';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));

const snap = (day: string) => ({ day, score: 80, counts: {} });

describe('compareWeek', () => {
  it('picks the newest snapshot at least 7 days older', () => {
    expect(compareWeek([snap('2026-12-26'), snap('2026-12-22'), snap('2026-12-19'), snap('2026-12-01')])?.previous.day).toBe('2026-12-19');
  });
  it('returns null without enough history', () => {
    expect(compareWeek([])).toBeNull();
    expect(compareWeek([snap('2026-12-26'), snap('2026-12-20')])).toBeNull();
  });
});

describe('toFa', () => {
  it('translates patterns and keeps unknown text', () => {
    expect(toFa('2 active voice numbers')).toBe('2 شماره‌ی صوتی فعال');
    expect(toFa('Something new')).toBe('Something new');
  });
});
