import { useEffect, useRef, useState } from 'react';
import { usePrefersReducedMotion } from '@/lib/usePrefersReducedMotion';
import { CALLS, CITIES, FIELDS, type Stage } from './globe/globeData';
import {
  angularDistance,
  arcPoint,
  buildLandDots,
  clamp,
  decodeLandMask,
  dot3,
  isLand,
  isVisible,
  lonLatToVec,
  makeView,
  mulberry32,
  project,
  smoothstep,
  subsolarPoint,
  type Vec3,
} from './globe/globeMath';
import { LAND_MASK_B64 } from './globe/landMask';
import { container, eyebrow, h2, lead, sectionY, TONES, toneAt } from './sectionStyles';

/* ------------------------------------------------------------------ tuning */

const TILT = -24; // latitude at the middle of the disc: we look down on the northern half, like from orbit
const START_LON = 12; // longitude facing us at load (Europe / Africa / Middle East)
const SPIN_DEG_PER_S = 3.4; // one full turn in ~106 s, slow enough to read the cards
const DOT_STEP = 0.74; // spacing of the land dots on wide screens, in degrees
const DOT_STEP_NARROW = 0.95; // coarser on phones: fewer dots to draw, still reads as continents
const NA = 6; // alpha buckets for the land dots
const ND = 3; // day / twilight / night tint buckets (one path per alpha x tint bucket)
const SPAWN_EVERY = 1.7; // seconds between new example calls
const MAX_ACTIVE = 4;
const T_RING = 1.8; // ringing ends
const T_ANSWER = 3.7; // answered ends, outcome shown
const T_END = 7.4; // card starts fading
const T_GONE = 8.2;
const COOLDOWN = 30; // an example call is not repeated for this long
const CARD_H = 54;
const STEM = 28;

/* ------------------------------------------------------------------ palette (read from the design tokens) */

type Rgb = readonly [number, number, number];

interface Palette {
  ink: Rgb;
  muted: Rgb;
  bg: Rgb;
  surface: Rgb;
  accent: Rgb;
  accentText: Rgb;
  info: Rgb;
  infoText: Rgb;
  success: Rgb;
  successText: Rgb;
  dark: boolean;
}

const CITY_NAME = new Map(CITIES.map((c) => [c.id, c.name]));

const rgba = (c: Rgb, a: number): string => `rgb(${c[0]} ${c[1]} ${c[2]} / ${a})`;
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

function readVar(style: CSSStyleDeclaration, name: string, fallback: Rgb): Rgb {
  const parts = style
    .getPropertyValue(name)
    .trim()
    .split(/[\s,/]+/)
    .map(Number);
  const [r, g, b] = parts;
  return parts.length >= 3 && Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b) ? [r, g, b] : fallback;
}

function readPalette(): Palette {
  const s = getComputedStyle(document.documentElement);
  const bg = readVar(s, '--bg-primary', [250, 249, 245]);
  return {
    ink: readVar(s, '--text-primary', [20, 20, 19]),
    muted: readVar(s, '--text-secondary', [87, 86, 79]),
    bg,
    surface: readVar(s, '--bg-secondary', [255, 255, 255]),
    accent: readVar(s, '--accent-graphic', [199, 103, 72]),
    accentText: readVar(s, '--accent-text', [159, 66, 35]),
    info: readVar(s, '--info-graphic', [0, 120, 224]),
    infoText: readVar(s, '--info-text', [0, 88, 179]),
    success: readVar(s, '--success-graphic', [0, 150, 56]),
    successText: readVar(s, '--success-text', [0, 114, 40]),
    dark: 0.2126 * bg[0] + 0.7152 * bg[1] + 0.0722 * bg[2] < 128,
  };
}

/* ------------------------------------------------------------------ static world (built once per page view) */

interface World {
  cityVec: Vec3[];
  /** Faint "metro glow" specks around each city, on land only: xyz + weight. */
  specks: Float32Array;
  callCity: number[];
  sun: Vec3;
}

let worldCache: World | null = null;
let maskCache: Uint8Array | null = null;
const dotCache = new Map<number, Float32Array>();

function getMask(): Uint8Array {
  if (!maskCache) maskCache = decodeLandMask(LAND_MASK_B64);
  return maskCache;
}

function landDots(step: number): Float32Array {
  let d = dotCache.get(step);
  if (!d) {
    d = buildLandDots(getMask(), step);
    dotCache.set(step, d);
  }
  return d;
}

/** A fixed field of stars (unit coordinates) for the dark theme: x, y, radius, twinkle phase. */
const STARS: number[] = (() => {
  const r = mulberry32(424242);
  const out: number[] = [];
  for (let i = 0; i < 120; i += 1) out.push(r(), r() * 0.82, 0.4 + r() * 0.9, r() * 6.28);
  return out;
})();

