import { describe, expect, it } from 'vitest';
import { buildSetupSteps, countOpenDays, isSetupFinished, summarizeSetup, type AccountSignals } from './accountHealth';

const empty: AccountSignals = {
  hasBusinessBasics: false, openDays: 0, holidayCount: 0, serviceAreaCount: 0, serviceAreaText: null,
  customerCount: 0, completedImports: 0, brokenConnections: 0, testCallDone: false,
};
const full: AccountSignals = { ...empty, hasBusinessBasics: true, openDays: 5, serviceAreaCount: 1, customerCount: 3, testCallDone: true };
const state = (s: AccountSignals, key: string) => buildSetupSteps(s).find((x) => x.key === key)?.state;

describe('account health rules', () => {
  it('starts with everything to do except connections', () => {
    const sum = summarizeSetup(buildSetupSteps(empty));
    expect(sum.done).toBe(1);
    expect(sum.next?.key).toBe('business');
    expect(sum.minutesLeft).toBe(15);
  });

  it('never treats an unreadable source as done or missing', () => {
    expect(state({ ...empty, openDays: null }, 'hours')).toBe('unknown');
    expect(state({ ...empty, brokenConnections: null }, 'connections')).toBe('unknown');
    expect(state({ ...empty, serviceAreaText: undefined, serviceAreaCount: null }, 'area')).toBe('unknown');
    expect(isSetupFinished(buildSetupSteps({ ...full, testCallDone: null }))).toBe(false);
  });

  it('accepts either source for service area and customers', () => {
    expect(state({ ...empty, serviceAreaText: 'Austin, TX' }, 'area')).toBe('done');
    expect(state({ ...empty, completedImports: 1, customerCount: null }, 'import')).toBe('done');
  });

  it('stays in health mode when a connection breaks after setup', () => {
    expect(isSetupFinished(buildSetupSteps({ ...full, brokenConnections: 2 }))).toBe(true);
  });

  it('counts only days with both times', () => {
    expect(countOpenDays({ mon: { open: '08:00', close: '17:00' }, tue: { open: '', close: '' }, sun: null })).toBe(1);
    expect(countOpenDays(null)).toBe(0);
  });
});
