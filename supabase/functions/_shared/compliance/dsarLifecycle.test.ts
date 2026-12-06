// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { buildCorrectionDoneEmail, buildExportReadyEmail, buildRefusalEmail, exportBucketFor, exportObjectPath, planVerifiedRequest } from './dsarLifecycle.ts';

const OWNER = '11111111-1111-4111-8111-111111111111';
const DSAR = '22222222-2222-4222-8222-222222222222';

describe('planVerifiedRequest', () => {
  it('queues an export only for a matched account owner', () => {
    expect(planVerifiedRequest('access', true)).toEqual({ identityAssurance: 'email_code+account_email_match', outcome: 'export_preparing', queueExport: true });
    expect(planVerifiedRequest('access', false)).toEqual({ identityAssurance: 'email_code', outcome: 'queued', queueExport: false });
  });
  it('sends corrections from owners to review and never auto-applies', () => {
    expect(planVerifiedRequest('correct', true)).toMatchObject({ outcome: 'correction_review', queueExport: false });
    expect(planVerifiedRequest('correct', false)).toMatchObject({ outcome: 'queued', identityAssurance: 'email_code' });
  });
  it('leaves delete to the existing flow', () => {
    expect(planVerifiedRequest('delete', true).queueExport).toBe(false);
  });
});

describe('export paths', () => {
  it('is tenant scoped and lower-cased', () => {
    expect(exportObjectPath(OWNER.toUpperCase(), DSAR)).toBe(`${OWNER}/${DSAR}.zip`);
    expect(exportBucketFor('eu')).toBe('dsar-exports-eu');
  });
  it('rejects anything that is not a UUID or a two-letter region', () => {
    expect(() => exportObjectPath('../x', DSAR)).toThrow();
    expect(() => exportObjectPath(OWNER, 'a/b')).toThrow();
    expect(() => exportBucketFor('EU')).toThrow();
    expect(() => exportBucketFor('eu/../us')).toThrow();
  });
});

describe('emails', () => {
  it('export email carries the link, the expiry and escapes the name', () => {
    const m = buildExportReadyEmail({ name: '<b>Jane</b>', reference: 'DSR-1', url: 'https://x.example/d?t=1&u=2', sizeBytes: 3_145_728 });
    expect(m.html).not.toContain('<b>Jane</b>');
    expect(m.html).toContain('&lt;b&gt;Jane');
    expect(m.html).toContain('t=1&amp;u=2');
    expect(m.text).toContain('72 hours');
    expect(m.text).toContain('3 MB');
    expect(m.subject).toContain('DSR-1');
  });
  it('refuses a non-https link', () => {
    expect(() => buildExportReadyEmail({ name: 'a', reference: 'r', url: 'http://x.example', sizeBytes: 1 })).toThrow();
    expect(() => buildExportReadyEmail({ name: 'a', reference: 'r', url: 'javascript:alert(1)', sizeBytes: 1 })).toThrow();
  });
  it('correction email lists fields once and never contains values', () => {
    const m = buildCorrectionDoneEmail({ name: 'Jane', reference: 'DSR-2', fields: ['customers.email', 'customers.email', 'profiles.full_name'] });
    expect(m.text.match(/customers\.email/g)!.length).toBe(1);
    expect(m.html).toContain('profiles.full_name');
  });
  it('refusal email escapes the reason', () => {
    expect(buildRefusalEmail({ name: 'J', reference: 'R', reason: '<script>x</script>' }).html).not.toContain('<script>');
  });
});
