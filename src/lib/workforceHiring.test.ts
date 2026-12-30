import { describe, expect, it } from 'vitest';
import { summarizeHiring } from '@/lib/workforceHiring';

const now = new Date('2026-12-29T00:00:00Z');
const app = (status: string, created_at: string, decided_at: string | null = null) => ({ status, created_at, decided_at });

describe('summarizeHiring', () => {
  it('uses the median of hires inside the window', () => {
    const out = summarizeHiring(
      [
        app('hired', '2026-12-01T00:00:00Z', '2026-12-11T00:00:00Z'),
        app('hired', '2026-12-01T00:00:00Z', '2026-12-21T00:00:00Z'),
        app('hired', '2024-01-01T00:00:00Z', '2024-03-01T00:00:00Z'),
        app('interview', '2026-12-20T00:00:00Z'),
        app('rejected', '2026-12-20T00:00:00Z', '2026-12-21T00:00:00Z'),
      ],
      now,
    );
    expect(out.hires).toBe(2);
    expect(out.medianDaysToHire).toBe(15);
    expect(out.open.interview).toBe(1);
  });
  it('reports no median without hires', () => {
    expect(summarizeHiring([], now).medianDaysToHire).toBeNull();
  });
});
