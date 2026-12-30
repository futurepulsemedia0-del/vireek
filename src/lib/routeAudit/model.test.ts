import { describe, expect, it } from 'vitest';
import { toCsv, verdictOf, type RouteRow } from './model';

const row: RouteRow = { path: '/dashboard/jobs', component: 'Jobs', redirect: false, area: 'jobs', lines: 10, inNav: true, inSearch: false, refs: 0, tested: true, i18n: true };

describe('route audit model', () => {
  it('classifies', () => {
    expect(verdictOf(row)).toBe('core');
    expect(verdictOf({ ...row, tested: false })).toBe('keep');
    expect(verdictOf({ ...row, inNav: false, refs: 1 })).toBe('hidden');
    expect(verdictOf({ ...row, inNav: false })).toBe('review');
    expect(verdictOf({ ...row, redirect: true })).toBe('redirect');
  });
  it('neutralises spreadsheet formulas', () => {
    expect(toCsv([{ ...row, component: '=1+1' }])).toContain('"\'=1+1"');
  });
});
