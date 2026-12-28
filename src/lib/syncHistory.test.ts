import { describe, expect, it } from 'vitest';
import { summarizeRuns } from './syncHistory';

const now = Date.parse('2026-12-27T12:00:00Z');

describe('summarizeRuns', () => {
  it('is on time within 24 hours and late after', () => {
    expect(summarizeRuns([], '2026-12-27T00:00:00Z', now).late).toBe(false);
    expect(summarizeRuns([], '2026-12-26T11:00:00Z', now).late).toBe(true);
    expect(summarizeRuns([], null, now).late).toBe(true);
  });
  it('counts failed runs only', () => {
    expect(summarizeRuns([{ status: 'failed' }, { status: 'partial' }, { status: 'success' }], null, now)).toMatchObject({ failed: 1, total: 3 });
  });
});
