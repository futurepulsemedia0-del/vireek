/**
 * Pure geometry for the homepage globe: no DOM, no React, fully deterministic (unit-tested in globeMath.test.ts).
 *
 * World frame: unit vectors with x = east at lon 0, y = north, z = towards lon 0 / lat 0.
 * View frame: the camera looks down -z; `spin` is the longitude in the middle of the view, `tilt` the latitude there.
 * A point is on the visible side of the planet when its view-space z is positive.
 */
export type Vec3 = readonly [number, number, number];

const DEG = Math.PI / 180;

export function lonLatToVec(lon: number, lat: number): Vec3 {
  const la = lat * DEG;
  const lo = lon * DEG;
  return [Math.cos(la) * Math.sin(lo), Math.sin(la), Math.cos(la) * Math.cos(lo)];
}

export interface View {
  cosS: number;
  sinS: number;
  cosT: number;
  sinT: number;
}

/** `spinDeg`: longitude facing the camera. `tiltDeg`: latitude at the centre of the disc (negative = look from the north). */
export function makeView(spinDeg: number, tiltDeg: number): View {
  const s = spinDeg * DEG;
  const t = tiltDeg * DEG;
  return { cosS: Math.cos(s), sinS: Math.sin(s), cosT: Math.cos(t), sinT: Math.sin(t) };
}

/** Rotates a world vector into view space; writes x, y, z to `out` (allocation-free, for hot loops). */
export function project(view: View, x: number, y: number, z: number, out: Float64Array): void {
  const x1 = x * view.cosS - z * view.sinS;
  const z1 = x * view.sinS + z * view.cosS;
  out[0] = x1;
  out[1] = y * view.cosT - z1 * view.sinT;
  out[2] = y * view.sinT + z1 * view.cosT;
}

export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

export function smoothstep(a: number, b: number, x: number): number {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Small seeded PRNG so the planet looks the same on every load (and in tests). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ------------------------------------------------------------------ land */

export const MASK_W = 360;
export const MASK_H = 180;

/** base64 of 360x180 bits (MSB first, row 0 = 90N) -> one byte per cell (1 = land). */
export function decodeLandMask(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(MASK_W * MASK_H);
  for (let i = 0; i < out.length; i += 1) out[i] = (bin.charCodeAt(i >> 3) >> (7 - (i & 7))) & 1;
  return out;
}

export function isLand(mask: Uint8Array, lon: number, lat: number): boolean {
  const col = clamp(Math.floor(lon + 180), 0, MASK_W - 1);
  const row = clamp(Math.floor(90 - lat), 0, MASK_H - 1);
  return mask[row * MASK_W + col] === 1;
}

/**
 * Evenly spaced dots over the sphere (rows of constant latitude, fewer dots towards the poles, every other row
 * shifted by half a step so they read as a honeycomb), kept where the mask says land. Flat xyz triples.
 */
/** Bilinear sample of the 1-degree mask (threshold 0.5): rounds the staircase coastlines that a raw lookup gives. */
export function isLandSmooth(mask: Uint8Array, lon: number, lat: number): boolean {
  const u = lon + 180 - 0.5;
  const v = clamp(90 - lat - 0.5, 0, MASK_H - 1);
  const i0 = Math.floor(u);
  const j0 = Math.min(MASK_H - 2, Math.floor(v));
  const fu = u - i0;
  const fv = v - j0;
  const at = (i: number, j: number): number => mask[j * MASK_W + (((i % MASK_W) + MASK_W) % MASK_W)];
  const top = at(i0, j0) * (1 - fu) + at(i0 + 1, j0) * fu;
  const bottom = at(i0, j0 + 1) * (1 - fu) + at(i0 + 1, j0 + 1) * fu;
  return top * (1 - fv) + bottom * fv >= 0.5;
}

/**
 * Evenly spaced dots over the sphere on a hexagonal grid: neighbours are `stepDeg` apart in every direction
 * (row spacing = step * sqrt(3) / 2, every other row shifted by half a step, fewer dots per row towards the poles).
 * Kept where the smoothed mask says land. Flat xyz triples.
 */
export function buildLandDots(mask: Uint8Array, stepDeg: number): Float32Array {
  const out: number[] = [];
  const rowStep = (stepDeg * Math.sqrt(3)) / 2;
  let row = 0;
  for (let lat = -90 + rowStep / 2; lat < 90; lat += rowStep) {
    const n = Math.max(1, Math.round((360 * Math.cos(lat * DEG)) / stepDeg));
    const shift = row % 2 ? 0.5 : 0;
    for (let i = 0; i < n; i += 1) {
      const lon = -180 + ((i + shift) * 360) / n;
      if (isLandSmooth(mask, lon, lat)) out.push(...lonLatToVec(lon, lat));
    }
    row += 1;
  }
  return Float32Array.from(out);
}

/* ------------------------------------------------------------------ sun */

/** Rough sub-solar point (where the sun is overhead): good to a few degrees, plenty for day/night shading. */
export function subsolarPoint(date: Date): { lon: number; lat: number } {
  const start = Date.UTC(date.getUTCFullYear(), 0, 0);
  const day = Math.floor((date.getTime() - start) / 86_400_000);
  const lat = -23.44 * Math.cos(((2 * Math.PI) / 365) * (day + 10));
  const hours = date.getUTCHours() + date.getUTCMinutes() / 60;
  let lon = (12 - hours) * 15;
  if (lon > 180) lon -= 360;
  if (lon < -180) lon += 360;
  return { lon, lat };
}

/* ------------------------------------------------------------------ arcs */

export const dot3 = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export const angularDistance = (a: Vec3, b: Vec3): number => Math.acos(clamp(dot3(a, b), -1, 1));

/**
 * Point at `u` (0..1) on the great circle from a to b, lifted off the surface by `lift` (a fraction of the radius)
 * at the middle, so threads arch over the planet instead of cutting through it. Writes x, y, z to `out`.
 */
export function arcPoint(a: Vec3, b: Vec3, u: number, lift: number, out: Float64Array): void {
  const omega = angularDistance(a, b);
  const so = Math.sin(omega);
  const k0 = so < 1e-6 ? 1 - u : Math.sin((1 - u) * omega) / so;
  const k1 = so < 1e-6 ? u : Math.sin(u * omega) / so;
  const x = a[0] * k0 + b[0] * k1;
  const y = a[1] * k0 + b[1] * k1;
  const z = a[2] * k0 + b[2] * k1;
  const len = Math.hypot(x, y, z) || 1;
  const r = 1 + lift * Math.sin(Math.PI * u);
  out[0] = (x / len) * r;
  out[1] = (y / len) * r;
  out[2] = (z / len) * r;
}

/** A lifted point is visible when it is on the near side, or when it clears the silhouette of the planet. */
export const isVisible = (x: number, y: number, z: number): boolean => z > 0 || x * x + y * y > 1;
