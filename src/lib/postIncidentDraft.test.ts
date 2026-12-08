import { describe, expect, it } from 'vitest';
import { publicSafetyProblem, publishProblems, saveProblems, type PostIncidentDraft } from './postIncidentDraft';

const good: PostIncidentDraft = {
  summary: 'A routing change slowed call answering for about forty minutes.',
  rootCause: 'The setting was changed without a staged rollout.',
  customerImpact: 'Some callers waited longer.',
  followUps: '',
};
const resolvedMinor = { status: 'resolved', impact: 'minor' };

describe('post-incident draft rules (mirror of the database checks)', () => {
  it('accepts a complete, clean draft', () => {
    expect(saveProblems(good)).toEqual([]);
    expect(publishProblems(good, resolvedMinor, true)).toEqual([]);
  });
  it('needs a summary to save, and more to publish', () => {
    expect(saveProblems({ ...good, summary: '  ' })).toContain('Write a summary first.');
    expect(publishProblems({ ...good, summary: 'Too short' }, resolvedMinor, false)).toContain('Summary needs at least 20 characters.');
    expect(publishProblems({ ...good, rootCause: '' }, resolvedMinor, false)).toContain('Root cause needs at least 20 characters.');
  });
  it.each([
    ['jane@example.com', 'email'],
    ['3f0a6a52-6c0e-4c53-9a4d-0b8f0c6c1d11', 'internal id'],
    ['+1 (555) 123-4567', 'long number'],
    ['https://example.com', 'link'],
    ['www.example.com', 'link'],
  ])('refuses %s in public text', (text, what) => {
    expect(publicSafetyProblem(`see ${text} please`)).toContain(what);
    expect(publishProblems({ ...good, followUps: text }, resolvedMinor, false).join(' ')).toContain(what);
  });
  it('allows ordinary numbers', () => {
    expect(publicSafetyProblem('It took 40 minutes and 3 retries in 2026')).toBeNull();
  });
  it('blocks publishing an unresolved incident, and a major one by its last editor', () => {
    expect(publishProblems(good, { status: 'monitoring', impact: 'minor' }, false)).toContain('The incident must be resolved first.');
    expect(publishProblems(good, { status: 'resolved', impact: 'major' }, true).join(' ')).toContain('someone other than its last editor');
    expect(publishProblems(good, { status: 'resolved', impact: 'major' }, false)).toEqual([]);
  });
});