function buildWorld(): World {
  if (worldCache) return worldCache;
  const mask = getMask();
  const rng = mulberry32(20260617);
  const cityVec = CITIES.map((c) => lonLatToVec(c.lon, c.lat));
  const specks: number[] = [];
  CITIES.forEach((c) => {
    const n = c.size * 5;
    for (let i = 0; i < n; i += 1) {
      const r = (0.2 + rng() * 1.5) * (0.6 + c.size * 0.3);
      const a = rng() * Math.PI * 2;
      const lon = c.lon + (r * Math.cos(a)) / Math.max(0.35, Math.cos((c.lat * Math.PI) / 180));
      const lat = c.lat + r * Math.sin(a);
      if (isLand(mask, lon, lat)) specks.push(...lonLatToVec(lon, lat), 0.35 + rng() * 0.65);
    }
  });
  const index = new Map(CITIES.map((c, i) => [c.id, i]));
  const sunPt = subsolarPoint(new Date());
  worldCache = {
    cityVec,
    specks: Float32Array.from(specks),
    callCity: CALLS.map((c) => index.get(c.city) ?? 0),
    sun: lonLatToVec(sunPt.lon, sunPt.lat),
  };
  return worldCache;
}

/* ------------------------------------------------------------------ simulation state (kept across effect re-runs) */

interface ActiveCall {
  call: number;
  start: number;
  /** Reduced motion / paused-at-load: shown finished and never fades. */
  sticky: boolean;
  /** Already linked to the previous answered call by a thread. */
  linked: boolean;
}
interface Thread {
  a: number;
  b: number;
  born: number;
  sticky: boolean;
}
interface Sim {
  t: number;
  offset: number; // degrees the visitor has dragged the globe
  velocity: number; // deg/s of drag inertia
  nextSpawn: number;
  calls: ActiveCall[];
  threads: Thread[];
  cooldown: number[];
  lastBooked: number;
  rng: () => number;
}

const newSim = (): Sim => ({
  t: 0,
  offset: 0,
  velocity: 0,
  nextSpawn: 0.6,
  calls: [],
  threads: [],
  cooldown: CALLS.map(() => 0),
  lastBooked: -1,
  rng: mulberry32(8675309),
});

const spinAt = (sim: Sim): number => START_LON - sim.t * SPIN_DEG_PER_S + sim.offset;

function stageOf(age: number): Stage {
  return age < T_RING ? 'ringing' : age < T_ANSWER ? 'answered' : 'done';
}

/* ------------------------------------------------------------------ light sprite */

