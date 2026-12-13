import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));

import { createRule, simulateCall, wallClockNow } from './callRouting';
import type { CallRoutingConfig, RoutingContext, RoutingRule, RoutingTarget } from './callRouting';
import { decideRoute } from '../../supabase/functions/_shared/call-routing/engine';

// The live engine (Edge Functions) is a deliberate port of simulateCall. This suite runs the same scenarios through
// both and fails when they disagree, so the preview a manager sees cannot drift from what live calls do.

const WEEKDAY = { open: '08:00', close: '17:00', closed: false };
const ctx: RoutingContext = {
  assistantName: 'Sarah',
  businessHours: { mon: WEEKDAY, tue: WEEKDAY, wed: WEEKDAY, thu: WEEKDAY, fri: WEEKDAY, sat: { closed: true }, sun: { closed: true } },
  holidays: [{ id: 'h1', date: '2026-12-25', label: 'Christmas' }],
  members: [
    { id: 'm_ana', name: 'Ana', phone: '+15125550101', languages: ['Spanish'] },
    { id: 'm_bob', name: 'Bob', phone: '+15125550102', languages: ['English'] },
  ],
};

const T = (kind: RoutingTarget['kind'], extra: Partial<RoutingTarget> = {}): RoutingTarget => ({ kind, ringSeconds: 20, ...extra });
const mk = (kind: RoutingRule['kind'], extra: Partial<RoutingRule>): RoutingRule => ({ ...createRule(kind), enabled: true, ...extra });

const config = (rules: RoutingRule[], fallback: RoutingTarget): CallRoutingConfig => ({
  schemaVersion: 1,
  timezone: 'America/Chicago',
  departments: [{ id: 'd_svc', name: 'Service', memberIds: ['m_ana', 'm_bob'], ringStrategy: 'sequential' }],
  rules,
  fallback,
  voicemail: { greeting: '', transcribe: true },
});

const rulesets: Record<string, CallRoutingConfig> = {
  full: config(
    [
      mk('emergency', { id: 'em', target: T('phone', { phone: '+15125559999' }) }),
      mk('holiday', { id: 'hol', target: T('voicemail') }),
      mk('hours', { id: 'after', hoursState: 'closed', target: T('voicemail') }),
      mk('language', { id: 'es', languages: ['Spanish'], target: T('member', { memberId: 'm_ana' }), overflow: T('voicemail') }),
      mk('department', { id: 'svc', departmentId: 'd_svc', target: T('department', { departmentId: 'd_svc' }) }),
    ],
    T('ai'),
  ),
  languageFirst: config([mk('language', { id: 'es', languages: ['Spanish'], target: T('member', { memberId: 'm_ana' }) })], T('phone', { phone: '+15125550177' })),
  disabledEmergency: config([mk('emergency', { id: 'em', enabled: false, target: T('phone', { phone: '+15125559999' }) })], T('voicemail')),
  openOnly: config([mk('hours', { id: 'open', hoursState: 'open', target: T('member', { memberId: 'm_bob' }) })], T('ai')),
};

const instants = [
  new Date('2026-10-05T15:00:00Z'), // Mon 10:00 Chicago
  new Date('2026-10-06T03:30:00Z'), // Mon 22:30 Chicago
  new Date('2026-10-04T18:00:00Z'), // Sun
  new Date('2026-12-25T18:00:00Z'), // holiday
  new Date('2026-12-26T05:30:00Z'), // 23:30 on the holiday in Chicago, already the 26th in UTC
];

