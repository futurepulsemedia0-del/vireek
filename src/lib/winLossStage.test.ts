import { describe, expect, it } from 'vitest';
import { STAGES, draftFromRecord, emptyDraft, groupSummary, validateDraft, type SummaryRow, type WinLossDraft, type WinLossRecord } from './winLoss';
import { barSentence, buildBars, isKnownStage } from './winLossCharts';

const base = (over: Partial<WinLossDraft> = {}): WinLossDraft => ({
  ...emptyDraft(), dealName: 'Acme HVAC', outcome: 'lost', competitor: 'ServiceTitan', reasons: ['price'], closedOn: '2024-02-10', ...over,
});
const TODAY = '2024-06-30';
const row = (bucket: string, wins: number, losses: number, no_decisions = 0, dimension: SummaryRow['dimension'] = 'reason'): SummaryRow => ({
  dimension, bucket, wins, losses, no_decisions, decided: wins + losses, win_rate_pct: null, won_value_cents: 0, lost_value_cents: 0,
});

describe('stage in the draft', () => {
  it('defaults to unknown and is sent as null', () => {
    const r = validateDraft(base(), TODAY);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.payload.stage).toBeNull();
  });
  it.each(STAGES)('accepts the known stage %s', (s) => {
    const r = validateDraft(base({ stage: s }), TODAY);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.payload.stage).toBe(s);
  });
  it('rejects a malformed stage key', () => {
    for (const bad of ['Proposal', 'contract sent', '1x', 'a', 'x'.repeat(41)]) {
      const r = validateDraft(base({ stage: bad }), TODAY);
      expect(r.ok === false && r.errors.stage).toBe('stageInvalid');
    }
  });
  it('keeps a custom but well-formed key already stored, so editing never drops it', () => {
    const rec: WinLossRecord = {
      id: '1', deal_name: 'A', outcome: 'won', competitor: null, reasons: ['price'], notes: null, closed_on: '2024-01-02',
      deal_value_cents: null, interview_status: 'not_requested', stage: 'legal_review', created_at: '', updated_at: '',
    };
    const d = draftFromRecord(rec);
    expect(d.stage).toBe('legal_review');
    const r = validateDraft(d, TODAY);
    expect(r.ok && r.payload.stage).toBe('legal_review');
  });
  it('treats an older record without a stage as unknown', () => {
    const rec = {
      id: '1', deal_name: 'A', outcome: 'no_decision', competitor: null, reasons: [], notes: null, closed_on: '2024-01-02',
      deal_value_cents: null, interview_status: 'not_requested', created_at: '', updated_at: '',
    } as WinLossRecord;
    expect(draftFromRecord(rec).stage).toBe('');
  });
});

describe('groupSummary with stage', () => {
  it('groups the stage dimension, busiest first', () => {
    const g = groupSummary([row('proposal', 0, 1, 0, 'stage'), row('negotiation', 0, 3, 0, 'stage'), row('overall', 0, 4, 0, 'overall')]);
    expect(g.stage.map((r) => r.bucket)).toEqual(['negotiation', 'proposal']);
  });
});

describe('buildBars', () => {
  const label = (b: string) => b.toUpperCase();
  it('orders reasons by volume and scales against the busiest bucket', () => {
    const bars = buildBars([row('support', 1, 1), row('price', 3, 5, 2)], label);
    expect(bars.map((b) => b.bucket)).toEqual(['price', 'support']);
    expect(bars[0].widthPct).toEqual({ wins: 30, losses: 50, noDecisions: 20 });
    expect(bars[1].widthPct.wins).toBe(10);
    expect(bars[0].label).toBe('PRICE');
  });
  it('segments never exceed the bar width', () => {
    for (const b of buildBars([row('a', 7, 3, 1), row('b', 1, 1, 1), row('c', 2, 0, 0)], label)) {
      const sum = b.widthPct.wins + b.widthPct.losses + b.widthPct.noDecisions;
      expect(sum).toBeLessThanOrEqual(100.3);
    }
  });
  it('orders stages by pipeline, unknown last, custom keys before unknown', () => {
    const bars = buildBars([row('(none)', 0, 1), row('negotiation', 0, 1), row('legal_review', 0, 1), row('qualified', 0, 1)], label, { order: 'pipeline' });
    expect(bars.map((b) => b.bucket)).toEqual(['qualified', 'negotiation', 'legal_review', '(none)']);
  });
  it('drops empty buckets and honours the limit', () => {
    const rows = [row('a', 0, 0), ...Array.from({ length: 20 }, (_, i) => row(`r${i}`, 1, 0))];
    const bars = buildBars(rows, label, { limit: 5 });
    expect(bars).toHaveLength(5);
    expect(bars.some((b) => b.bucket === 'a')).toBe(false);
  });
  it('flags low samples by decided deals', () => {
    const bars = buildBars([row('price', 2, 2), row('support', 4, 4)], label, { minDecided: 5 });
    expect(bars.find((b) => b.bucket === 'price')?.lowSample).toBe(true);
    expect(bars.find((b) => b.bucket === 'support')?.lowSample).toBe(false);
  });
  it('is empty for no rows and never divides by zero', () => {
    expect(buildBars([], label)).toEqual([]);
    expect(buildBars([row('x', 0, 0, 0)], label)).toEqual([]);
  });
  it('writes a colour-free sentence for screen readers', () => {
    const [b] = buildBars([row('price', 3, 5, 1)], label);
    expect(barSentence(b, { won: 'won', lost: 'lost', noDecision: 'no decision' })).toBe('PRICE: 3 won, 5 lost, 1 no decision');
  });
  it('isKnownStage matches the default pipeline keys only', () => {
    expect(isKnownStage('proposal')).toBe(true);
    expect(isKnownStage('legal_review')).toBe(false);
  });
});
