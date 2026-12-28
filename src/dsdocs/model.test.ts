// @vitest-environment node
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BRAND_COLORS } from '@/styles/tokens.generated';
import { build } from '../../scripts/dsdocs/build-inventory.mjs';
import { ANTI, DECISIONS, MOTION, PATTERNS, RISKS, STATES } from './content';
import { contrastRows, windowRows } from './model';
import { tripletToHex } from './palette';

describe('design-system docs', () => {
  it.each(['light', 'dark'] as const)('token pairs meet WCAG contrast (%s)', (theme) => {
    expect(contrastRows(BRAND_COLORS[theme]).filter((r) => !r.ok)).toEqual([]);
  });

  it('every pattern points at a real file', () => {
    const missing = PATTERNS.flatMap(([, files]) => files).filter((f) => !existsSync(`src/${f}.tsx`));
    expect(missing).toEqual([]);
  });

  it('committed inventory matches the source tree', () => {
    expect(JSON.parse(readFileSync('src/dsdocs/inventory.generated.json', 'utf8'))).toEqual(build());
  });

  it('matches the original structure counts', () => {
    expect([PATTERNS.length >= 18, STATES.length, ANTI.length, RISKS.length, DECISIONS.length, MOTION.length]).toEqual([true, 20, 24, 10, 10, 6]);
  });

  it('every bilingual row has both languages', () => {
    const cells = [...STATES.flat(), ...ANTI.map((a) => a.name)];
    expect(cells.filter(([en, fa]) => !en || !fa)).toEqual([]);
  });

  it('converts CSS colour triplets and rejects anything else', () => {
    expect(tripletToHex(' 29 116 143 ')).toBe('#1d748f');
    expect([tripletToHex(''), tripletToHex('0 0 0 / .5'), tripletToHex('300 0 0')]).toEqual([null, null, null]);
  });

  it('windows a long list without leaving range', () => {
    expect(windowRows(5000, 0, 40, 320)).toEqual([0, 12]);
    expect(windowRows(5000, 40_000, 40, 320)).toEqual([996, 1012]);
    expect(windowRows(3, 9999, 40, 320)).toEqual([3, 3]);
  });
});
