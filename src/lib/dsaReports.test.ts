import { describe, expect, it } from 'vitest';
import { classifyError, contentUrl, hasErrors, identityRequired, parseStaffDetail, parseStaffList, parseSubmitResult, validateDecision, validateReport } from './dsaReports';

const good = { reason: 'fraud_or_scam', explanation: 'This listing asks for a deposit and then disappears.', name: 'Alex Doe', email: 'alex@example.com', bonaFide: true } as const;

describe('validateReport (Art. 16(2))', () => {
  it('accepts a complete notice', () => {
    expect(hasErrors(validateReport({ ...good }))).toBe(false);
  });
  it('requires an explanation of at least 20 characters', () => {
    expect(validateReport({ ...good, explanation: 'too short' }).explanation).toBe('explanation');
  });
  it('requires name, e-mail and the bona fide statement', () => {
    const e = validateReport({ ...good, name: '', email: 'nope', bonaFide: false });
    expect(e.name).toBe('name');
    expect(e.email).toBe('email');
    expect(e.bonaFide).toBe('bonaFide');
  });
  it('makes identity optional only for child sexual abuse material', () => {
    expect(identityRequired('child_sexual_abuse')).toBe(false);
    expect(identityRequired('fraud_or_scam')).toBe(true);
    expect(hasErrors(validateReport({ ...good, reason: 'child_sexual_abuse', name: '', email: '' }))).toBe(false);
    expect(validateReport({ ...good, reason: 'child_sexual_abuse', name: '', email: 'bad' }).email).toBe('email');
  });
  it('rejects a missing or unknown reason', () => {
    expect(validateReport({ ...good, reason: '' }).reason).toBe('reason');
  });
});

describe('contentUrl', () => {
  it('builds a full https URL when the origin is https', () => {
    expect(contentUrl('https://vireek.com', '/talent/jobs/a-b')).toBe('https://vireek.com/talent/jobs/a-b');
  });
  it('falls back to the path for non-https origins (local dev)', () => {
    expect(contentUrl('http://localhost:5173', '/community/t/1')).toBe('/community/t/1');
  });
  it('never lets whitespace through', () => {
    expect(contentUrl('https://vireek.com', '/a b').includes(' ')).toBe(false);
  });
});

describe('classifyError', () => {
  it('maps dsa:* messages and hides everything else', () => {
    expect(classifyError({ message: 'dsa:rate_limited' })).toBe('rate_limited');
    expect(classifyError({ message: 'ERROR: dsa:invalid_target (SQLSTATE 22023)' })).toBe('invalid_target');
    expect(classifyError({ message: 'relation "x" does not exist' })).toBe('generic');
    expect(classifyError(null)).toBe('generic');
    expect(classifyError({ message: 'dsa:made_up' })).toBe('generic');
  });
});

describe('parsers', () => {
  it('accepts only well-formed submit results', () => {
    expect(parseSubmitResult({ reference: 'DSA-ABCDEF123456', received_at: 'x', duplicate: true })?.duplicate).toBe(true);
    expect(parseSubmitResult({ reference: 'bad' })).toBeNull();
    expect(parseSubmitResult(null)).toBeNull();
  });
  it('drops malformed staff rows', () => {
    const rows = parseStaffList([{ id: '1', reference: 'DSA-A', status: 'open' }, { id: '2', status: 'weird' }, null, 'x']);
    expect(rows.length).toBe(1);
    expect(parseStaffDetail({ id: 'x' })).toBeNull();
  });
});

describe('validateDecision', () => {
  it('requires decision, ground, reason and a 10+ character note', () => {
    expect(Object.keys(validateDecision('', '', '', '')).sort()).toEqual(['decision', 'ground', 'note', 'reason']);
    expect(Object.keys(validateDecision('remove', 'terms', 'violates_terms', 'Clear violation of the posting rules.'))).toEqual([]);
    expect(validateDecision('remove', 'terms', 'violates_terms', 'short').note).toBe(true);
  });
});
