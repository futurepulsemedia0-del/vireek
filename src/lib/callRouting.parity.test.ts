import { describe, expect, it } from 'vitest';
import {
  createStarterConfig,
  isOpenAt as simulatorIsOpenAt,
  simulateCall,
  type BusinessHours,
  type CallRoutingConfig,
  type RoutingContext,
  type RoutingRule,
  type RoutingTarget,
} from '@/lib/callRouting';
import { decideRouting, isOpenAt as engineIsOpenAt, wallClockAt } from '../../supabase/functions/_shared/call-routing/engine';

/**
 * The dashboard simulator (src/lib/callRouting.ts) and the live engine
 * (supabase/functions/_shared/call-routing/engine.ts) must reach the same decision for the same flow and call.
 * If this file fails, "what the simulation shows" and "what callers experience" have drifted apart.
 * Both implementations treat a member number that is not E.164 as unreachable (a live transfer cannot dial it).
 */
const T = (kind: RoutingTarget['kind'], extra: Partial<RoutingTarget> = {}): RoutingTarget => ({ kind, ringSeconds: 20, ...extra });
const R = (id: string, kind: RoutingRule['kind'], target: RoutingTarget, extra: Partial<RoutingRule> = {}): RoutingRule => ({
  id, kind, name: id, enabled: true, languages: [], departmentId: null, hoursState: 'closed', target, overflow: null, ...extra,
});
const base = (rules: RoutingRule[], over: Partial<CallRoutingConfig> = {}): CallRoutingConfig => ({
  ...createStarterConfig('America/Chicago'),
  rules,
  departments: [{ id: 'd1', name: 'Dispatch', memberIds: ['m3', 'm1', 'm2'], ringStrategy: 'sequential' }, { id: 'd2', name: 'Empty', memberIds: ['m3'], ringStrategy: 'simultaneous' }],
  ...over,
});
const HOURS: BusinessHours = Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri'].map((d) => [d, { open: '08:00', close: '17:30' }]));
const MEMBERS = [
  { id: 'm1', name: 'Maria', phone: '+15125550101', languages: ['Spanish'] },
  { id: 'm2', name: 'Sam', phone: '+15125550102', languages: [] },
  { id: 'm3', name: 'NoPhone', phone: null, languages: [] },
  { id: 'm4', name: 'LocalFormat', phone: '(512) 555-0104', languages: [] },
];
const HOLIDAYS = [{ id: 'h', date: '2026-12-25', label: 'Christmas' }];

const configs: Record<string, CallRoutingConfig> = {
  starter: createStarterConfig('America/Chicago'),
  emergencyToMember: base([R('e', 'emergency', T('member', { memberId: 'm1' }), { overflow: T('phone', { phone: '+15125550123' }) })]),
  emergencyNoPhoneThenOverflow: base([R('e', 'emergency', T('member', { memberId: 'm3' }), { overflow: T('member', { memberId: 'm2' }) })]),
  afterHoursPhone: base([R('a', 'hours', T('phone', { phone: '+15125550123' }), { hoursState: 'closed' })], { fallback: T('member', { memberId: 'm2' }) }),
  openHoursDept: base([R('o', 'hours', T('department', { departmentId: 'd1' }), { hoursState: 'open' })]),
  holidayThenHours: base([R('h', 'holiday', T('ai')), R('a', 'hours', T('voicemail'), { hoursState: 'closed' })], { fallback: T('member', { memberId: 'm1' }) }),
  languageRule: base([R('l', 'language', T('member', { memberId: 'm1' }), { languages: ['Spanish', 'Portuguese'] })]),
  deptRule: base([R('dr', 'department', T('department', { departmentId: 'd1' }), { departmentId: 'd1' }), R('dr2', 'department', T('department', { departmentId: 'd2' }), { departmentId: 'd2' })]),
  disabledFirst: base([R('x', 'emergency', T('member', { memberId: 'm2' }), { enabled: false }), R('e', 'emergency', T('member', { memberId: 'm1' }))]),
  allUnreachable: base([R('e', 'emergency', T('member', { memberId: 'ghost' }))], { fallback: T('member', { memberId: 'm3' }) }),
  nonE164Member: base([R('e', 'emergency', T('member', { memberId: 'm4' }))], { fallback: T('member', { memberId: 'm1' }) }),
  nonE164Dept: base([R('d', 'department', T('department', { departmentId: 'd3' }), { departmentId: 'd3' })], { departments: [{ id: 'd3', name: 'Local', memberIds: ['m4'], ringStrategy: 'sequential' }], fallback: T('ai') }),
  fallbackDeptEmpty: base([], { fallback: T('department', { departmentId: 'd2' }) }),
};

