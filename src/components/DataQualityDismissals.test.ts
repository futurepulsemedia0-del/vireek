import { describe, expect, it, vi } from 'vitest';
import { isDismissed } from './DataQualityDismissals';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ toast: () => {} }) }));

const rows = [{ check_kind: 'missing_phone' as const, reason: 'known', affected_count: 5 }];

describe('isDismissed', () => {
  it('hides while the count has not grown', () => {
    expect(isDismissed({ kind: 'missing_phone', count: 5 }, rows)).toBe(true);
    expect(isDismissed({ kind: 'missing_phone', count: 2 }, rows)).toBe(true);
  });
  it('shows again when more records are affected', () => {
    expect(isDismissed({ kind: 'missing_phone', count: 6 }, rows)).toBe(false);
  });
  it('does not hide other checks', () => {
    expect(isDismissed({ kind: 'missing_email', count: 1 }, rows)).toBe(false);
  });
});
