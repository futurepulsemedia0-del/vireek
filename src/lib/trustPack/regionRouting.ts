// Region-aware routing CONFIG (read-only report + safety checks).
//
// Scope: this module only DESCRIBES and VALIDATES how regions map to data-plane
// endpoints. It does not route traffic, does not fail over, and is not wired into
// any request path yet. The actual fail-closed resolver stays `resolveDataPlane`
// in ./regions.ts; the env-var names below mirror it exactly (see the contract test).
//
// ISOMORPHIC like ./regions.ts: no `@/` alias, no DOM, no Node-only APIs.
// Secrets: this module never returns an endpoint URL or key value — only names and statuses.

import { DEFAULT_REGION, REGION_CODES, isRegionCode, isSafeEndpoint, type EnvReader, type RegionCode } from './regions';

export type RouteReadiness = 'ready' | 'not_configured' | 'malformed' | 'duplicate_endpoint';

export interface RegionRoute {
  region: RegionCode;
  /** `primary` = the control-plane project itself; `regional` = a separate per-region project. */
  plane: 'primary' | 'regional';
  /** Names of the env vars `resolveDataPlane` reads for this region (names only, never values). */
  urlEnv: string;
  keyEnv: string;
  /**
   * Always `'none'`. There is no automatic failover and none is claimed: an unavailable
   * region fails closed. Typed as a literal so enabling failover requires a deliberate type change.
   */
  failover: 'none';
  readiness: RouteReadiness;
}

export type RoutingIssueCode =
  | 'primary_region_invalid'
  | 'primary_not_configured'
  | 'malformed_endpoint'
  | 'duplicate_endpoint';

export interface RoutingIssue {
  code: RoutingIssueCode;
  region: RegionCode | null;
  message: string;
}

export interface RoutingReport {
  /** Region `resolveDataPlane` will treat as the primary plane (falls back to DEFAULT_REGION). */
  primary: RegionCode;
  routes: RegionRoute[];
  issues: RoutingIssue[];
}

/** Env var names for a region, mirroring `resolveDataPlane` in ./regions.ts. */
export function envNamesFor(region: RegionCode, primary: RegionCode): { urlEnv: string; keyEnv: string } {
  if (region === primary) return { urlEnv: 'SUPABASE_URL', keyEnv: 'SUPABASE_SERVICE_ROLE_KEY' };
  const code = region.toUpperCase();
  return { urlEnv: `REGION_${code}_SUPABASE_URL`, keyEnv: `REGION_${code}_SERVICE_ROLE_KEY` };
}

/** Canonical form used only to detect two regions pointing at the same project. */
function endpointIdentity(raw: string): string | null {
  try {
    const u = new URL(raw);
    return `${u.protocol}//${u.host.toLowerCase()}${u.pathname.replace(/\/+$/, '')}`;
  } catch {
    return null;
  }
}

export function buildRoutingReport(env: EnvReader): RoutingReport {
  const issues: RoutingIssue[] = [];

  const rawPrimary = env('PRIMARY_REGION');
  const primary: RegionCode = isRegionCode(rawPrimary) ? rawPrimary : DEFAULT_REGION;
  if (rawPrimary !== undefined && rawPrimary !== '' && !isRegionCode(rawPrimary)) {
    // resolveDataPlane silently falls back to DEFAULT_REGION here. Surface it instead of hiding it.
    issues.push({
      code: 'primary_region_invalid',
      region: null,
      message: `PRIMARY_REGION is set to an unsupported value; resolvers fall back to "${DEFAULT_REGION}". Fix the value.`,
    });
  }

  const seen = new Map<string, RegionCode>();
  const routes: RegionRoute[] = REGION_CODES.map((region): RegionRoute => {
    const { urlEnv, keyEnv } = envNamesFor(region, primary);
    const url = env(urlEnv);
    const key = env(keyEnv);
    const plane = region === primary ? 'primary' : 'regional';
    let readiness: RouteReadiness;

    if (!url || !key) {
      readiness = 'not_configured';
      // A regional plane that is not provisioned is the expected state today; a missing primary is a defect.
      if (plane === 'primary') {
        issues.push({ code: 'primary_not_configured', region, message: `Primary region "${region}" has no endpoint or service key configured.` });
      }
    } else if (!isSafeEndpoint(url)) {
      readiness = 'malformed';
      issues.push({ code: 'malformed_endpoint', region, message: `Endpoint for "${region}" is malformed or unsafe (must be https, no credentials).` });
    } else {
      readiness = 'ready';
      const id = endpointIdentity(url);
      const other = id ? seen.get(id) : undefined;
      if (id && other) {
        // Two regions on one project would silently defeat residency.
        readiness = 'duplicate_endpoint';
        issues.push({ code: 'duplicate_endpoint', region, message: `Regions "${other}" and "${region}" point at the same endpoint.` });
      } else if (id) {
        seen.set(id, region);
      }
    }
    return { region, plane, urlEnv, keyEnv, failover: 'none', readiness };
  });

  return { primary, routes, issues };
}

/** Throws when the configuration could break residency (anything except an unprovisioned regional plane). */
export function assertRoutingSafe(report: RoutingReport): void {
  if (report.issues.length > 0) {
    throw new Error(`Unsafe region routing configuration: ${report.issues.map((i) => i.code + (i.region ? `(${i.region})` : '')).join(', ')}`);
  }
}
