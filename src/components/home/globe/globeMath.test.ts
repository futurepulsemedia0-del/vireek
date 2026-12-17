import { describe, expect, it } from 'vitest';
import { LAND_MASK_B64 } from './landMask';
import {
  angularDistance,
  arcPoint,
  buildLandDots,
  decodeLandMask,
  isLand,
  isVisible,
  lonLatToVec,
  makeView,
  mulberry32,
  project,
  smoothstep,
  subsolarPoint,
} from './globeMath';
import { CALLS, CITIES } from './globeData';

const mask = decodeLandMask(LAND_MASK_B64);

describe('globe geometry', () => {
  it('turns lon/lat into unit vectors', () => {
    for (const [lo, la] of [[0, 0], [90, 0], [-120, 45], [10, -80]] as const) {
      expect(Math.hypot(...lonLatToVec(lo, la))).toBeCloseTo(1, 10);
    }
  });

  it('puts the point at (spin, tilt) in the middle of the disc, facing the camera', () => {
    const out = new Float64Array(3);
    const [x, y, z] = lonLatToVec(15, -20);
    project(makeView(15, -20), x, y, z, out);
    expect(out[0]).toBeCloseTo(0, 10);
    expect(out[1]).toBeCloseTo(0, 10);
    expect(out[2]).toBeCloseTo(1, 10);
  });

  it('keeps east to the right and north up', () => {
    const out = new Float64Array(3);
    const view = makeView(0, 0);
    project(view, ...lonLatToVec(30, 0), out);
    expect(out[0]).toBeGreaterThan(0);
    project(view, ...lonLatToVec(0, 30), out);
    expect(out[1]).toBeGreaterThan(0);
    project(view, ...lonLatToVec(180, 0), out);
    expect(out[2]).toBeLessThan(0);
  });
});

describe('land mask', () => {
  it('decodes to one cell per degree with a plausible land share', () => {
    expect(mask).toHaveLength(360 * 180);
    const share = mask.reduce((n, v) => n + v, 0) / mask.length;
    expect(share).toBeGreaterThan(0.25);
    expect(share).toBeLessThan(0.4);
  });

  it('knows continents from oceans', () => {
    expect(isLand(mask, 20, 25)).toBe(true); // Sahara
    expect(isLand(mask, 105, 55)).toBe(true); // Siberia
    expect(isLand(mask, -100, 40)).toBe(true); // USA
    expect(isLand(mask, -150, 0)).toBe(false); // Pacific
    expect(isLand(mask, -30, 20)).toBe(false); // Atlantic
    expect(isLand(mask, 80, -30)).toBe(false); // Indian Ocean
  });

  it('builds a few thousand dots, all unit vectors', () => {
    const dots = buildLandDots(mask, 0.8);
    expect(dots.length % 3).toBe(0);
    expect(dots.length / 3).toBeGreaterThan(9000);
    expect(dots.length / 3).toBeLessThan(40000);
    expect(Math.hypot(dots[0], dots[1], dots[2])).toBeCloseTo(1, 5);
  });

  it('every example city sits on land or at the coast', () => {
    const near = (lon: number, lat: number) =>
      [-2, -1, 0, 1, 2].some((dx) => [-2, -1, 0, 1, 2].some((dy) => isLand(mask, lon + dx, lat + dy)));
    for (const c of CITIES) expect(near(c.lon, c.lat), c.name).toBe(true);
  });
});

describe('content', () => {
  it('every call points at a real city', () => {
    const ids = new Set(CITIES.map((c) => c.id));
    for (const call of CALLS) expect(ids.has(call.city), call.city).toBe(true);
  });

  it('city ids are unique', () => {
    expect(new Set(CITIES.map((c) => c.id)).size).toBe(CITIES.length);
  });
});

describe('sun and arcs', () => {
  it('puts the sun over 180 degrees of longitude at midnight UTC and over 0 at noon', () => {
    expect(Math.abs(subsolarPoint(new Date(Date.UTC(2026, 2, 20, 0, 0))).lon)).toBeCloseTo(180, 5);
    expect(subsolarPoint(new Date(Date.UTC(2026, 2, 20, 12, 0))).lon).toBeCloseTo(0, 5);
  });

  it('has a southern declination in December and a northern one in June', () => {
    expect(subsolarPoint(new Date(Date.UTC(2026, 11, 17, 12))).lat).toBeLessThan(-20);
    expect(subsolarPoint(new Date(Date.UTC(2026, 5, 21, 12))).lat).toBeGreaterThan(20);
  });

  it('arcs start and end on the surface and arch in between', () => {
    const a = lonLatToVec(-3.7, 40.4);
    const b = lonLatToVec(139.7, 35.7);
    const out = new Float64Array(3);
    arcPoint(a, b, 0, 0.2, out);
    expect(Math.hypot(out[0], out[1], out[2])).toBeCloseTo(1, 6);
    arcPoint(a, b, 1, 0.2, out);
    expect(Math.hypot(out[0], out[1], out[2])).toBeCloseTo(1, 6);
    arcPoint(a, b, 0.5, 0.2, out);
    expect(Math.hypot(out[0], out[1], out[2])).toBeCloseTo(1.2, 6);
    expect(angularDistance(a, b)).toBeGreaterThan(1);
  });

  it('survives identical endpoints', () => {
    const a = lonLatToVec(10, 10);
    const out = new Float64Array(3);
    arcPoint(a, a, 0.5, 0.1, out);
    expect(Number.isFinite(out[0] + out[1] + out[2])).toBe(true);
  });

  it('hides points behind the planet unless they clear its edge', () => {
    expect(isVisible(0, 0, -0.5)).toBe(false);
    expect(isVisible(1.1, 0, -0.1)).toBe(true);
    expect(isVisible(0.1, 0.1, 0.5)).toBe(true);
  });
});

describe('helpers', () => {
  it('smoothstep clamps', () => {
    expect(smoothstep(0, 1, -1)).toBe(0);
    expect(smoothstep(0, 1, 2)).toBe(1);
    expect(smoothstep(0, 1, 0.5)).toBeCloseTo(0.5, 10);
  });

  it('mulberry32 is deterministic and in [0, 1)', () => {
    const a = mulberry32(7);
    const b = mulberry32(7);
    for (let i = 0; i < 50; i += 1) {
      const v = a();
      expect(v).toBe(b());
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});
