// supabase/functions/_shared/trust/probe.ts
//
// Pure helper for the `region-probe` edge function: turns what we observed on a region's data plane into the
// evidence object that public.record_region_probe() evaluates. Kept free of Deno/Supabase globals so it is
// unit-tested under Vitest (probe.test.ts).
//
// The evidence deliberately contains no URL, key or raw error text: only booleans and the plane's own region
// label. The database decides the verdict; this file never says "enforced".

import type { RegionCode } from "../../../../src/lib/trustPack/regions.ts";

export type ProbeFailure = "not_provisioned" | "unreachable" | "identity_unreadable" | "buckets_unreadable";

export interface RemoteEvidence {
  reachable: boolean;
  plane_region: string | null;
  recordings_bucket: boolean;
  exports_bucket: boolean;
  failure?: ProbeFailure;
}

export interface BucketInfo { id: string; public: boolean }

export interface PlaneObservation {
  /** Result of `select plane_region()` on the plane. */
  planeRegion: unknown;
  /** Result of storage.listBuckets() on the plane, or null when it failed. */
  buckets: BucketInfo[] | null;
  /** Set when the plane could not be resolved or reached at all. */
  failure?: ProbeFailure;
}

export function buildRemoteEvidence(region: RegionCode, obs: PlaneObservation): RemoteEvidence {
  if (obs.failure) {
    return { reachable: false, plane_region: null, recordings_bucket: false, exports_bucket: false, failure: obs.failure };
  }
  const planeRegion = typeof obs.planeRegion === "string" && obs.planeRegion.length > 0 ? obs.planeRegion : null;
  if (!planeRegion) {
    return { reachable: true, plane_region: null, recordings_bucket: false, exports_bucket: false, failure: "identity_unreadable" };
  }
  if (!obs.buckets) {
    return { reachable: true, plane_region: planeRegion, recordings_bucket: false, exports_bucket: false, failure: "buckets_unreadable" };
  }
  // A bucket only counts when it exists AND is private.
  const privateBucket = (id: string) => obs.buckets!.some((b) => b.id === id && b.public === false);
  return {
    reachable: true,
    plane_region: planeRegion,
    recordings_bucket: privateBucket(`recordings-${region}`),
    exports_bucket: privateBucket(`dsar-exports-${region}`),
  };
}
