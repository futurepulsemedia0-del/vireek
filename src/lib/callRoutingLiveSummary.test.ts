import { describe, expect, it } from 'vitest';
import { parseLiveMode, summarizeDecisions, type DecisionRow } from './callRoutingLiveSummary';

const row = (o: Partial<DecisionRow>): DecisionRow => ({
  id: 'x', vapi_call_id: 'c', mode: 'shadow', config_version: 1, matched_rule_id: null, matched_rule_kind: null, language_key: null,
  chosen_kind: 'dial', applied_source: 'legacy', differs_from_legacy: false, emergency: false, human_requested: false, created_at: '2027-01-01T00:00:00Z', ...o,
});

describe('callRoutingLiveSummary', () => {
  it('parseLiveMode only accepts the three modes and defaults to off', () => {
    expect(parseLiveMode('shadow')).toBe('shadow');
    expect(parseLiveMode('enforce')).toBe('enforce');
    for (const bad of [undefined, null, 5, '', 'ENFORCE', 'on']) expect(parseLiveMode(bad)).toBe('off');
  });
  it('summarizeDecisions counts differences, emergencies and stranded human requests', () => {
    const s = summarizeDecisions([
      row({ differs_from_legacy: true }),
      row({ emergency: true }),
      row({ human_requested: true, chosen_kind: 'voicemail' }),
      row({ human_requested: true, chosen_kind: 'dial' }),
    ]);
    expect(s).toEqual({ total: 4, differs: 1, emergencies: 1, humanRequestedWithoutDial: 1 });
    expect(summarizeDecisions([])).toEqual({ total: 0, differs: 0, emergencies: 0, humanRequestedWithoutDial: 0 });
  });
});