// Instants chosen so UTC and Chicago disagree about the date / hour in several of them.
const INSTANTS = [
  '2026-12-11T14:30:00Z', // Fri 08:30 CST
  '2026-12-11T14:00:00Z', // Fri 08:00 CST (open boundary)
  '2026-12-11T23:29:00Z', // Fri 17:29 CST
  '2026-12-11T23:30:00Z', // Fri 17:30 CST (close boundary)
  '2026-12-12T16:00:00Z', // Sat
  '2026-12-25T03:00:00Z', // 24 Dec evening locally
  '2026-12-25T16:00:00Z', // Christmas, locally
  '2026-03-09T13:30:00Z', // Mon after DST change
];
const CALLS = [
  { language: '', emergency: false, departmentId: null as string | null },
  { language: 'Spanish', emergency: false, departmentId: null },
  { language: 'English', emergency: true, departmentId: null },
  { language: 'Portuguese', emergency: false, departmentId: 'd1' },
  { language: '', emergency: false, departmentId: 'd2' },
  { language: '', emergency: true, departmentId: 'd3' },
];

describe('simulator and live engine agree', () => {
  for (const [name, config] of Object.entries(configs)) {
    it(`${name}`, () => {
      for (const iso of INSTANTS) {
        for (const call of CALLS) {
          const now = new Date(iso);
          const ctx: RoutingContext = { assistantName: 'Sarah', businessHours: HOURS, holidays: HOLIDAYS, members: MEMBERS };
          const sim = simulateCall(config, ctx, { at: wallClockAt(config.timezone, now), language: call.language, departmentId: call.departmentId, emergency: call.emergency, ringOutcome: 'answered' });
          const live = decideRouting(config as never, { businessHours: HOURS, holidays: HOLIDAYS.map((h) => ({ date: h.date, label: h.label })), members: MEMBERS.map((m) => ({ id: m.id, name: m.name, phone: m.phone })) }, { now, ...call });
          const where = `${name} @ ${iso} ${JSON.stringify(call)}`;
          expect(live.matchedRuleId, `matched rule: ${where}`).toBe(sim.matchedRuleId);
          expect(live.finalKind, `final kind: ${where}`).toBe(sim.finalKind);
          expect(live.facts.open, `open: ${where}`).toBe(sim.facts.open);
          expect(live.facts.holiday, `holiday: ${where}`).toBe(sim.facts.holiday);
        }
      }
    });
  }
  it('covered a meaningful number of combinations', () => {
    expect(Object.keys(configs).length * INSTANTS.length * CALLS.length).toBeGreaterThanOrEqual(400);
  });
});

describe('business-hours arithmetic is identical in both implementations', () => {
  const shifts: BusinessHours[] = [
    { mon: { open: '09:00', close: '17:00' } },
    { mon: { open: '18:00', close: '02:00' } },
    { mon: { open: '00:00', close: '24:00' } },
    { mon: { open: '09:00', close: '09:00' } },
    { mon: { closed: true } },
    { mon: { open: 'x', close: '17:00' } },
  ];
  it('grid of times', () => {
    for (const hours of shifts) {
      for (let h = 0; h < 24; h++) {
        for (const m of [0, 1, 30, 59]) {
          const at = { date: '2026-12-14', time: `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}` };
          expect(engineIsOpenAt(hours, at)).toEqual(simulatorIsOpenAt(hours, at));
        }
      }
    }
  });
});
