import { describe, expect, it } from 'vitest';
import { rankAttention, type LiveLite } from './todayHome.logic';

const now = new Date('2026-12-10T12:00:00Z');
const live = (o: Partial<LiveLite>): LiveLite => ({
  id: 'l1', vapi_call_id: 'v1', status: 'in_progress', caller_name: 'Ann', wants_human: false,
  handoff_status: 'none', updated_at: '2026-12-10T11:30:00Z', ...o,
});
const run = (l: LiveLite) =>
  rankAttention({ calls: [], live: [l], events: [], practiceCallIds: new Set(), now, formatMoney: (c: number) => String(c) });

describe('rankAttention: tool-requested human transfer', () => {
  it('surfaces a call whose only signal is human_transfer_requested', () => {
    const { items } = run(live({ human_transfer_requested: true }));
    expect(items.map((i) => i.kind)).toEqual(['wants_human']);
  });
  it('still surfaces wants_human, and ignores calls with neither flag', () => {
    expect(run(live({ wants_human: true })).items).toHaveLength(1);
    expect(run(live({})).items).toHaveLength(0);
  });
  it('does not surface it once the hand-off has progressed', () => {
    expect(run(live({ human_transfer_requested: true, handoff_status: 'accepted' })).items).toHaveLength(0);
  });
});
