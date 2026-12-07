import { describe, expect, it } from 'vitest';
import {
  DECISION_STATUSES, LIMITS, draftFromEntry, emptyDraft, hasErrors, isRealDate, isReversalDue, isValidAdrPath, matchesQuery,
  sortVersionsDesc, toPayload, validateDraft, type DecisionDraft, type DecisionEntry,
} from './decisionLog';

const good = (o: Partial<DecisionDraft> = {}): DecisionDraft => ({
  ...emptyDraft('2026-05-01'), title: 'Use RLS', context: 'Why', decision: 'We will use RLS.', decider: 'OWNER_PLATFORM', ...o,
});

const entry = (o: Partial<DecisionEntry> = {}): DecisionEntry => ({
  id: 'e1', decision_id: 'd1', version: 1, title: 'T', context: 'C', decision: 'D', alternatives: null, decider: 'X', decided_on: '2026-05-01',
  status: 'accepted', reversal_date: null, adr_path: null, change_note: null, created_by: null, created_at: '2026-05-01T10:00:00Z', ...o,
});

describe('isValidAdrPath', () => {
  it('accepts flat markdown files in docs/adr', () => {
    expect(isValidAdrPath('docs/adr/0003-decision-log-requires-evidence-links.md')).toBe(true);
    expect(isValidAdrPath('docs/adr/org-scaling.md')).toBe(true);
  });
  it('rejects traversal, nesting, other extensions and other folders', () => {
    for (const p of ['../etc/passwd.md', 'docs/adr/../secret.md', 'docs/adr/sub/x.md', 'docs/adr/x.txt', 'docs/other/x.md', '/docs/adr/x.md', 'docs/adr/.md', 'docs/adr/-x.md', 'docs/adr/x.md ', '']) {
      expect(isValidAdrPath(p), p).toBe(false);
    }
  });
  it('rejects paths over the length limit', () => {
    expect(isValidAdrPath(`docs/adr/${'a'.repeat(LIMITS.adrPath)}.md`)).toBe(false);
  });
});

describe('isRealDate', () => {
  it('accepts real dates and rejects impossible or malformed ones', () => {
    expect(isRealDate('2026-02-28')).toBe(true);
    expect(isRealDate('2028-02-29')).toBe(true);
    expect(isRealDate('2026-02-30')).toBe(false);
    expect(isRealDate('2026-13-01')).toBe(false);
    expect(isRealDate('26-01-01')).toBe(false);
    expect(isRealDate('')).toBe(false);
  });
});

describe('validateDraft', () => {
  it('accepts a complete draft', () => {
    expect(hasErrors(validateDraft(good()))).toBe(false);
  });
  it('requires title, context, decision and decider', () => {
    const e = validateDraft(good({ title: '  ', context: '', decision: '', decider: ' ' }));
    expect(e).toMatchObject({ title: 'required', context: 'required', decision: 'required', decider: 'required' });
  });
  it('enforces length limits', () => {
    expect(validateDraft(good({ title: 'x'.repeat(LIMITS.title + 1) })).title).toBe('too_long');
    expect(validateDraft(good({ alternatives: 'x'.repeat(LIMITS.alternatives + 1) })).alternatives).toBe('too_long');
    expect(validateDraft(good({ changeNote: 'x'.repeat(LIMITS.changeNote + 1) })).changeNote).toBe('too_long');
  });
  it('checks dates', () => {
    expect(validateDraft(good({ decidedOn: '2026-02-30' })).decidedOn).toBe('invalid');
    expect(validateDraft(good({ decidedOn: '2019-12-31' })).decidedOn).toBe('before_min');
    expect(validateDraft(good({ reversalDate: 'soon' })).reversalDate).toBe('invalid');
  });
  it('requires a reversal date when the status is reversed', () => {
    expect(validateDraft(good({ status: 'reversed' })).reversalDate).toBe('reversal_required');
    expect(hasErrors(validateDraft(good({ status: 'reversed', reversalDate: '2026-06-01' })))).toBe(false);
  });
  it('rejects a bad ADR path but allows an empty one', () => {
    expect(validateDraft(good({ adrPath: '../x.md' })).adrPath).toBe('invalid');
    expect(hasErrors(validateDraft(good({ adrPath: '' })))).toBe(false);
  });
  it('rejects a status outside the vocabulary', () => {
    expect(validateDraft(good({ status: 'maybe' as never })).status).toBe('invalid');
  });
});

describe('toPayload / draftFromEntry', () => {
  it('trims text and turns blanks into null', () => {
    const p = toPayload(good({ title: '  Use RLS ', alternatives: '  ', reversalDate: '', adrPath: ' ', changeNote: '' }));
    expect(p).toMatchObject({ title: 'Use RLS', alternatives: null, reversal_date: null, adr_path: null, change_note: null });
  });
  it('prefills a new version from the latest one and clears the change note', () => {
    const d = draftFromEntry(entry({ alternatives: 'A or B', adr_path: 'docs/adr/x.md', change_note: 'old note' }));
    expect(d).toMatchObject({ title: 'T', alternatives: 'A or B', adrPath: 'docs/adr/x.md', changeNote: '' });
  });
  it('payload never carries server-owned fields', () => {
    const keys = Object.keys(toPayload(good()));
    for (const k of ['id', 'decision_id', 'version', 'created_by', 'created_at']) expect(keys).not.toContain(k);
  });
});

describe('isReversalDue', () => {
  it('is due on and after the date for open decisions', () => {
    expect(isReversalDue({ status: 'accepted', reversal_date: '2026-05-01' }, '2026-05-01')).toBe(true);
    expect(isReversalDue({ status: 'proposed', reversal_date: '2026-04-30' }, '2026-05-01')).toBe(true);
    expect(isReversalDue({ status: 'accepted', reversal_date: '2026-05-02' }, '2026-05-01')).toBe(false);
  });
  it('is never due without a date or once the decision is closed', () => {
    expect(isReversalDue({ status: 'accepted', reversal_date: null }, '2026-05-01')).toBe(false);
    for (const s of ['reversed', 'rejected', 'superseded'] as const) expect(isReversalDue({ status: s, reversal_date: '2026-01-01' }, '2026-05-01')).toBe(false);
  });
});

describe('sortVersionsDesc / matchesQuery', () => {
  it('sorts newest version first without mutating the input', () => {
    const input = [entry({ version: 1 }), entry({ version: 3 }), entry({ version: 2 })];
    expect(sortVersionsDesc(input).map((e) => e.version)).toEqual([3, 2, 1]);
    expect(input.map((e) => e.version)).toEqual([1, 3, 2]);
  });
  it('matches title, decider and ADR path case-insensitively', () => {
    const e = entry({ title: 'Use RLS', decider: 'OWNER_PLATFORM', adr_path: 'docs/adr/0003-x.md' });
    expect(matchesQuery(e, 'rls')).toBe(true);
    expect(matchesQuery(e, 'owner_plat')).toBe(true);
    expect(matchesQuery(e, '0003')).toBe(true);
    expect(matchesQuery(e, 'nothing')).toBe(false);
    expect(matchesQuery(e, '  ')).toBe(true);
  });
});

it('keeps the status vocabulary the database accepts', () => {
  expect([...DECISION_STATUSES]).toEqual(['proposed', 'accepted', 'rejected', 'superseded', 'deprecated', 'reversed']);
});
