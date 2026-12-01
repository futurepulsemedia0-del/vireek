// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { assertRoutingSafe, buildRoutingReport, envNamesFor } from './regionRouting';
import { REGION_CODES, RegionNotProvisionedError, resolveDataPlane } from './regions';

const env = (m: Record<string, string>) => (k: string) => m[k];
const US = 'https://us-proj.supabase.co';
const EU = 'https://eu-proj.supabase.co';

describe('buildRoutingReport', () => {
  it('today: only the primary plane is ready, regional planes are simply not configured, no issues', () => {
    const r = buildRoutingReport(env({ SUPABASE_URL: US, SUPABASE_SERVICE_ROLE_KEY: 'k' }));
    expect(r.primary).toBe('us');
    expect(r.routes.map((x) => [x.region, x.readiness])).toEqual([['us', 'ready'], ['eu', 'not_configured'], ['ca', 'not_configured']]);
    expect(r.issues).toEqual([]);
    expect(() => assertRoutingSafe(r)).not.toThrow();
  });

  it('never claims failover on any route', () => {
    const r = buildRoutingReport(env({}));
    expect(r.routes.every((x) => x.failover === 'none')).toBe(true);
  });

  it('flags a missing primary as a defect', () => {
    const r = buildRoutingReport(env({}));
    expect(r.issues.map((i) => i.code)).toEqual(['primary_not_configured']);
    expect(() => assertRoutingSafe(r)).toThrow(/primary_not_configured/);
  });

  it('reports an EU plane as ready when provisioned separately', () => {
    const r = buildRoutingReport(env({ SUPABASE_URL: US, SUPABASE_SERVICE_ROLE_KEY: 'k', REGION_EU_SUPABASE_URL: EU, REGION_EU_SERVICE_ROLE_KEY: 'k2' }));
    expect(r.routes.find((x) => x.region === 'eu')?.readiness).toBe('ready');
    expect(r.issues).toEqual([]);
  });

  it('detects two regions sharing one project (would defeat residency), ignoring case and trailing slash', () => {
    const r = buildRoutingReport(env({
      SUPABASE_URL: US, SUPABASE_SERVICE_ROLE_KEY: 'k',
      REGION_EU_SUPABASE_URL: `${US.toUpperCase().replace('HTTPS', 'https')}/`, REGION_EU_SERVICE_ROLE_KEY: 'k2',
    }));
    expect(r.routes.find((x) => x.region === 'eu')?.readiness).toBe('duplicate_endpoint');
    expect(r.issues.map((i) => i.code)).toEqual(['duplicate_endpoint']);
    expect(() => assertRoutingSafe(r)).toThrow(/duplicate_endpoint\(eu\)/);
  });

  it('rejects unsafe endpoints (http, credentials)', () => {
    const r = buildRoutingReport(env({
      SUPABASE_URL: US, SUPABASE_SERVICE_ROLE_KEY: 'k',
      REGION_EU_SUPABASE_URL: 'http://eu.example.com', REGION_EU_SERVICE_ROLE_KEY: 'k2',
      REGION_CA_SUPABASE_URL: 'https://u:p@ca.example.com', REGION_CA_SERVICE_ROLE_KEY: 'k3',
    }));
    expect(r.issues.map((i) => `${i.code}:${i.region}`)).toEqual(['malformed_endpoint:eu', 'malformed_endpoint:ca']);
  });

  it('surfaces an invalid PRIMARY_REGION instead of silently using the default', () => {
    const r = buildRoutingReport(env({ PRIMARY_REGION: 'EU', SUPABASE_URL: US, SUPABASE_SERVICE_ROLE_KEY: 'k' }));
    expect(r.primary).toBe('us');
    expect(r.issues.map((i) => i.code)).toEqual(['primary_region_invalid']);
  });

  it('supports a non-US primary', () => {
    const r = buildRoutingReport(env({ PRIMARY_REGION: 'eu', SUPABASE_URL: EU, SUPABASE_SERVICE_ROLE_KEY: 'k', REGION_US_SUPABASE_URL: US, REGION_US_SERVICE_ROLE_KEY: 'k2' }));
    expect(r.routes.find((x) => x.region === 'eu')?.plane).toBe('primary');
    expect(r.routes.find((x) => x.region === 'us')?.readiness).toBe('ready');
  });

  it('never exposes endpoint or key values', () => {
    const r = buildRoutingReport(env({ SUPABASE_URL: US, SUPABASE_SERVICE_ROLE_KEY: 'super-secret-key' }));
    const json = JSON.stringify(r);
    expect(json.includes('super-secret-key')).toBe(false);
    expect(json.includes('supabase.co')).toBe(false);
  });
});

// Contract: the names reported here must be exactly the ones resolveDataPlane reads.
describe('contract with resolveDataPlane', () => {
  it('reads the same env vars for every region and primary choice', () => {
    for (const primary of REGION_CODES) {
      for (const region of REGION_CODES) {
        const { urlEnv, keyEnv } = envNamesFor(region, primary);
        const reads: string[] = [];
        const probe = (k: string) => { reads.push(k); return undefined; };
        try { resolveDataPlane(region, null, (k) => (k === 'PRIMARY_REGION' ? primary : probe(k))); } catch (e) { expect(e instanceof RegionNotProvisionedError).toBe(true); }
        expect(reads).toEqual([urlEnv, keyEnv]);
      }
    }
  });
});
