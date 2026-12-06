// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  REGIONS, REGION_CODES, RegionNotProvisionedError, ResidencyViolationError, assertRegionWriteAllowed,
  isRegionCode, regionLabel, regionWriteDecision, resolveDataPlane, type RegionCode,
} from './regions';

const ROOT = resolve(__dirname, '..', '..', '..');
const migration = readFileSync(resolve(ROOT, 'supabase/migrations/20290312000000_data_residency_uk_au_probe.sql'), 'utf8');
const env = (m: Record<string, string>) => (k: string) => m[k];

describe('uk / au are representable', () => {
  it('exposes all five regions with matching metadata', () => {
    expect([...REGION_CODES].sort()).toEqual(['au', 'ca', 'eu', 'uk', 'us']);
    for (const code of REGION_CODES) {
      expect(REGIONS[code].code).toBe(code);
      expect(REGIONS[code].label.length).toBeGreaterThan(2);
      expect(REGIONS[code].frameworks.length).toBeGreaterThan(0);
    }
    expect(regionLabel('uk')).toBe('United Kingdom');
    expect(regionLabel('au')).toBe('Australia');
    expect(isRegionCode('uk')).toBe(true);
    expect(isRegionCode('UK')).toBe(false);
    expect(isRegionCode('gb')).toBe(false);
  });

  it('keeps the original three first so the picker order does not change', () => {
    expect(REGION_CODES.slice(0, 3)).toEqual(['us', 'eu', 'ca']);
  });

  it('stays in step with the database CHECK lists in the migration', () => {
    const lists = [...migration.matchAll(/\$q\$(?:code|region) IN \(([^)]*)\)\$q\$/g)].map((m) => [...m[1].matchAll(/'([a-z]+)'/g)].map((x) => x[1]));
    expect(lists.length).toBe(3);
    for (const l of lists) expect([...l].sort()).toEqual([...REGION_CODES].sort());
    const scope = /\$q\$scope IN \(([^)]*)\)\$q\$/.exec(migration)?.[1] ?? '';
    expect([...scope.matchAll(/'([a-z]+)'/g)].map((x) => x[1]).sort()).toEqual(['all', ...REGION_CODES].sort());
    const init = /p_region NOT IN \(([^)]*)\)/.exec(migration)?.[1] ?? '';
    expect([...init.matchAll(/'([a-z]+)'/g)].map((x) => x[1]).sort()).toEqual([...REGION_CODES].sort());
  });
});

describe('regionWriteDecision (mirror of public.residency_write_decision)', () => {
  // Same truth table as supabase/tests/database/data_residency_uk_au_probe.test.sql section 3.
  const table: Array<[RegionCode | null, string | null, RegionCode | null, boolean]> = [
    ['eu', 'us', null, false],
    ['eu', 'eu', null, true],
    ['eu', 'uk', null, false],
    ['eu', 'us', 'us', true],
    ['eu', 'au', 'us', false],
    [null, 'us', null, true],
    ['eu', null, null, false],
  ];
  it.each(table)('tenant=%s target=%s approved=%s -> %s', (tenant, target, approved, expected) => {
    expect(regionWriteDecision(tenant, target, approved)).toBe(expected);
  });

  it('rejects regions that do not exist, even for unpinned tenants', () => {
    expect(regionWriteDecision(null, 'jp')).toBe(false);
    expect(regionWriteDecision('us', 'EU')).toBe(false);
  });

  it('is a strict allow-list for every pinned tenant', () => {
    for (const tenant of REGION_CODES) {
      for (const target of REGION_CODES) {
        expect(regionWriteDecision(tenant, target)).toBe(tenant === target);
      }
    }
  });
});

describe('assertRegionWriteAllowed', () => {
  it('throws a typed error that names both regions', () => {
    try {
      assertRegionWriteAllowed('eu', 'us');
      throw new Error('should have thrown');
    } catch (e) {
      expect(e).toBeInstanceOf(ResidencyViolationError);
      const err = e as ResidencyViolationError;
      expect(err.code).toBe('RESIDENCY_VIOLATION');
      expect(err.tenantRegion).toBe('eu');
      expect(err.targetRegion).toBe('us');
    }
  });
  it('passes silently for a matching region and for an approved move', () => {
    expect(() => assertRegionWriteAllowed('eu', 'eu')).not.toThrow();
    expect(() => assertRegionWriteAllowed('eu', 'us', 'us')).not.toThrow();
  });
});

describe('uk / au stay fail-closed in the router', () => {
  const base = { SUPABASE_URL: 'https://primary.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'k' };
  it('never routes uk or au to the primary or to the EU plane', () => {
    const withEu = { ...base, REGION_EU_SUPABASE_URL: 'https://eu.supabase.co', REGION_EU_SERVICE_ROLE_KEY: 'eu' };
    expect(() => resolveDataPlane('uk', null, env(withEu))).toThrow(RegionNotProvisionedError);
    expect(() => resolveDataPlane('au', null, env(withEu))).toThrow(RegionNotProvisionedError);
  });
  it('routes them only when their own project is configured', () => {
    const p = resolveDataPlane('uk', null, env({ ...base, REGION_UK_SUPABASE_URL: 'https://uk.supabase.co', REGION_UK_SERVICE_ROLE_KEY: 'uk' }));
    expect(p).toMatchObject({ region: 'uk', url: 'https://uk.supabase.co', recordingsBucket: 'recordings-uk' });
  });
});
