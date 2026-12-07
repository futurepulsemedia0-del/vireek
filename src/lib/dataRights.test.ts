import { describe, it, expect } from 'vitest';
import { dataRightsErrorMessage, flowReasonLabel, parseDataRights, parseSummary, statusLabel, usageSentence, type Programme } from './dataRights';

const payload = {
  account: { account_id: 'a1', email: 'o@x.test', looked_up_id: 'a1' },
  terms: {
    by_document: [{ doc_key: 'terms', latest_published: 3, accepted_version: 2, accepted_at: '2026-01-02T00:00:00Z', up_to_date: false }, { doc_key: 'dpa', latest_published: 1, accepted_version: null, accepted_at: null, up_to_date: false }],
    acceptances: [{ id: 'x1', doc_key: 'terms', version: 2, title: 'Terms', accepted_at: '2026-01-02T00:00:00Z', source: 'signup', accepted_by_email: 'o@x.test', by_owner: true, content_sha256: null }, { id: 'bad' }],
  },
  programmes: [
    { key: 'report_contribution', label: 'Aggregate statistics programme', status: 'revoked', terms_version: 'v1', granted_at: '2026-02-01T00:00:00Z', revoked_at: '2026-03-01T00:00:00Z', used_in_next_build: false,
      events: [{ action: 'revoked', terms_version: null, actor_email: 'o@x.test', at: '2026-03-01T00:00:00Z' }, { action: 'granted', terms_version: 'v1', actor_email: 'o@x.test', at: '2026-02-01T00:00:00Z' }, { action: 'weird', at: 'x' }] },
    { key: 'sde:outcomes', label: 'Service Data Exchange - outcomes', status: 'not_set', used_in_next_build: false, events: [] },
    { key: 'broken', label: 'x', status: 'maybe' },
  ],
  flows: [{ flow_key: 'benchmark_cohorts', description: 'd', sde_domain: 'outcomes', wording_fit: 'exact', permitted: false, reason: 'domain_not_granted' }, { flow_key: 'x', reason: 'unknown' }],
  pending_account_deletion: false,
  generated_at: '2026-12-07T00:00:00Z',
};

describe('parseDataRights', () => {
  it('parses a full payload and drops malformed rows', () => {
    const v = parseDataRights(payload);
    expect(v?.accountId).toBe('a1');
    expect(v?.programmes).toHaveLength(2);
    expect(v?.programmes[0].events).toHaveLength(2);
    expect(v?.acceptances).toHaveLength(1);
    expect(v?.flows).toHaveLength(1);
    expect(v?.byDocument[1].acceptedVersion).toBeNull();
  });
  it('returns null for an unrecognisable payload instead of an empty ledger', () => {
    expect(parseDataRights(null)).toBeNull();
    expect(parseDataRights({ account: {}, terms: {} })).toBeNull();
    expect(parseDataRights([])).toBeNull();
  });
});

describe('usageSentence', () => {
  const base: Programme = { key: 'k', label: 'l', status: 'granted', termsVersion: 'v1', grantedAt: null, revokedAt: null, usedInNextBuild: true, events: [] };
  it('explains each state', () => {
    expect(usageSentence(base)).toBe('Included in the next build.');
    expect(usageSentence({ ...base, status: 'revoked', usedInNextBuild: false })).toContain('not recalculated');
    expect(usageSentence({ ...base, status: 'not_set', usedInNextBuild: false })).toContain('never opted in');
    expect(usageSentence({ ...base, usedInNextBuild: false })).toContain('Opted in but not included');
  });
});

describe('labels, summary, errors', () => {
  it('labels', () => {
    expect(statusLabel('not_set')).toContain('off');
    expect(flowReasonLabel('no_consent_wording_mapped')).toContain('COUNSEL');
  });
  it('summary tolerates missing fields', () => {
    expect(parseSummary({ report_granted: 3, sde_granted: { outcomes: 2 } })?.reportGranted).toBe(3);
    expect(parseSummary({ sde_granted: { outcomes: 2 } })?.sdeGranted.outcomes).toBe(2);
    expect(parseSummary('x')).toBeNull();
  });
  it('errors are safe', () => {
    expect(dataRightsErrorMessage({ message: 'account_required' })).toContain('account id');
    expect(dataRightsErrorMessage({ message: 'relation "x" does not exist' })).toBe('Could not load. Try again.');
  });
});