describe('live engine parity with simulateCall', () => {
  for (const [name, cfg] of Object.entries(rulesets)) {
    for (const at of instants) {
      for (const language of ['Spanish', 'English', 'German']) {
        for (const emergency of [false, true]) {
          for (const departmentId of [null, 'd_svc']) {
            it(`${name} @ ${at.toISOString()} ${language} em=${emergency} dept=${departmentId}`, () => {
              const sim = simulateCall(cfg, ctx, { at: wallClockNow(cfg.timezone, at), language, departmentId, emergency, ringOutcome: 'answered' });
              const live = decideRoute(
                cfg as never,
                {
                  businessHours: ctx.businessHours as never,
                  holidayDates: ctx.holidays.map((h) => h.date),
                  members: ctx.members.map((m) => ({ id: m.id, phone: m.phone, languages: m.languages })),
                },
                { now: at, language, emergency, departmentHint: departmentId },
              );
              expect(live.matchedRuleId).toBe(sim.matchedRuleId);
              expect(live.trace.map((t) => t.status)).toEqual(sim.trace.map((t) => t.status));
              const simHuman = sim.finalKind === 'member' || sim.finalKind === 'phone' || sim.finalKind === 'department';
              expect(live.chosen.kind === 'dial').toBe(simHuman);
              if (!simHuman) expect(live.chosen.kind).toBe(sim.finalKind);
            });
          }
        }
      }
    }
  }
});

// Custom after-hours windows and overnight shifts, over many instants and time zones.
const ALL_DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;
const windowed = config(
  [
    mk('emergency', { id: 'em', target: T('phone', { phone: '+15125559999' }) }),
    mk('holiday', { id: 'hol', target: T('voicemail') }),
    mk('hours', { id: 'eve', hoursState: 'closed', window: { days: ['mon', 'tue', 'wed', 'thu'], from: '18:00', to: '22:00' }, target: T('member', { memberId: 'm_ana' }) }),
    mk('hours', { id: 'night', hoursState: 'closed', window: { days: [...ALL_DAYS], from: '22:00', to: '06:00' }, target: T('ai') }),
    mk('hours', { id: 'weekend', hoursState: 'closed', window: { days: ['sat', 'sun'], from: '00:00', to: '24:00' }, target: T('voicemail') }),
    mk('hours', { id: 'lunch', hoursState: 'open', window: { days: ['mon', 'fri'], from: '12:00', to: '13:00' }, target: T('member', { memberId: 'm_bob' }) }),
    mk('hours', { id: 'rest', hoursState: 'closed', target: T('phone', { phone: '+15125550177' }) }),
  ],
  T('ai'),
);
const overnightHours = {
  mon: WEEKDAY, tue: WEEKDAY,
  wed: { open: '18:00', close: '02:00', closed: false },
  thu: { closed: true },
  fri: { open: '09:00', close: '17:00', closed: false },
  sat: { closed: true }, sun: { closed: true },
};

describe('windows and overnight shifts: simulator and live engine agree', () => {
  for (const tz of ['America/Chicago', 'Europe/Berlin', 'Pacific/Auckland', 'Asia/Kolkata']) {
    for (const [label, hours] of [['weekday hours', ctx.businessHours], ['overnight hours', overnightHours]] as const) {
      it(`${tz}, ${label}`, () => {
        const cfg = { ...windowed, timezone: tz };
        const c: RoutingContext = { ...ctx, businessHours: hours };
        let compared = 0;
        for (let minute = 0; minute < 16 * 24 * 60; minute += 31) {
          const now = new Date(Date.UTC(2026, 11, 14, 0, 0) + minute * 60_000);
          for (const emergency of [false, true]) {
            const sim = simulateCall(cfg, c, { at: wallClockNow(tz, now), language: '', departmentId: null, emergency, ringOutcome: 'answered' });
            const live = decideRoute(
              cfg as never,
              { businessHours: hours as never, holidayDates: c.holidays.map((h) => h.date), members: c.members.map((m) => ({ id: m.id, phone: m.phone, languages: m.languages })) },
              { now, language: null, emergency, departmentHint: null },
            );
            expect(live.matchedRuleId, `${now.toISOString()} em=${emergency}`).toBe(sim.matchedRuleId);
            expect(live.trace.map((t) => t.status), `${now.toISOString()} em=${emergency}`).toEqual(sim.trace.map((t) => t.status));
            compared++;
          }
        }
        expect(compared).toBeGreaterThan(1000);
      });
    }
  }
});
