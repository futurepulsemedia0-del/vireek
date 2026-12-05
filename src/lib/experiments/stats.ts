// Field experiments — numerical primitives. PURE: no I/O, no Date, no Math.random.
// Shared by the browser, edge functions (Deno) and scripts (Node), so relative imports use explicit `.ts`.

/** Complementary error function, double precision (series for small x, continued fraction for the tail). */
export function erfc(x: number): number {
  if (Number.isNaN(x)) return NaN;
  if (x < 0) return 2 - erfc(-x);
  if (x < 2.5) {
    let term = x;
    let sum = x;
    for (let n = 1; n < 200; n++) {
      term *= (-x * x) / n;
      const add = term / (2 * n + 1);
      sum += add;
      if (Math.abs(add) < 1e-17 * Math.abs(sum)) break;
    }
    return 1 - (2 / Math.sqrt(Math.PI)) * sum;
  }
  // Continued fraction (backward): erfc(x) = e^{-x^2}/sqrt(pi) * 1/(x + (1/2)/(x + 1/(x + (3/2)/(x + ...))))
  let f = x;
  for (let k = 80; k >= 1; k--) f = x + (k / 2) / f;
  return Math.exp(-x * x) / (Math.sqrt(Math.PI) * f);
}

export function normalCdf(z: number): number {
  return 0.5 * erfc(-z / Math.SQRT2);
}
export function normalPdf(z: number): number {
  return Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI);
}

/** Inverse normal CDF (Acklam) + one Halley refinement step (~1e-15). */
export function normalInv(p: number): number {
  if (!(p > 0 && p < 1)) {
    if (p === 0) return -Infinity;
    if (p === 1) return Infinity;
    return NaN;
  }
  const a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.38357751867269e2, -3.066479806614716e1, 2.506628277459239];
  const b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1];
  const c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416];
  const pl = 0.02425;
  let x: number;
  if (p < pl) {
    const q = Math.sqrt(-2 * Math.log(p));
    x = (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  } else if (p > 1 - pl) {
    const q = Math.sqrt(-2 * Math.log(1 - p));
    x = -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  } else {
    const q = p - 0.5;
    const r = q * q;
    x = ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  }
  const e = normalCdf(x) - p;
  const u = e * Math.sqrt(2 * Math.PI) * Math.exp((x * x) / 2);
  return x - u / (1 + (x * u) / 2);
}

// ---------------------------------------------------------------------------------------------------------------
// Student t (few clusters => the normal approximation is anti-conservative)
// ---------------------------------------------------------------------------------------------------------------

function lgamma(x: number): number {
  const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  let y = x;
  let tmp = x + 5.5;
  tmp -= (x + 0.5) * Math.log(tmp);
  let ser = 1.000000000190015;
  for (let j = 0; j < 6; j++) ser += c[j] / ++y;
  return -tmp + Math.log((2.5066282746310005 * ser) / x);
}

function betaCF(a: number, b: number, x: number): number {
  const TINY = 1e-300;
  let c = 1;
  let d = 1 - ((a + b) * x) / (a + 1);
  if (Math.abs(d) < TINY) d = TINY;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= 300; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((a + m2 - 1) * (a + m2));
    d = 1 + aa * d; if (Math.abs(d) < TINY) d = TINY;
    c = 1 + aa / c; if (Math.abs(c) < TINY) c = TINY;
    d = 1 / d; h *= d * c;
    aa = (-(a + m) * (a + b + m) * x) / ((a + m2) * (a + m2 + 1));
    d = 1 + aa * d; if (Math.abs(d) < TINY) d = TINY;
    c = 1 + aa / c; if (Math.abs(c) < TINY) c = TINY;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 1e-15) break;
  }
  return h;
}

/** Regularized incomplete beta I_x(a,b). */
export function incBeta(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  return x < (a + 1) / (a + b + 2) ? (bt * betaCF(a, b, x)) / a : 1 - (bt * betaCF(b, a, 1 - x)) / b;
}

