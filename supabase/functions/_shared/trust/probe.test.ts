// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { buildRemoteEvidence } from './probe.ts';

const good = [
  { id: 'recordings-eu', public: false },
  { id: 'dsar-exports-eu', public: false },
];

describe('buildRemoteEvidence', () => {
  it('reports a healthy plane', () => {
    expect(buildRemoteEvidence('eu', { planeRegion: 'eu', buckets: good })).toEqual({
      reachable: true, plane_region: 'eu', recordings_bucket: true, exports_bucket: true,
    });
  });

  it('does not count a public bucket', () => {
    const ev = buildRemoteEvidence('eu', { planeRegion: 'eu', buckets: [{ id: 'recordings-eu', public: true }, good[1]] });
    expect(ev.recordings_bucket).toBe(false);
    expect(ev.exports_bucket).toBe(true);
  });

  it("does not count another region's bucket", () => {
    const ev = buildRemoteEvidence('eu', { planeRegion: 'eu', buckets: [{ id: 'recordings-us', public: false }, { id: 'dsar-exports-us', public: false }] });
    expect(ev.recordings_bucket).toBe(false);
    expect(ev.exports_bucket).toBe(false);
  });

  it('keeps the plane\'s own region label so a mislabelled plane is caught by the database', () => {
    expect(buildRemoteEvidence('eu', { planeRegion: 'us', buckets: good }).plane_region).toBe('us');
  });

  it('marks an unresolved plane unreachable and carries only a coarse reason', () => {
    const ev = buildRemoteEvidence('uk', { planeRegion: null, buckets: null, failure: 'not_provisioned' });
    expect(ev).toEqual({ reachable: false, plane_region: null, recordings_bucket: false, exports_bucket: false, failure: 'not_provisioned' });
  });

  it('flags an unreadable identity or bucket list instead of guessing', () => {
    expect(buildRemoteEvidence('eu', { planeRegion: 42, buckets: good }).failure).toBe('identity_unreadable');
    expect(buildRemoteEvidence('eu', { planeRegion: '', buckets: good }).failure).toBe('identity_unreadable');
    const ev = buildRemoteEvidence('eu', { planeRegion: 'eu', buckets: null });
    expect(ev.failure).toBe('buckets_unreadable');
    expect(ev.recordings_bucket).toBe(false);
  });

  it('never carries a URL, key or error message', () => {
    const ev = buildRemoteEvidence('eu', { planeRegion: null, buckets: null, failure: 'unreachable' });
    expect(Object.keys(ev).sort()).toEqual(['exports_bucket', 'failure', 'plane_region', 'reachable', 'recordings_bucket']);
  });
});
