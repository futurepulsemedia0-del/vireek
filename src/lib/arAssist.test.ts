import { describe, it, expect } from 'vitest';
import {
  AR_ERROR_MESSAGES, AR_INITIAL, arReducer, cameraSupportProblem, classifyCameraError, deriveSteps, overlayChips,
  stepProgress, stepViews, toggleConfirmed, type ArEvent, type ArState, type ScanLike,
} from './arAssist';

const scan = (over: Partial<ScanLike['fields']> = {}, warranty: ScanLike['warranty']['state'] = 'active'): ScanLike => ({
  fields: {
    plate_found: true, make: 'Acme', model: 'WH-50', serial: 'AB123456', serial_legibility: 'clear',
    manufacture: { date: '2019-03-01', precision: 'month', problem: null }, ...over,
  },
  warranty: { state: warranty },
});
const run = (events: ArEvent[], from: ArState = AR_INITIAL) => events.reduce(arReducer, from);
const status = (s: ScanLike) => Object.fromEntries(deriveSteps(s).map((x) => [x.id, x.status]));

describe('camera support', () => {
  it('flags insecure contexts before anything else', () => {
    expect(cameraSupportProblem({ isSecureContext: false, hasMediaDevices: false })).toBe('insecure_context');
    expect(cameraSupportProblem({ isSecureContext: true, hasMediaDevices: false })).toBe('unsupported');
    expect(cameraSupportProblem({ isSecureContext: true, hasMediaDevices: true })).toBeNull();
  });
  it('classifies getUserMedia errors', () => {
    expect(classifyCameraError('NotAllowedError')).toBe('permission_denied');
    expect(classifyCameraError('SecurityError')).toBe('permission_denied');
    expect(classifyCameraError('NotFoundError')).toBe('no_camera');
    expect(classifyCameraError('OverconstrainedError')).toBe('no_camera');
    expect(classifyCameraError('NotReadableError')).toBe('camera_error');
    expect(classifyCameraError(undefined)).toBe('camera_error');
  });
  it('has a message for every error code', () => {
    for (const c of ['insecure_context', 'unsupported', 'permission_denied', 'no_camera', 'camera_error', 'read_failed'] as const) {
      expect(AR_ERROR_MESSAGES[c].length).toBeGreaterThan(10);
    }
  });
});

describe('deriveSteps', () => {
  it('marks a clean read as all done', () => {
    expect(status(scan())).toEqual({ plate: 'done', brand_model: 'done', serial: 'done', manufacture: 'done', warranty: 'done' });
  });
  it('sends partial reads to review and missing ones to todo', () => {
    const s = status(scan({ model: null, serial: 'AB12', serial_legibility: 'partial', manufacture: { date: '2019-03-01', precision: 'month', problem: 'ambiguous' } }));
    expect(s.brand_model).toBe('review');
    expect(s.serial).toBe('review');
    expect(s.manufacture).toBe('review');
    expect(status(scan({ serial: null, serial_legibility: 'none' })).serial).toBe('todo');
    expect(status(scan({ serial: null, serial_legibility: 'unreadable' })).serial).toBe('review');
  });
  it('does not credit any field when no plate was found', () => {
    const s = status(scan({ plate_found: false }, 'unknown'));
    expect(s).toEqual({ plate: 'todo', brand_model: 'todo', serial: 'todo', manufacture: 'todo', warranty: 'todo' });
  });
  it('leaves warranty open while the state is unknown', () => {
    expect(status(scan({}, 'unknown')).warranty).toBe('todo');
    expect(deriveSteps(scan({}, 'expired')).find((x) => x.id === 'warranty')?.hint).toContain('not confirmed by the manufacturer');
  });
});

describe('confirmation and progress', () => {
  const partial = scan({ serial: 'AB12', serial_legibility: 'partial' });
  const steps = deriveSteps(partial);
  it('only review steps can be toggled', () => {
    expect([...toggleConfirmed(steps, new Set(), 'serial')]).toEqual(['serial']);
    expect([...toggleConfirmed(steps, new Set(['serial']), 'serial')]).toEqual([]);
    expect([...toggleConfirmed(steps, new Set(), 'plate')]).toEqual([]);
    expect([...toggleConfirmed(steps, new Set(), 'nope')]).toEqual([]);
  });
  it('does not mutate the previous set', () => {
    const prev = new Set<string>();
    toggleConfirmed(steps, prev, 'serial');
    expect(prev.size).toBe(0);
  });
  it('counts confirmed review steps as done', () => {
    expect(stepProgress(stepViews(steps, new Set()))).toEqual({ done: 4, total: 5 });
    expect(stepProgress(stepViews(steps, new Set(['serial'])))).toEqual({ done: 5, total: 5 });
  });
  it('ignores confirmations for steps that are not in review', () => {
    expect(stepProgress(stepViews(steps, new Set(['plate', 'zzz'])))).toEqual({ done: 4, total: 5 });
  });
});