/** Two-sided tail P(|T_df| >= |t|). */
export function tTwoSidedP(t: number, df: number): number {
  if (!(df > 0)) return NaN;
  if (!Number.isFinite(t)) return 0;
  return incBeta(df / (df + t * t), df / 2, 0.5);
}
export function tCdf(t: number, df: number): number {
  const half = 0.5 * tTwoSidedP(t, df);
  return t >= 0 ? 1 - half : half;
}
/** Quantile of Student t (bisection on tCdf; df >= 1). */
export function tQuantile(p: number, df: number): number {
  if (!(p > 0 && p < 1)) return p === 0 ? -Infinity : p === 1 ? Infinity : NaN;
  let lo = -1e3, hi = 1e3;
  for (let i = 0; i < 200; i++) { const mid = (lo + hi) / 2; if (tCdf(mid, df) < p) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}
/** Normal-scale statistic with the same tail probability as the t statistic: keeps the group-sequential boundaries valid for small G. */
export function normalEquivalent(t: number, df: number): number {
  if (!Number.isFinite(t)) return t;
  const lower = t >= 0 ? 1 - 0.5 * tTwoSidedP(t, df) : 0.5 * tTwoSidedP(t, df);
  return normalInv(Math.min(1 - 1e-16, Math.max(1e-16, lower)));
}

// ---------------------------------------------------------------------------------------------------------------
// Small dense linear algebra (p is tiny: intercept + arm + a handful of covariates)
// ---------------------------------------------------------------------------------------------------------------

export type Matrix = number[][];

export function invert(m: Matrix): Matrix | null {
  const n = m.length;
  const a = m.map((row, i) => [...row, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(a[r][col]) > Math.abs(a[piv][col])) piv = r;
    if (Math.abs(a[piv][col]) < 1e-12) return null; // singular / collinear
    [a[col], a[piv]] = [a[piv], a[col]];
    const d = a[col][col];
    for (let j = 0; j < 2 * n; j++) a[col][j] /= d;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = a[r][col];
      if (f === 0) continue;
      for (let j = 0; j < 2 * n; j++) a[r][j] -= f * a[col][j];
    }
  }
  return a.map((row) => row.slice(n));
}

const mul = (A: Matrix, B: Matrix): Matrix =>
  A.map((row) => B[0].map((_, j) => row.reduce((s, v, k) => s + v * B[k][j], 0)));

// ---------------------------------------------------------------------------------------------------------------
// Cluster-robust regression (CR1 sandwich)
// ---------------------------------------------------------------------------------------------------------------

export interface RegressionFit {
  beta: number[];
  se: number[];
  /** Number of clusters G and observations n actually used. */
  clusters: number;
  n: number;
}

/**
 * OLS (Z = X) or just-identified IV (Z != X) with a cluster-robust covariance:
 *   V = c * (Z'X)^-1 [ sum_g Z_g' e_g e_g' Z_g ] (X'Z)^-1,   c = G/(G-1) * (n-1)/(n-p)   (Stata "CR1").
 * Returns null when the design is singular or there are fewer than 2 clusters.
 */
export function clusterRegression(X: Matrix, y: number[], cluster: string[], Z: Matrix = X): RegressionFit | null {
  const n = y.length;
  const p = X[0]?.length ?? 0;
  if (n <= p || p === 0) return null;
  const ZtX = Z[0].map((_, i) => X[0].map((__, j) => Z.reduce((s, row, k) => s + row[i] * X[k][j], 0)));
  const inv = invert(ZtX);
  if (!inv) return null;
  const Zty = Z[0].map((_, i) => Z.reduce((s, row, k) => s + row[i] * y[k], 0));
  const beta = inv.map((row) => row.reduce((s, v, k) => s + v * Zty[k], 0));
  const e = y.map((yi, k) => yi - X[k].reduce((s, v, j) => s + v * beta[j], 0));
  const groups = new Map<string, number[]>();
  cluster.forEach((c, k) => {
    const list = groups.get(c);
    if (list) list.push(k);
    else groups.set(c, [k]);
  });
  const G = groups.size;
  if (G < 2) return null;
  const meat: Matrix = Array.from({ length: p }, () => new Array(p).fill(0));
  for (const idx of groups.values()) {
    const s = new Array(p).fill(0);
    for (const k of idx) for (let j = 0; j < p; j++) s[j] += Z[k][j] * e[k];
    for (let i = 0; i < p; i++) for (let j = 0; j < p; j++) meat[i][j] += s[i] * s[j];
  }
  const XtZ = inv.length ? invert(X[0].map((_, i) => Z[0].map((__, j) => X.reduce((s, row, k) => s + row[i] * Z[k][j], 0)))) : null;
  if (!XtZ) return null;
  const c = (G / (G - 1)) * ((n - 1) / (n - p));
  const V = mul(mul(inv, meat), XtZ).map((row) => row.map((v) => v * c));
  return { beta, se: V.map((row, i) => Math.sqrt(Math.max(0, row[i]))), clusters: G, n };
}

// ---------------------------------------------------------------------------------------------------------------
// Group-sequential boundaries: Lan–DeMets alpha spending with the O'Brien–Fleming-type spending function
// ---------------------------------------------------------------------------------------------------------------

/** alpha*(t) = 2 - 2*Phi(z_{alpha/2} / sqrt(t)): two-sided cumulative alpha spent at information fraction t. */
export function obfSpent(t: number, alpha: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return alpha;
  return 2 - 2 * normalCdf(normalInv(1 - alpha / 2) / Math.sqrt(t));
}

/**
 * Two-sided critical values c_1..c_K (on the Z scale) for looks at information fractions `ts` (increasing, last <= 1).
 * Exact up to numerical integration: the joint law of (Z_1..Z_K) is the canonical one (independent increments of
 * S = Z*sqrt(t)); each c_k is found by bisection so the probability of FIRST crossing at look k equals the alpha
 * spent between looks k-1 and k. Assumption: independent increments (asymptotically true for ITT mean differences;
 * the simulation harness checks it empirically under clustering).
 */
