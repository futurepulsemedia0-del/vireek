import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FA } from './trustHubKit';

describe('Trust Hub Persian strings', () => {
  it('covers every literal passed to t()', () => {
    const src = readFileSync('src/pages/TrustHubPage.tsx', 'utf8');
    const used = [...src.matchAll(/\bt\('([^']+)'\)/g)].map((m) => m[1]);
    expect(used.length).toBeGreaterThan(20);
    expect(used.filter((s) => !FA[s])).toEqual([]);
  });
});
