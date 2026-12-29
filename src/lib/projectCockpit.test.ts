import { describe, expect, it } from 'vitest';
import { closeoutLock, nextAction } from './projectCockpit';

const base = { status: 'active', overdueCents: 0, drafts: 0, progress: 50, billedPercent: 50 };

describe('nextAction', () => {
  it('follows priority', () => {
    expect(nextAction({ ...base, overdueCents: 1, drafts: 1 })).toBe('overdue');
    expect(nextAction({ ...base, drafts: 1, progress: 100 })).toBe('draft');
    expect(nextAction({ ...base, progress: 100 })).toBe('punch');
    expect(nextAction({ ...base, billedPercent: 20 })).toBe('bill');
    expect(nextAction(base)).toBeNull();
    expect(nextAction({ ...base, status: 'cancelled', overdueCents: 1 })).toBeNull();
  });
});

describe('closeoutLock', () => {
  it('enforces punch → signature → invoice', () => {
    expect(closeoutLock('signature', new Set(), 2)).toBe('punch');
    expect(closeoutLock('signature', new Set(), null)).toBe('punch');
    expect(closeoutLock('invoice', new Set(), 0)).toBe('signature');
    expect(closeoutLock('signature', new Set(['signature', 'invoice']), 0)).toBe('invoice');
    expect(closeoutLock('invoice', new Set(['signature']), 0)).toBeNull();
  });
});