describe('overlayChips', () => {
  it('shows only what was read and formats the date by precision', () => {
    const c = overlayChips(scan());
    expect(c.map((x) => [x.id, x.value])).toEqual([['make', 'Acme'], ['model', 'WH-50'], ['serial', 'AB123456'], ['manufactured', '03/2019']]);
    expect(c.every((x) => !x.uncertain)).toBe(true);
  });
  it('marks doubtful serials and dates, and omits missing fields', () => {
    const c = overlayChips(scan({ make: null, model: null, serial_legibility: 'partial', manufacture: { date: '2019-01-01', precision: 'year', problem: 'ambiguous' } }));
    expect(c.map((x) => x.id)).toEqual(['serial', 'manufactured']);
    expect(c.every((x) => x.uncertain)).toBe(true);
    expect(c[1].value).toBe('2019');
    expect(overlayChips(scan({ make: null, model: null, serial: null, manufacture: { date: null, precision: null, problem: null } }))).toEqual([]);
  });
  it('formats day precision', () => {
    expect(overlayChips(scan({ manufacture: { date: '2019-03-07', precision: 'day', problem: null } })).pop()?.value).toBe('07/03/2019');
  });
});

describe('session state machine', () => {
  it('walks the happy path', () => {
    expect(run([{ type: 'START' }]).phase).toBe('requesting');
    expect(run([{ type: 'START' }, { type: 'CAMERA_READY' }]).phase).toBe('live');
    expect(run([{ type: 'START' }, { type: 'CAMERA_READY' }, { type: 'CAPTURE' }]).phase).toBe('reading');
    const r = run([{ type: 'START' }, { type: 'CAMERA_READY' }, { type: 'CAPTURE' }, { type: 'READ_OK', scan: scan() }]);
    expect(r.phase).toBe('result');
  });
  it('handles camera failure and allows a retry', () => {
    const e = run([{ type: 'START' }, { type: 'CAMERA_FAILED', code: 'permission_denied' }]);
    expect(e).toEqual({ phase: 'error', code: 'permission_denied' });
    expect(arReducer(e, { type: 'START' }).phase).toBe('requesting');
  });
  it('returns to live after a failed read or a retake, and clears confirmations', () => {
    const live = run([{ type: 'START' }, { type: 'CAMERA_READY' }]);
    expect(run([{ type: 'CAPTURE' }, { type: 'READ_FAILED' }], live).phase).toBe('live');
    const res = run([{ type: 'CAPTURE' }, { type: 'READ_OK', scan: scan({ serial_legibility: 'partial' }) }, { type: 'TOGGLE_STEP', id: 'serial' }], live);
    expect(res.phase === 'result' && [...res.confirmed]).toEqual(['serial']);
    expect(arReducer(res, { type: 'RETAKE' }).phase).toBe('live');
    const again = run([{ type: 'CAPTURE' }, { type: 'READ_OK', scan: scan() }], live);
    expect(again.phase === 'result' && again.confirmed.size).toBe(0);
  });
  it('STOP resets from every phase and is a no-op when idle', () => {
    for (const evs of [[], [{ type: 'START' }], [{ type: 'START' }, { type: 'CAMERA_READY' }]] as ArEvent[][]) {
      expect(run([...evs, { type: 'STOP' }])).toEqual(AR_INITIAL);
    }
    expect(arReducer(AR_INITIAL, { type: 'STOP' })).toBe(AR_INITIAL);
  });
  it('ignores events that do not fit the phase', () => {
    expect(arReducer(AR_INITIAL, { type: 'CAPTURE' })).toBe(AR_INITIAL);
    expect(arReducer(AR_INITIAL, { type: 'READ_OK', scan: scan() })).toBe(AR_INITIAL);
    const requesting = arReducer(AR_INITIAL, { type: 'START' });
    expect(arReducer(requesting, { type: 'CAPTURE' })).toBe(requesting);
    expect(arReducer(requesting, { type: 'START' })).toBe(requesting);
    const reading = run([{ type: 'START' }, { type: 'CAMERA_READY' }, { type: 'CAPTURE' }]);
    expect(arReducer(reading, { type: 'CAPTURE' })).toBe(reading);
    expect(arReducer(reading, { type: 'RETAKE' })).toBe(reading);
  });
});