function makeGlow(core: Rgb, halo: Rgb, size: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d');
  if (!g) return c;
  const h = size / 2;
  const grad = g.createRadialGradient(h, h, 0, h, h, h);
  grad.addColorStop(0, rgba(core, 1));
  grad.addColorStop(0.16, rgba(halo, 0.95));
  grad.addColorStop(0.42, rgba(halo, 0.26));
  grad.addColorStop(1, rgba(halo, 0));
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  return c;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/* ------------------------------------------------------------------ component */

export function HorizonGlobe() {
  const reduced = usePrefersReducedMotion();
  const [paused, setPaused] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sim = useRef<Sim>(newSim());

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const world = buildWorld();
    const s = sim.current;
    const running = !reduced && !paused;

    let pal = readPalette();
    let family = getComputedStyle(canvas).fontFamily;
    let glow = makeGlow(mix(pal.accent, [255, 255, 255], pal.dark ? 0.55 : 0.1), pal.accent, 64);
    let w = 0;
    let h = 0;
    let raf = 0;
    let last = 0;
    let visible = typeof IntersectionObserver === 'undefined';
    let dragging = false;
    let dragX = 0;
    let dragT = 0;

    const tmp = new Float64Array(3);
        /* land-dot scratch buffers: typed arrays reused every frame (no per-frame array growth, so no GC hitches) */
    const NB = NA * ND;
    const bCount = new Int32Array(NB);
    const bStart = new Int32Array(NB + 1);
    let dX = new Float32Array(0);
    let dY = new Float32Array(0);
    let dR = new Float32Array(0);
    let dRot = new Float32Array(0);
    let dB = new Uint8Array(0);
    let dOrder = new Int32Array(0);
    let dotStep = 0;
    let dots: Float32Array = new Float32Array(0);
    const ensureDots = () => {
      const step = w < 640 ? DOT_STEP_NARROW : DOT_STEP;
      if (step === dotStep) return;
      dotStep = step;
      dots = landDots(step);
      const n = dots.length / 3;
      dX = new Float32Array(n);
      dY = new Float32Array(n);
      dR = new Float32Array(n);
      dRot = new Float32Array(n);
      dB = new Uint8Array(n);
      dOrder = new Int32Array(n);
    };

    const geo = () => {
      const narrow = w < 640;
      const R = clamp(w * (narrow ? 0.9 : 0.47), 300, 760);
      const top = h * 0.07;
      return { R, cx: w / 2, cy: top + R, top, narrow };
    };

    /** Screen position and depth of city `i` for the current view. */
    const place = (i: number, spin: number): { x: number; y: number; z: number } => {
      const { R, cx, cy } = geo();
      const v = world.cityVec[i];
      project(makeView(spin, TILT), v[0], v[1], v[2], tmp);
      return { x: cx + R * tmp[0], y: cy - R * tmp[1], z: tmp[2] };
    };

    /* ---- scheduler ---- */

    const trySpawn = (sticky: boolean): boolean => {
      const spin = spinAt(s);
      const edge = w < 640 ? 62 : 110;
      const candidates: number[] = [];
      const weights: number[] = [];
      for (let k = 0; k < CALLS.length; k += 1) {
        if (!sticky && s.cooldown[k] > s.t) continue;
        if (s.calls.some((a) => a.call === k)) continue;
        const p = place(world.callCity[k], spin);
        if (p.z < 0.45 || p.x < edge || p.x > w - edge || p.y < STEM + CARD_H + 36 || p.y > h - 90) continue;
        const clash = s.calls.some((a) => {
          const q = place(world.callCity[a.call], spin);
          return Math.abs(q.x - p.x) < (w < 640 ? 150 : 190) && Math.abs(q.y - p.y) < 120;
        });
        if (clash) continue;
        // "While one city sleeps": prefer calls that land on the night side.
        const night = 1 - smoothstep(-0.1, 0.3, dot3(world.cityVec[world.callCity[k]], world.sun));
        candidates.push(k);
        weights.push(1 + 2.2 * night);
      }
      if (!candidates.length) return false;
      let pick = s.rng() * weights.reduce((a, b) => a + b, 0);
      let chosen = candidates[0];
      for (let i = 0; i < candidates.length; i += 1) {
        pick -= weights[i];
        if (pick <= 0) {
          chosen = candidates[i];
          break;
        }
      }
      s.calls.push({ call: chosen, start: sticky ? s.t - (T_ANSWER + 1.2) : s.t, sticky, linked: sticky });
      s.cooldown[chosen] = s.t + COOLDOWN;
      return true;
    };

    const settleStatic = () => {
      s.calls = s.calls.filter((c) => c.sticky);
      s.threads = s.threads.filter((c) => c.sticky);
      if (s.calls.length) return;
      for (let i = 0; i < 3; i += 1) trySpawn(true);
      for (let i = 1; i < s.calls.length; i += 1) {
        s.threads.push({ a: world.callCity[s.calls[i - 1].call], b: world.callCity[s.calls[i].call], born: -99, sticky: true });
      }
    };

    const advance = (dt: number) => {
      s.t += dt;
      if (!dragging) {
        s.offset += s.velocity * dt;
        s.velocity *= Math.pow(0.04, dt);
        if (Math.abs(s.velocity) < 0.05) s.velocity = 0;
      }
      s.calls = s.calls.filter((c) => c.sticky || s.t - c.start < T_GONE);
      s.threads = s.threads.filter((c) => c.sticky || s.t - c.born < 9.5);
      // a call that has just been answered links to the previous one: threads between fields, not between places
      s.calls.forEach((c) => {
        if (!c.linked && stageOf(s.t - c.start) === 'done') {
          c.linked = true;
          const city = world.callCity[c.call];
          if (s.lastBooked >= 0 && s.lastBooked !== city) s.threads.push({ a: s.lastBooked, b: city, born: s.t, sticky: false });
          s.lastBooked = city;
        }
      });
      if (s.t >= s.nextSpawn && s.calls.length < (w < 640 ? 2 : MAX_ACTIVE)) {
        if (trySpawn(false)) s.nextSpawn = s.t + SPAWN_EVERY + s.rng() * 0.9;
        else s.nextSpawn = s.t + 0.5;
      }
    };

    /* ---- drawing ---- */

    const draw = () => {
      if (!w || !h) return;
      const { R, cx, cy, top, narrow } = geo();
      const spin = spinAt(s);
      const view = makeView(spin, TILT);
      const { ink, bg, surface, accent, info, success } = pal;
      const sun = world.sun;
      ctx.clearRect(0, 0, w, h);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // 0. stars (dark theme only), kept outside the planet
      if (pal.dark) {
        for (let i = 0; i < STARS.length; i += 4) {
          const px = STARS[i] * w;
          const py = STARS[i + 1] * h;
          if (Math.hypot(px - cx, py - cy) < R * 1.03) continue;
          const tw = reduced ? 0.7 : 0.55 + 0.45 * Math.sin(s.t * 0.9 + STARS[i + 3]);
          ctx.fillStyle = rgba(mix(ink, accent, 0.25), 0.55 * tw);
          ctx.beginPath();
          ctx.arc(px, py, STARS[i + 2], 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // 1. atmosphere: a warm halo hugging the horizon
      // the halo must fade out before the top edge of the canvas, or it shows as a hard line
      const reach = Math.min(R * 0.2, Math.max(24, top - 6));
      const halo = ctx.createRadialGradient(cx, cy, R * 0.96, cx, cy, R + reach);
      halo.addColorStop(0, rgba(accent, pal.dark ? 0.6 : 0.4));
      halo.addColorStop(0.14, rgba(accent, pal.dark ? 0.3 : 0.2));
      halo.addColorStop(0.45, rgba(accent, pal.dark ? 0.1 : 0.07));
      halo.addColorStop(1, rgba(accent, 0));
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, w, h);

      // 2. the planet body: shaded like a sphere lit from the sun's side (round, not a flat disc)
      project(view, sun[0], sun[1], sun[2], tmp);
      const sunZ = tmp[2];
      let sx = cx + R * tmp[0];
      let sy = cy - R * tmp[1];
      const off = Math.hypot(sx - cx, sy - cy);
      if (off > R * 0.9) {
        sx = cx + ((sx - cx) * R * 0.9) / off;
        sy = cy + ((sy - cy) * R * 0.9) / off;
      }
      const litAmt = smoothstep(-0.35, 0.5, sunZ);
      const bodyLit: Rgb = pal.dark ? mix(surface, accent, 0.16) : mix(surface, [255, 255, 255], 0.65);
      const bodyShade: Rgb = pal.dark ? mix(surface, bg, 0.6) : mix(mix(surface, ink, 0.1), info, 0.04);
      const body = ctx.createRadialGradient(sx, sy, 0, sx, sy, R * 1.75);
      body.addColorStop(0, rgba(mix(bodyShade, bodyLit, litAmt), 1));
      body.addColorStop(1, rgba(bodyShade, 1));
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.fillStyle = body;
      ctx.fill();

      // 3. day side glow and night side shade, clipped to the planet
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.clip();
      if (sunZ > -0.2) {
        const lit = ctx.createRadialGradient(sx, sy, 0, sx, sy, R * 1.05);
        lit.addColorStop(0, rgba(accent, pal.dark ? 0.26 : 0.2));
        lit.addColorStop(0.5, rgba(accent, pal.dark ? 0.08 : 0.06));
        lit.addColorStop(1, rgba(accent, 0));
        ctx.fillStyle = lit;
        ctx.fillRect(0, 0, w, h);
      }
      const nightTint: Rgb = pal.dark ? mix(bg, [0, 0, 0], 0.55) : mix(info, [0, 0, 0], 0.5);
      const nightShade = ctx.createRadialGradient(sx, sy, R * 0.5, sx, sy, R * 1.9);
      nightShade.addColorStop(0, rgba(nightTint, 0));
      nightShade.addColorStop(1, rgba(nightTint, (pal.dark ? 0.46 : 0.17) * (0.65 + 0.35 * (1 - litAmt))));
      ctx.fillStyle = nightShade;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();

      // 4. graticule: lines are cut exactly where they cross the horizon (z = 0), not at the last sample
      ctx.strokeStyle = rgba(ink, pal.dark ? 0.1 : 0.07);
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      type Pen = { down: boolean; vx: number; vy: number; vz: number };
      const seg = (lon: number, lat: number, pen: Pen) => {
        const v = lonLatToVec(lon, lat);
        project(view, v[0], v[1], v[2], tmp);
        const vx = tmp[0];
        const vy = tmp[1];
        const vz = tmp[2];
        if (vz > 0) {
          if (pen.down) {
            ctx.lineTo(cx + R * vx, cy - R * vy);
          } else {
            if (pen.vz <= 0) {
              const t = pen.vz / (pen.vz - vz);
              const ex = pen.vx + (vx - pen.vx) * t;
              const ey = pen.vy + (vy - pen.vy) * t;
              const len = Math.hypot(ex, ey) || 1;
              ctx.moveTo(cx + (R * ex) / len, cy - (R * ey) / len);
              ctx.lineTo(cx + R * vx, cy - R * vy);
            } else {
              ctx.moveTo(cx + R * vx, cy - R * vy);
            }
            pen.down = true;
          }
        } else if (pen.down) {
          const t = pen.vz / (pen.vz - vz);
          const ex = pen.vx + (vx - pen.vx) * t;
          const ey = pen.vy + (vy - pen.vy) * t;
          const len = Math.hypot(ex, ey) || 1;
          ctx.lineTo(cx + (R * ex) / len, cy - (R * ey) / len);
          pen.down = false;
        }
        pen.vx = vx;
        pen.vy = vy;
        pen.vz = vz;
      };
      for (let lat = -60; lat <= 60; lat += 30) {
        const pen: Pen = { down: false, vx: 0, vy: 0, vz: NaN };
        for (let lon = -180; lon <= 180; lon += 2) seg(lon, lat, pen);
      }
      for (let lon = -180; lon < 180; lon += 30) {
        const pen: Pen = { down: false, vx: 0, vy: 0, vz: NaN };
        for (let lat = -88; lat <= 88; lat += 2) seg(lon, lat, pen);
      }
      ctx.stroke();

      // 5. land: a hex grid of dots. Each dot is a tiny disc lying on the sphere, so it is drawn as an ellipse
      // squeezed by cos(angle to the viewer) = z along the radial direction: round in the middle, flat at the limb.
      // Day-side land is warm, night-side land is cool; light mode keeps the dots softer so they never read as noise.
      const d = dots;
      const r0 = clamp(R / 600, 0.9, 1.4);
      const dayCol: Rgb = mix(ink, accent, pal.dark ? 0.4 : 0.55);
      const nightCol: Rgb = mix(ink, info, pal.dark ? 0.3 : 0.4);
      const baseA = pal.dark ? 0.34 : 0.3;
      bCount.fill(0);
      let nd = 0;
      for (let i = 0; i < d.length; i += 3) {
        project(view, d[i], d[i + 1], d[i + 2], tmp);
        const z = tmp[2];
        if (z < 0.02) continue;
        const px = cx + R * tmp[0];
        const py = cy - R * tmp[1];
        if (py < -4 || py > h + 4 || px < -4 || px > w + 4) continue;
        const day = smoothstep(-0.12, 0.32, d[i] * sun[0] + d[i + 1] * sun[1] + d[i + 2] * sun[2]);
        const a = (baseA + 0.52 * day) * (0.45 + 0.55 * smoothstep(0, 0.55, z));
        const ab = Math.min(NA - 1, Math.floor(a * NA));
        const db = Math.min(ND - 1, Math.floor(day * ND));
        const bk = ab * ND + db;
        dX[nd] = px;
        dY[nd] = py;
        dR[nd] = Math.max(z, 0.2);
        // only dots near the limb are squeezed enough to need the angle; the rest are drawn as small squares
        dRot[nd] = z > 0.55 ? 0 : Math.atan2(-tmp[1], tmp[0]);
        dB[nd] = bk;
        bCount[bk] += 1;
        nd += 1;
      }
      // counting sort by bucket, so each alpha/tint bucket is still one path and one fill
      bStart[0] = 0;
      for (let b = 0; b < NB; b += 1) bStart[b + 1] = bStart[b] + bCount[b];
      bCount.fill(0);
      for (let k = 0; k < nd; k += 1) {
        const bk = dB[k];
        dOrder[bStart[bk] + bCount[bk]] = k;
        bCount[bk] += 1;
      }
      for (let b = 0; b < NB; b += 1) {
        const from = bStart[b];
        const to = bStart[b + 1];
        if (from === to) continue;
        const ab = Math.floor(b / ND);
        const db = b % ND;
        ctx.fillStyle = rgba(mix(nightCol, dayCol, db / (ND - 1)), (ab + 0.5) / NA);
        ctx.beginPath();
        for (let j = from; j < to; j += 1) {
          const k = dOrder[j];
          const zr = dR[k];
          if (zr > 0.55) {
            // a square of the same area as the ellipse (about 2 px): same look, far cheaper than an ellipse path
            const half = 0.886 * r0 * Math.sqrt(zr);
            ctx.rect(dX[k] - half, dY[k] - half, half * 2, half * 2);
          } else {
            const rot = dRot[k];
            const ra = r0 * zr;
            ctx.moveTo(dX[k] + ra * Math.cos(rot), dY[k] + ra * Math.sin(rot));
            ctx.ellipse(dX[k], dY[k], ra, r0, rot, 0, Math.PI * 2);
          }
        }
        ctx.fill();
      }

      // 6. limb: the planet falls away into the page colour
      const limb = ctx.createRadialGradient(cx, cy, R * 0.8, cx, cy, R);
      limb.addColorStop(0, rgba(bg, 0));
      limb.addColorStop(1, rgba(bg, pal.dark ? 0.5 : 0.32));
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = limb;
      ctx.fillRect(0, 0, w, h);
      // fresnel: a thin band of atmosphere seen through the edge of the planet
      const fres = ctx.createRadialGradient(cx, cy, R * 0.88, cx, cy, R);
      fres.addColorStop(0, rgba(accent, 0));
      fres.addColorStop(1, rgba(accent, pal.dark ? 0.24 : 0.14));
      ctx.fillStyle = fres;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();

      // 7. the line of light along the horizon
      const rim = ctx.createLinearGradient(cx - R, 0, cx + R, 0);
      rim.addColorStop(0, rgba(accent, 0));
      rim.addColorStop(0.5, rgba(accent, pal.dark ? 1 : 0.9));
      rim.addColorStop(1, rgba(accent, 0));
      ctx.strokeStyle = rim;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = rgba(ink, 0.14);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, R - 1.5, 0, Math.PI * 2);
      ctx.stroke();

      // 8. city lights: metro specks, then the glow of each city (stronger on the night side)
      ctx.save();
      if (pal.dark) ctx.globalCompositeOperation = 'lighter';
      const sp = world.specks;
      const sr = clamp(R / 620, 0.7, 1.05);
      for (let i = 0; i < sp.length; i += 4) {
        project(view, sp[i], sp[i + 1], sp[i + 2], tmp);
        if (tmp[2] < 0.08) continue;
        const px = cx + R * tmp[0];
        const py = cy - R * tmp[1];
        if (py < top - 8 || py > h || px < 0 || px > w) continue;
        const night = 1 - smoothstep(-0.1, 0.3, sp[i] * sun[0] + sp[i + 1] * sun[1] + sp[i + 2] * sun[2]);
        const a = (0.22 + 0.7 * night) * sp[i + 3] * smoothstep(0.05, 0.5, tmp[2]);
        ctx.fillStyle = rgba(accent, a * (pal.dark ? 0.8 : 0.6));
        ctx.beginPath();
        ctx.arc(px, py, sr, 0, Math.PI * 2);
        ctx.fill();
      }
      const gs = clamp(R / 700, 0.75, 1.1);
      for (let i = 0; i < CITIES.length; i += 1) {
        const v = world.cityVec[i];
        project(view, v[0], v[1], v[2], tmp);
        if (tmp[2] < 0.05) continue;
        const px = cx + R * tmp[0];
        const py = cy - R * tmp[1];
        if (py < top - 10 || py > h + 10) continue;
        const night = 1 - smoothstep(-0.1, 0.3, dot3(v, sun));
        const tw = reduced ? 1 : 0.88 + 0.12 * Math.sin(s.t * 1.6 + i * 1.7);
        ctx.globalAlpha = clamp((0.3 + 0.7 * night) * tw * smoothstep(0.05, 0.45, tmp[2]), 0, 1);
        const size = (11 + CITIES[i].size * 7) * gs;
        ctx.drawImage(glow, px - size / 2, py - size / 2, size, size);
      }
      ctx.restore();

      // 9. threads: each answered call links to the one before it, arching over the planet
      ctx.lineWidth = 1.25;
      for (const th of s.threads) {
        const age = s.t - th.born;
        const grow = th.sticky ? 1 : clamp(age / 1.5, 0, 1);
        const a = world.cityVec[th.a];
        const b = world.cityVec[th.b];
        project(view, a[0], a[1], a[2], tmp);
        const za = tmp[2];
        const ax = cx + R * tmp[0];
        const ay = cy - R * tmp[1];
        project(view, b[0], b[1], b[2], tmp);
        const zb = tmp[2];
        const bx = cx + R * tmp[0];
        const by = cy - R * tmp[1];
        // a thread lives only while both of its cities face us, so it never ends in empty space
        const fade = (th.sticky ? 1 : 1 - smoothstep(6.5, 9.5, age)) * smoothstep(0.04, 0.3, Math.min(za, zb));
        if (fade <= 0.01) continue;
        const lift = 0.03 + 0.14 * (angularDistance(a, b) / Math.PI);
        const steps = 64;
        ctx.strokeStyle = rgba(info, 0.78 * fade);
        ctx.beginPath();
        let pen = false;
        let hx = 0;
        let hy = 0;
        for (let i = 0; i <= steps * grow; i += 1) {
          arcPoint(a, b, i / steps, lift, tmp);
          const x = tmp[0];
          const y = tmp[1];
          const z = tmp[2];
          // rotate the lifted point (arcPoint works in world space)
          project(view, x, y, z, tmp);
          if (!isVisible(tmp[0], tmp[1], tmp[2])) {
            pen = false;
            continue;
          }
          hx = cx + R * tmp[0];
          hy = cy - R * tmp[1];
          if (pen) ctx.lineTo(hx, hy);
          else ctx.moveTo(hx, hy);
          pen = true;
        }
        ctx.stroke();
        ctx.fillStyle = rgba(info, 0.9 * fade);
        ctx.beginPath();
        ctx.arc(ax, ay, 2.4, 0, Math.PI * 2);
        if (grow >= 1) {
          ctx.moveTo(bx + 2.4, by);
          ctx.arc(bx, by, 2.4, 0, Math.PI * 2);
        }
        ctx.fill();
        if (grow < 1 && pen) {
          ctx.fillStyle = rgba(info, 0.95 * fade);
          ctx.beginPath();
          ctx.arc(hx, hy, 2.6, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // 10. example calls: ripple at the city, a stem, a card
      ctx.font = `600 13.5px ${family}`;
      ctx.textBaseline = 'middle';
      for (const ac of s.calls) {
        const age = s.t - ac.start;
        const call = CALLS[ac.call];
        const ci = world.callCity[ac.call];
        const p = place(ci, spin);
        if (p.z < 0.15) continue;
        const appear = ac.sticky ? 1 : smoothstep(0, 0.4, age);
        const vanish = ac.sticky ? 1 : 1 - smoothstep(T_END, T_GONE, age);
        const alpha = appear * vanish * smoothstep(0.15, 0.4, p.z);
        if (alpha <= 0.01) continue;
        const stage = stageOf(age);
        const tone = stage === 'ringing' ? accent : stage === 'answered' ? info : success;
        const toneText = stage === 'ringing' ? pal.accentText : stage === 'answered' ? pal.infoText : pal.successText;

        // ripples
        if (!reduced) {
          const rings = stage === 'done' ? 1 : 2;
          for (let k = 0; k < rings; k += 1) {
            const ph = stage === 'done' ? clamp((age - T_ANSWER) / 1.4, 0, 1) : (age * 0.8 + k * 0.5) % 1;
            if (stage === 'done' && ph >= 1) continue;
            ctx.strokeStyle = rgba(tone, (1 - ph) * 0.75 * alpha);
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.arc(p.x, p.y, 5 + ph * 30, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
        ctx.fillStyle = rgba(bg, alpha);
        ctx.beginPath();
        ctx.arc(p.x, p.y, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = rgba(tone, alpha);
        ctx.beginPath();
        ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
        ctx.fill();

        // card
        const city = CITIES[ci].name;
        const stageLabel = stage === 'ringing' ? 'Ringing' : stage === 'answered' ? 'Answered' : call.outcome;
        ctx.font = `600 13.5px ${family}`;
        const w1 = ctx.measureText(city).width;
        ctx.font = `500 13.5px ${family}`;
        const w2 = ctx.measureText(`  ·  ${call.field}`).width;
        ctx.font = `600 12.5px ${family}`;
        const w3 = ctx.measureText(stageLabel).width + 20;
        const cw = Math.max(w1 + w2, w3) + 32;
        const cxl = clamp(p.x - cw / 2, 10, w - cw - 10);
        const cyt = p.y - STEM - CARD_H;
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = rgba(tone, 0.8);
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - 7);
        ctx.lineTo(p.x, cyt + CARD_H);
        ctx.stroke();
        ctx.shadowColor = rgba([0, 0, 0], pal.dark ? 0.55 : 0.16);
        ctx.shadowBlur = 22;
        ctx.shadowOffsetY = 8;
        roundRect(ctx, cxl, cyt, cw, CARD_H, 14);
        ctx.fillStyle = rgba(surface, 0.97);
        ctx.fill();
        ctx.shadowColor = 'transparent';
        ctx.shadowBlur = 0;
        ctx.shadowOffsetY = 0;
        ctx.strokeStyle = rgba(ink, 0.14);
        ctx.lineWidth = 1;
        roundRect(ctx, cxl, cyt, cw, CARD_H, 14);
        ctx.stroke();
        ctx.textAlign = 'left';
        ctx.font = `600 13.5px ${family}`;
        ctx.fillStyle = rgba(ink, 1);
        ctx.fillText(city, cxl + 15, cyt + 19);
        ctx.font = `500 13.5px ${family}`;
        ctx.fillStyle = rgba(pal.muted, 1);
        ctx.fillText(`  ·  ${call.field}`, cxl + 15 + w1, cyt + 19);
        ctx.fillStyle = rgba(tone, 1);
        ctx.beginPath();
        ctx.arc(cxl + 19, cyt + 39, 3.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.font = `600 12.5px ${family}`;
        ctx.fillStyle = rgba(toneText, 1);
        ctx.fillText(stageLabel, cxl + 30, cyt + 39);
        ctx.globalAlpha = 1;
      }
      ctx.textBaseline = 'alphabetic';

      // 11. the bottom edge melts into the next section
      const fade = ctx.createLinearGradient(0, h - (narrow ? 90 : 130), 0, h);
      fade.addColorStop(0, rgba(bg, 0));
      fade.addColorStop(1, rgba(bg, 1));
      ctx.fillStyle = fade;
      ctx.fillRect(0, h - (narrow ? 90 : 130), w, narrow ? 90 : 130);
    };

    /* ---- loop ---- */

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!dragging) advance(dt);
      draw();
      raf = requestAnimationFrame(tick);
    };
    const sync = () => {
      cancelAnimationFrame(raf);
      if (running && visible && !document.hidden) {
        s.calls = s.calls.filter((c) => !c.sticky);
        s.threads = s.threads.filter((c) => !c.sticky);
        last = performance.now();
        raf = requestAnimationFrame(tick);
      } else {
        if (reduced) settleStatic();
        draw();
      }
    };
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      family = getComputedStyle(canvas).fontFamily;
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ensureDots();
      if (reduced) settleStatic();
      draw();
    };

    /* ---- drag to turn ---- */

    const onDown = (e: PointerEvent) => {
      dragging = true;
      dragX = e.clientX;
      dragT = performance.now();
      s.velocity = 0;
      canvas.setPointerCapture(e.pointerId);
    };
    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      const now = performance.now();
      const dx = e.clientX - dragX;
      const deg = -(dx / geo().R) * (180 / Math.PI) * 1.15;
      s.offset += deg;
      const dtMs = Math.max(8, now - dragT);
      s.velocity = clamp((deg / dtMs) * 1000, -60, 60);
      dragX = e.clientX;
      dragT = now;
      if (!running) draw();
    };
    const onUp = (e: PointerEvent) => {
      if (!dragging) return;
      dragging = false;
      if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
      if (performance.now() - dragT > 90) s.velocity = 0;
    };

    const theme = new MutationObserver(() => {
      pal = readPalette();
      family = getComputedStyle(canvas).fontFamily;
      glow = makeGlow(mix(pal.accent, [255, 255, 255], pal.dark ? 0.55 : 0.1), pal.accent, 64);
      if (visible) draw();
    });
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-theme'] });
    const size = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(resize);
    size?.observe(canvas);
    const io =
      typeof IntersectionObserver === 'undefined'
        ? null
        : new IntersectionObserver(([entry]) => {
            visible = entry.isIntersecting;
            sync();
          });
    io?.observe(canvas);
    document.addEventListener('visibilitychange', sync);
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    resize();
    sync();

    return () => {
      cancelAnimationFrame(raf);
      theme.disconnect();
      size?.disconnect();
      io?.disconnect();
      document.removeEventListener('visibilitychange', sync);
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
    };
  }, [paused, reduced]);

  return (
    <section aria-labelledby="horizon-globe-title" lang="en" dir="ltr" className={`${sectionY} overflow-hidden bg-bg-primary`}>
      <div className={`${container} text-center`}>
        <p className={eyebrow}>Any field. Any hour. Anywhere.</p>
        <h2 id="horizon-globe-title" className={h2}>
          While one city sleeps, another one is calling.
        </h2>
        <p className={`${lead} mx-auto`}>
          Sarah picks up, asks the right questions and books the job, whatever your business does and whatever the time
          on the clock.
        </p>
      </div>
      <canvas
        ref={canvasRef}
        role="img"
        aria-label="A globe slowly turning. On it, example calls from many different fields ring, get answered and end in a booking."
        className="mt-2 block h-[500px] w-full cursor-grab touch-pan-y font-sans active:cursor-grabbing sm:h-[680px]"
      />
      <ul className="sr-only" aria-label="Example calls shown on the globe">
        {CALLS.map((c) => (
          <li key={`${c.city}-${c.field}`}>
            {CITY_NAME.get(c.city)}, {c.field}: {c.outcome}
          </li>
        ))}
      </ul>
      <div className={`${container} relative z-10 -mt-6 sm:-mt-10`}>
        <ul aria-label="Fields Vireek works in" className="mx-auto flex max-w-5xl flex-wrap justify-center gap-2.5">
          {FIELDS.map((field, i) => (
            <li
              key={field}
              className="inline-flex items-center gap-2 rounded-full border border-border bg-bg-secondary px-4 py-1.5 text-sm font-medium text-text-primary"
            >
              <span aria-hidden="true" className={`h-2 w-2 rounded-full ${TONES[toneAt(i)].dot}`} />
              {field}
            </li>
          ))}
          <li className="inline-flex items-center px-2 py-1.5 text-sm font-medium text-text-secondary">and every field in between</li>
        </ul>
        <div className="mt-7 flex flex-wrap items-center justify-center gap-x-6 gap-y-3">
          <p className="text-[13px] text-text-secondary">Example calls, not live customer data. Drag the globe to turn it.</p>
          {!reduced && (
            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              className="focus-ring inline-flex min-h-[44px] items-center gap-2 rounded-full border border-border bg-bg-primary px-5 text-sm font-semibold text-text-primary transition-colors hover:border-text-primary"
            >
              <svg aria-hidden="true" viewBox="0 0 16 16" className="h-3.5 w-3.5 fill-current">
                {paused ? <path d="M4 2.5v11l9-5.5z" /> : <path d="M4 2.5h3v11H4zM9 2.5h3v11H9z" />}
              </svg>
              {paused ? 'Play animation' : 'Pause animation'}
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