export function obfBoundaries(ts: number[], alpha: number, gridPoints = 600): number[] {
  const bounds: number[] = [];
  let prevSpent = 0;
  let grid: { s: number[]; f: number[]; h: number } | null = null;
  let prevT = 0;
  for (let k = 0; k < ts.length; k++) {
    const t = ts[k];
    const spent = obfSpent(t, alpha);
    const target = spent - prevSpent;
    const dt = t - prevT;
    const cross = (c: number): number => {
      const b = c * Math.sqrt(t);
      if (!grid) return 2 * (1 - normalCdf(c));
      const sd = Math.sqrt(dt);
      let tot = 0;
      for (let i = 0; i < grid.s.length; i++) {
        const w = i === 0 || i === grid.s.length - 1 ? 0.5 : 1;
        tot += w * grid.f[i] * (normalCdf((-b - grid.s[i]) / sd) + 1 - normalCdf((b - grid.s[i]) / sd));
      }
      return tot * grid.h;
    };
    let lo = 0.5;
    let hi = 40;
    if (target <= 1e-15) {
      bounds.push(Infinity);
    } else {
      for (let it = 0; it < 80; it++) {
        const mid = (lo + hi) / 2;
        if (cross(mid) > target) lo = mid;
        else hi = mid;
      }
      bounds.push((lo + hi) / 2);
    }
    // Propagate the continuation density to look k.
    const c = bounds[k];
    if (k < ts.length - 1) {
      const b = Number.isFinite(c) ? c * Math.sqrt(t) : 12 * Math.sqrt(t);
      const s: number[] = [];
      const h = (2 * b) / (gridPoints - 1);
      for (let i = 0; i < gridPoints; i++) s.push(-b + i * h);
      let f: number[];
      if (!grid) {
        const sd = Math.sqrt(t);
        f = s.map((v) => normalPdf(v / sd) / sd);
      } else {
        const sd = Math.sqrt(dt);
        f = s.map((sn) => {
          let tot = 0;
          for (let i = 0; i < grid!.s.length; i++) {
            const w = i === 0 || i === grid!.s.length - 1 ? 0.5 : 1;
            tot += w * grid!.f[i] * normalPdf((sn - grid!.s[i]) / sd) / sd;
          }
          return tot * grid!.h;
        });
      }
      grid = { s, f, h };
    }
    prevSpent = spent;
    prevT = t;
  }
  return bounds;
}

/** P(final Z crosses c_K | current S_k = z_k sqrt(t_k)) under drift `theta` (expected Z at t = 1). */
export function conditionalPower(zNow: number, t: number, cFinal: number, theta: number): number {
  if (t >= 1) return zNow >= cFinal ? 1 : 0;
  const s = zNow * Math.sqrt(t);
  return 1 - normalCdf((cFinal - s - theta * (1 - t)) / Math.sqrt(1 - t));
}

// ---------------------------------------------------------------------------------------------------------------
// Multiplicity and meta-analysis
// ---------------------------------------------------------------------------------------------------------------

/** Holm step-down adjusted p-values (same order as input). Controls family-wise error. */
export function holmAdjust(p: number[]): number[] {
  const m = p.length;
  const order = p.map((v, i) => [v, i] as const).sort((a, b) => a[0] - b[0]);
  const out = new Array<number>(m);
  let running = 0;
  order.forEach(([v, i], rank) => {
    running = Math.max(running, Math.min(1, (m - rank) * v));
    out[i] = running;
  });
  return out;
}

export interface MetaResult {
  k: number;
  pooled: number;
  se: number;
  ci: [number, number];
  tau2: number;
  i2: number;
  q: number;
}

/** DerSimonian–Laird random effects with the Hartung–Knapp-free normal interval (k is small -> reported as wide). */
export function randomEffects(effects: { est: number; se: number }[]): MetaResult | null {
  const k = effects.length;
  if (k < 2 || effects.some((e) => !(e.se > 0) || !Number.isFinite(e.est))) return null;
  const w = effects.map((e) => 1 / (e.se * e.se));
  const sw = w.reduce((a, b) => a + b, 0);
  const fixed = effects.reduce((s, e, i) => s + w[i] * e.est, 0) / sw;
  const q = effects.reduce((s, e, i) => s + w[i] * (e.est - fixed) ** 2, 0);
  const c = sw - w.reduce((s, v) => s + v * v, 0) / sw;
  const tau2 = Math.max(0, (q - (k - 1)) / c);
  const wr = effects.map((e) => 1 / (e.se * e.se + tau2));
  const swr = wr.reduce((a, b) => a + b, 0);
  const pooled = effects.reduce((s, e, i) => s + wr[i] * e.est, 0) / swr;
  const se = Math.sqrt(1 / swr);
  const z = normalInv(0.975);
  return { k, pooled, se, ci: [pooled - z * se, pooled + z * se], tau2, i2: q > 0 ? Math.max(0, (q - (k - 1)) / q) : 0, q };
}
