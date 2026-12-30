import { describe, expect, it } from 'vitest';
import en from '../../locales/en/aigov.json';
import fa from '../../locales/fa/aigov.json';
import type { ActionPolicy, AuditEntry, Budget, PendingAction } from './types';
import { actionLabel, toAutonomy, toLevel } from './api.map';
import { approvalRatePct, budgetState, bulkEligible, clampLevel, filterAudit, isExpired, pct, toCsv, whatIf } from './model';

const now = new Date('2026-12-19T16:42:00Z');
const day = (n: number) => new Date(now.getTime() - n * 86_400_000).toISOString();
const e = (id: string, type: AuditEntry['type'], status: AuditEntry['status'], d: number, extra: Partial<AuditEntry> = {}): AuditEntry =>
  ({ id, type, status, decidedBy: 'owner', ruleVersion: 'v1', createdAt: day(d), rejectReason: null, ...extra });
const pol = (maxLevel: ActionPolicy['maxLevel']): ActionPolicy =>
  ({ type: 'sms', label: 'Sms', level: 'ask', maxLevel, enabled: true, cap: 10, capUnit: 'day', limitId: null });
const keys = (o: unknown, p = ''): string[] => typeof o === 'object' && o !== null && !Array.isArray(o)
  ? Object.entries(o).flatMap(([k, v]) => keys(v, `${p}${k}.`)) : [p];
const base = (k: string) => k.replace(/_(one|other)\./, '.').replace(/_(one|other)$/, '');

describe('clampLevel', () => {
  it('never exceeds the tool ceiling', () => {
    expect(clampLevel(pol('ask'), 'auto')).toBe('ask');
    expect(clampLevel(pol('auto'), 'auto')).toBe('auto');
    expect(clampLevel(pol('ask'), 'suggest')).toBe('suggest');
  });
});
describe('budget', () => {
  const b = (a: number, c: number): Budget => ({ actionsUsed: a, actionsCap: 100, centsUsed: c, centsCap: 100_000 });
  it('states at thresholds', () => {
    expect(budgetState(b(79, 0))).toBe('ok');
    expect(budgetState(b(80, 0))).toBe('near');
    expect(budgetState(b(10, 100_000))).toBe('over');
  });
  it('handles zero caps without NaN', () => {
    expect(pct(0, 0)).toBe(0); expect(pct(1, 0)).toBe(100); expect(pct(500, 100)).toBe(100);
  });
});
describe('pending items', () => {
  const a = (rev: boolean, exp: string): PendingAction => ({ id: 'x', type: 'refund', reason: 'r', inputHash: 'h', summary: null, createdAt: day(1), expiresAt: exp, reversible: rev });
  it('expires at the boundary', () => { expect(isExpired(a(true, now.toISOString()), now)).toBe(true); expect(isExpired(a(true, day(-1)), now)).toBe(false); });
  it('bulk excludes irreversible and expired', () => {
    expect(bulkEligible(a(false, day(-1)), now)).toBe(false);
    expect(bulkEligible(a(true, day(1)), now)).toBe(false);
    expect(bulkEligible(a(true, day(-1)), now)).toBe(true);
  });
});
describe('whatIf', () => {
  const entries = [e('1', 'sms', 'executed', 1), e('2', 'sms', 'executed', 6), e('3', 'sms', 'executed', 9), e('4', 'price', 'executed', 1)];
  it('counts only the last 7 days of that type and partitions exactly', () => {
    const r = whatIf(entries, pol('auto'), 'auto', now);
    expect(r).toEqual({ total: 2, auto: 2, queue: 0, suggest: 0 });
    for (const l of ['suggest', 'ask', 'auto'] as const) { const w = whatIf(entries, pol('auto'), l, now); expect(w.auto + w.queue + w.suggest).toBe(w.total); }
  });
  it('capped auto falls back to queue', () => { expect(whatIf(entries, pol('ask'), 'auto', now)).toMatchObject({ auto: 0, queue: 2 }); });
});
describe('audit helpers', () => {
  const entries = [e('A-1', 'sms', 'executed', 2), e('A-2', 'price', 'rejected', 1, { rejectReason: '=HYPERLINK("x")' }), e('B-3', 'sms', 'expired', 3)];
  it('filters and sorts newest first', () => {
    expect(filterAudit(entries, {}).map((x) => x.id)).toEqual(['A-2', 'A-1', 'B-3']);
    expect(filterAudit(entries, { status: 'executed' })).toHaveLength(1);
    expect(filterAudit(entries, { q: ' a-' })).toHaveLength(2);
    expect(filterAudit(entries, { type: 'sms', status: 'rejected' })).toHaveLength(0);
  });
  it('rate is null on empty, not zero', () => { expect(approvalRatePct([])).toBeNull(); expect(approvalRatePct(entries)).toBe(33); });
  it('csv guards formula injection and quotes commas', () => {
    const csv = toCsv([e('A-2', 'price', 'rejected', 1, { rejectReason: '=HYPERLINK("x")' }), e('A-3', 'sms', 'executed', 1, { rejectReason: 'a,b' })]);
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`); expect(csv).toContain('"a,b"');
  });
});
describe('locales', () => {
  it('en and fa have the same keys', () => { expect(keys(fa).map(base).sort()).toEqual(keys(en).map(base).sort()); });
});

describe('mapping', () => {
  it('round-trips autonomy levels', () => { for (const l of ['suggest', 'ask', 'auto'] as const) expect(toLevel(toAutonomy(l))).toBe(l); });
  it('humanises tool slugs', () => { expect(actionLabel('sms.send_message')).toBe('Sms · Send message'); });
});
