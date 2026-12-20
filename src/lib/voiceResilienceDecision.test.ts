import { describe, expect, it } from 'vitest';
import { DECISION_REASONS } from '../../supabase/functions/_shared/voice-resilience/frontDoorDecision';
import { DECISION_REASON_KEY, frontDoorOptInMismatch, reasonKeyFor, type FallbackCall, type OrgSettings } from '@/lib/voiceResilience';

const call = (o: Partial<FallbackCall> = {}): FallbackCall => ({ call_sid: 'CA1', level: 2, outcome: 'voicemail', is_emergency: false, created_at: '2026-11-05T09:00:00Z', ...o });
const org = (front_door_enabled: boolean): OrgSettings => ({ user_id: 'u', forced_level: null, forced_until: null, reduced_assistant_id: null, static_message: null, language: 'en', forward_numbers: [], front_door_enabled, alert_sms: true });

describe('decision reasons', () => {
  it('UI keys cover exactly the reasons the edge function can write', () => {
    expect(Object.keys(DECISION_REASON_KEY).sort()).toEqual([...DECISION_REASONS].sort());
  });
  it('maps known reasons and falls back for unknown, empty and prototype keys', () => {
    expect(reasonKeyFor('engine_no_answer')).toBe('status.reason.engineNoAnswer');
    for (const bad of ['nope', '', null, undefined, 'constructor', '__proto__']) expect(reasonKeyFor(bad)).toBe('status.reason.unknown');
  });
});

describe('frontDoorOptInMismatch', () => {
  it('true only when the setting is off/absent and a recent call was recorded with opt-in false', () => {
    expect(frontDoorOptInMismatch({ org: org(false), recent_fallback_calls: [call({ org_opted_in: false })] })).toBe(true);
    expect(frontDoorOptInMismatch({ org: null, recent_fallback_calls: [call({ org_opted_in: false })] })).toBe(true);
  });
  it('false when the setting is on, when flags are true/null/absent, or there are no calls', () => {
    expect(frontDoorOptInMismatch({ org: org(true), recent_fallback_calls: [call({ org_opted_in: false })] })).toBe(false);
    expect(frontDoorOptInMismatch({ org: org(false), recent_fallback_calls: [call({ org_opted_in: true }), call({ org_opted_in: null }), call()] })).toBe(false);
    expect(frontDoorOptInMismatch({ org: org(false), recent_fallback_calls: [] })).toBe(false);
  });
});
