import { describe, expect, it } from 'vitest';
import { CHANGELOG_RELEASES } from '@/lib/changelog';
import { DETAILS } from './details';

describe('changelog details', () => {
  it('only uses titles that exist in the changelog', () => {
    const titles = new Set(CHANGELOG_RELEASES.flatMap((r) => r.entries.map((e) => e.title)));
    expect(Object.keys(DETAILS).filter((key) => !titles.has(key))).toEqual([]);
  });
});
