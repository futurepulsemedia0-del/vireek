// supabase/functions/_shared/lead-scoring/engine.ts
//
// Explainable lead PRIORITY score. PURE: no I/O, no clock reads (callers pass
// `now` when it matters), no dependencies. Shared by the `lead-scoring` edge
// function and the dashboard, and unit-tested in src/lib/leadScoring.test.ts.
//
// Model: each factor produces a "fit" in [0, 1] plus a plain-language reason.
// points_i = weight_i * fit_i;  score = round(100 * sum(points) / sum(weights)).
// Setting a weight to 0 removes the factor. Unknown data gets a neutral fit
// (cfg.unknownFit) and is labelled "no data" — never silently treated as good or bad.
//
// The DEFAULT numbers below are neutral STARTING VALUES, not findings.
// TODO(owner): tune them from the backtest (see backtest()) on your own history.
//
// Prior-customer facts must be computed AS OF the lead's creation time by the
// caller; otherwise backtests leak the outcome into the features.

export const MODEL_VERSION = "lead-priority-v1";

export type FactorKey = "source" | "response_time" | "trade" | "job_value" | "location_fit" | "repeat_customer";
export const FACTOR_KEYS: FactorKey[] = ["source", "response_time", "trade", "job_value", "location_fit", "repeat_customer"];
export type Grade = "hot" | "warm" | "cold";

export interface ScoringConfig {
  weights: Record<FactorKey, number>;
  /** lowercase source key -> fit 0..1; "default" applies to unlisted/missing sources. */
  sourceFit: Record<string, number>;
  /** trade key -> fit 0..1; "default" applies to unlisted trades; "other" to unclassified text. */
  tradeFit: Record<string, number>;
  /** trade key -> lowercase keywords searched in the requested service text. */
  tradeKeywords: Record<string, string[]>;
  /** Ascending by minutes: the first row whose `maxMinutes` >= the response time wins; slower than all -> `slowFit`. */
  responseTime: { steps: { maxMinutes: number; fit: number }[]; slowFit: number; noResponseAfterMinutes: number };
  /** Linear fit between lowCents (fit 0) and highCents (fit 1). */
  jobValue: { lowCents: number; highCents: number };
  /** Fit for 0, 1, 2+ prior jobs with the same customer. */
  repeatFit: [number, number, number];
  gradeCuts: { hot: number; warm: number };
  unknownFit: number;
}

export const DEFAULT_CONFIG: ScoringConfig = {
  weights: { source: 20, response_time: 20, trade: 15, job_value: 20, location_fit: 15, repeat_customer: 10 },
  sourceFit: { referral: 0.9, direct: 0.7, organic: 0.6, google_ads: 0.5, facebook_ads: 0.4, other: 0.3, default: 0.5 },
  tradeFit: { default: 0.5, other: 0.5 },
  tradeKeywords: {
    hvac: ["hvac", "heating", "cooling", "furnace", "air condition", "a/c", "ac ", "heat pump", "thermostat"],
    plumbing: ["plumb", "drain", "water heater", "leak", "toilet", "faucet", "sewer", "pipe"],
    electrical: ["electric", "outlet", "panel", "wiring", "breaker", "lighting", "generator"],
  },
  responseTime: {
    steps: [
      { maxMinutes: 5, fit: 1 },
      { maxMinutes: 30, fit: 0.8 },
      { maxMinutes: 120, fit: 0.5 },
      { maxMinutes: 1440, fit: 0.25 },
    ],
    slowFit: 0.05,
    noResponseAfterMinutes: 60,
  },
  jobValue: { lowCents: 10_000, highCents: 500_000 },
  repeatFit: [0, 0.7, 1],
  gradeCuts: { hot: 70, warm: 40 },
  unknownFit: 0.5,
};

export interface LeadInput {
  id?: string;
  createdAt: string;
  /** leads.source, else the originating call's lead_source. */
  source: string | null;
  serviceText: string | null;
  postalCode: string | null;
  /** First time WE responded (first_response_at ?? first_touched_at), if any. */
  firstResponseAt: string | null;
  /** Integer cents when a quote/estimate amount is known. */
  jobValueCents: number | null;
  /** Jobs for the same customer created strictly BEFORE this lead; null when no customer is linked. */
  priorJobs: number | null;
  /** Active ZIP-zone codes of the account (normalized). Empty = account has no ZIP zones. */
  serviceZips: ReadonlySet<string>;
}

export interface Reason {
  factor: FactorKey;
  label: string;
  weight: number;
  fit: number;
  points: number;
  maxPoints: number;
  known: boolean;
  detail: string;
}

export interface ScoreResult {
  score: number;
  grade: Grade;
  reasons: Reason[];
  modelVersion: string;
}

// ---------------------------------------------------------------------
// Config validation (untrusted JSON from the DB / UI)
// ---------------------------------------------------------------------

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const num = (v: unknown, lo: number, hi: number, fallback: number): number =>
  typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi ? v : fallback;
const key = (k: string) => k.trim().toLowerCase().slice(0, 40);

function fitMap(v: unknown, base: Record<string, number>): Record<string, number> {
  const out = { ...base };
  if (isObj(v)) {
    let n = 0;
    for (const [k, raw] of Object.entries(v)) {
      const kk = key(k);
      if (!kk || n++ >= 50) continue;
      if (typeof raw === "number" && Number.isFinite(raw) && raw >= 0 && raw <= 1) out[kk] = raw;
    }
  }
  return out;
}

/** Merge a stored partial config onto the defaults, clamping/ignoring anything invalid. Never throws. */
export function normalizeConfig(input: unknown): ScoringConfig {
  const d = DEFAULT_CONFIG;
  const i = isObj(input) ? input : {};
  const weights = { ...d.weights };
  if (isObj(i.weights)) for (const k of FACTOR_KEYS) weights[k] = num(i.weights[k], 0, 100, d.weights[k]);
  if (FACTOR_KEYS.every((k) => weights[k] === 0)) Object.assign(weights, d.weights); // all-zero is meaningless

  let keywords = d.tradeKeywords;
  if (isObj(i.tradeKeywords)) {
    keywords = {};
    for (const [t, list] of Object.entries(i.tradeKeywords).slice(0, 20)) {
      if (!Array.isArray(list)) continue;
      const words = list.filter((w): w is string => typeof w === "string").map((w) => w.toLowerCase().slice(0, 40)).filter(Boolean).slice(0, 30);
      if (key(t) && words.length) keywords[key(t)] = words;
    }
  }

  let steps = d.responseTime.steps;
  const rt = isObj(i.responseTime) ? i.responseTime : null;
  if (rt && Array.isArray(rt.steps)) {
    const parsed = rt.steps
      .filter(isObj)
      .map((s) => ({ maxMinutes: num(s.maxMinutes, 0, 525_600, -1), fit: num(s.fit, 0, 1, -1) }))
      .filter((s) => s.maxMinutes >= 0 && s.fit >= 0)
      .sort((a, b) => a.maxMinutes - b.maxMinutes)
      .slice(0, 10);
    if (parsed.length) steps = parsed;
  }

  const jv = isObj(i.jobValue) ? i.jobValue : {};
  let low = num(jv.lowCents, 0, 1e10, d.jobValue.lowCents);
  let high = num(jv.highCents, 0, 1e10, d.jobValue.highCents);
  if (high <= low) [low, high] = [d.jobValue.lowCents, d.jobValue.highCents];

  const rf = Array.isArray(i.repeatFit) && i.repeatFit.length === 3 ? i.repeatFit : null;
  const repeatFit: [number, number, number] = rf
    ? [num(rf[0], 0, 1, d.repeatFit[0]), num(rf[1], 0, 1, d.repeatFit[1]), num(rf[2], 0, 1, d.repeatFit[2])]
    : d.repeatFit;

  const gc = isObj(i.gradeCuts) ? i.gradeCuts : {};
  let hot = num(gc.hot, 1, 100, d.gradeCuts.hot);
  let warm = num(gc.warm, 0, 99, d.gradeCuts.warm);
  if (warm >= hot) [hot, warm] = [d.gradeCuts.hot, d.gradeCuts.warm];

  return {
    weights,
    sourceFit: fitMap(i.sourceFit, d.sourceFit),
    tradeFit: fitMap(i.tradeFit, d.tradeFit),
    tradeKeywords: keywords,
    responseTime: {
      steps,
      slowFit: num(rt?.slowFit, 0, 1, d.responseTime.slowFit),
      noResponseAfterMinutes: num(rt?.noResponseAfterMinutes, 1, 525_600, d.responseTime.noResponseAfterMinutes),
    },
    jobValue: { lowCents: low, highCents: high },
    repeatFit,
    gradeCuts: { hot, warm },
    unknownFit: num(i.unknownFit, 0, 1, d.unknownFit),
  };
}

/** Stable short hash of the effective config, stored with each score so it can be reproduced. */
export function configHash(cfg: ScoringConfig): string {
  const s = JSON.stringify(cfg, (_k, v) => (isObj(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v));
  let h = 0x811c9dc5;
  for (let n = 0; n < s.length; n++) {
    h ^= s.charCodeAt(n);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

// ---------------------------------------------------------------------
// Factor helpers
// ---------------------------------------------------------------------

/** US ZIP+4 -> ZIP5; everything else upper-cased with spaces/hyphens removed (Canadian etc.). */
export function normalizePostal(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.toUpperCase().replace(/[\s-]/g, "");
  if (!/^[A-Z0-9]{3,10}$/.test(s)) return null;
  return /^\d{9}$/.test(s) ? s.slice(0, 5) : s;
}

export function classifyTrade(text: string | null, cfg: ScoringConfig): string {
  const t = ` ${(text ?? "").toLowerCase()} `;
  if (t.trim()) for (const [trade, words] of Object.entries(cfg.tradeKeywords)) if (words.some((w) => t.includes(w))) return trade;
  return "other";
}

const minutesBetween = (a: string, b: string): number | null => {
  const x = Date.parse(a), y = Date.parse(b);
  return Number.isFinite(x) && Number.isFinite(y) ? (y - x) / 60_000 : null;
};

const fmtMinutes = (m: number): string => (m < 90 ? `${Math.round(m)} min` : m < 2880 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} days`);
const fmtMoney = (cents: number) => `$${Math.round(cents / 100).toLocaleString("en-US")}`;
const lookup = (map: Record<string, number>, k: string | null, fallbackKey = "default") => (k && k in map ? map[k] : map[fallbackKey] ?? 0.5);

type FactorOut = { fit: number; known: boolean; detail: string };

function sourceFactor(l: LeadInput, c: ScoringConfig): FactorOut {
  const s = l.source ? key(l.source) : null;
  if (!s) return { fit: lookup(c.sourceFit, null), known: false, detail: "No source recorded — default source fit used." };
  const listed = s in c.sourceFit;
  return { fit: lookup(c.sourceFit, s), known: true, detail: listed ? `Source “${s}” is weighted at ${Math.round(c.sourceFit[s] * 100)}%.` : `Source “${s}” isn’t configured — default source fit used.` };
}

function responseFactor(l: LeadInput, c: ScoringConfig, now: Date): FactorOut {
  const rt = c.responseTime;
  if (l.firstResponseAt) {
    const m = minutesBetween(l.createdAt, l.firstResponseAt);
    if (m === null || m < 0) return { fit: c.unknownFit, known: false, detail: "Response time couldn’t be measured (bad timestamps)." };
    const step = rt.steps.find((s) => m <= s.maxMinutes);
    return { fit: step ? step.fit : rt.slowFit, known: true, detail: `First response took ${fmtMinutes(m)}.` };
  }
  const age = minutesBetween(l.createdAt, now.toISOString());
  if (age === null) return { fit: c.unknownFit, known: false, detail: "No response yet and the lead age couldn’t be measured." };
  if (age < rt.noResponseAfterMinutes) return { fit: c.unknownFit, known: false, detail: `No response yet (lead is ${fmtMinutes(Math.max(age, 0))} old).` };
  return { fit: rt.slowFit, known: true, detail: `Still no response after ${fmtMinutes(age)}.` };
}

function tradeFactor(l: LeadInput, c: ScoringConfig): FactorOut {
  if (!l.serviceText || !l.serviceText.trim()) return { fit: c.unknownFit, known: false, detail: "No service requested — neutral." };
  const trade = classifyTrade(l.serviceText, c);
  return { fit: lookup(c.tradeFit, trade), known: true, detail: trade === "other" ? "Service didn’t match a configured trade." : `Requested service matches ${trade}.` };
}

function valueFactor(l: LeadInput, c: ScoringConfig): FactorOut {
  if (l.jobValueCents === null || !Number.isFinite(l.jobValueCents) || l.jobValueCents < 0) return { fit: c.unknownFit, known: false, detail: "No quote or estimate amount yet — neutral." };
  const { lowCents, highCents } = c.jobValue;
  const fit = Math.min(1, Math.max(0, (l.jobValueCents - lowCents) / (highCents - lowCents)));
  return { fit, known: true, detail: `Estimated value ${fmtMoney(l.jobValueCents)} (scale ${fmtMoney(lowCents)}–${fmtMoney(highCents)}).` };
}

function locationFactor(l: LeadInput, c: ScoringConfig): FactorOut {
  const z = normalizePostal(l.postalCode);
  if (!z) return { fit: c.unknownFit, known: false, detail: "No postal code on the lead — neutral." };
  if (l.serviceZips.size === 0) return { fit: c.unknownFit, known: false, detail: "No ZIP service zones configured — neutral." };
  return l.serviceZips.has(z)
    ? { fit: 1, known: true, detail: `${z} is inside a service area.` }
    : { fit: 0, known: true, detail: `${z} is outside every ZIP service area.` };
}

function repeatFactor(l: LeadInput, c: ScoringConfig): FactorOut {
  const n = l.priorJobs === null ? 0 : Math.max(0, Math.floor(l.priorJobs));
  const fit = c.repeatFit[Math.min(n, 2)];
  return { fit, known: true, detail: n === 0 ? "No previous jobs with this customer." : `${n} previous job${n === 1 ? "" : "s"} with this customer.` };
}

const LABEL: Record<FactorKey, string> = {
  source: "Lead source",
  response_time: "Response time",
  trade: "Trade / service",
  job_value: "Job value",
  location_fit: "Location fit",
  repeat_customer: "Repeat customer",
};

export function gradeFor(score: number, cuts: ScoringConfig["gradeCuts"]): Grade {
  return score >= cuts.hot ? "hot" : score >= cuts.warm ? "warm" : "cold";
}

/** The scoring function. Deterministic for (lead, cfg, now). */
export function scoreLead(lead: LeadInput, cfg: ScoringConfig = DEFAULT_CONFIG, now: Date = new Date()): ScoreResult {
  const outs: Record<FactorKey, FactorOut> = {
    source: sourceFactor(lead, cfg),
    response_time: responseFactor(lead, cfg, now),
    trade: tradeFactor(lead, cfg),
    job_value: valueFactor(lead, cfg),
    location_fit: locationFactor(lead, cfg),
    repeat_customer: repeatFactor(lead, cfg),
  };
  const totalWeight = FACTOR_KEYS.reduce((s, k) => s + cfg.weights[k], 0);
  const reasons: Reason[] = FACTOR_KEYS.filter((k) => cfg.weights[k] > 0).map((k) => {
    const w = cfg.weights[k];
    const o = outs[k];
    return {
      factor: k,
      label: LABEL[k],
      weight: w,
      fit: Math.round(o.fit * 1000) / 1000,
      points: Math.round(((w * o.fit) / totalWeight) * 1000) / 10,
      maxPoints: Math.round((w / totalWeight) * 1000) / 10,
      known: o.known,
      detail: o.detail,
    };
  });
  const raw = FACTOR_KEYS.reduce((s, k) => s + cfg.weights[k] * outs[k].fit, 0);
  const score = Math.max(0, Math.min(100, Math.round((100 * raw) / totalWeight)));
  return { score, grade: gradeFor(score, cfg.gradeCuts), reasons: reasons.sort((a, b) => b.points - a.points), modelVersion: MODEL_VERSION };
}

// ---------------------------------------------------------------------
// Backtest
// ---------------------------------------------------------------------

export interface BacktestSample {
  lead: LeadInput;
  /** Evaluate only leads whose outcome is settled; `won` is the realised outcome. */
  won: boolean;
}

export interface BacktestReport {
  n: number;
  wins: number;
  baseRate: number | null;
  auc: number | null;
  aucCI: [number, number] | null;
  reliable: boolean;
  warnings: string[];
  byGrade: Record<Grade, { n: number; wins: number; winRate: number | null }>;
  topQuartile: { n: number; winRate: number | null; liftVsRest: number | null };
  /** AUC with each factor removed; `delta` = auc - aucWithout (positive = the factor helps). */
  ablation: { factor: FactorKey; aucWithout: number | null; delta: number | null }[];
  bySource: { source: string; n: number; wins: number; winRate: number | null }[];
}

/** Mann–Whitney AUC with tie handling. null if either class is empty. */
export function auc(scores: number[], won: boolean[]): number | null {
  const idx = scores.map((s, i) => [s, i] as const).sort((a, b) => a[0] - b[0]);
  let rankSumPos = 0, pos = 0;
  for (let i = 0; i < idx.length; ) {
    let j = i;
    while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++;
    const avgRank = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) if (won[idx[k][1]]) { rankSumPos += avgRank; pos++; }
    i = j + 1;
  }
  const neg = scores.length - pos;
  if (pos === 0 || neg === 0) return null;
  return (rankSumPos - (pos * (pos + 1)) / 2) / (pos * neg);
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rate = (w: number, n: number) => (n ? Math.round((w / n) * 10_000) / 10_000 : null);
const r4 = (v: number | null) => (v === null ? null : Math.round(v * 10_000) / 10_000);

/**
 * Scores every settled lead with `cfg` and measures how well the score ranks wins above losses.
 * `now` should be the evaluation time; response-time reasons for unanswered leads depend on it.
 * Bootstrap CI is seeded, so the same inputs always give the same report.
 */
export function backtest(samples: BacktestSample[], cfg: ScoringConfig, now: Date, bootstrap = 200): BacktestReport {
  const n = samples.length;
  const won = samples.map((s) => s.won);
  const scored = samples.map((s) => scoreLead(s.lead, cfg, now));
  const scores = scored.map((s) => s.score);
  const wins = won.filter(Boolean).length;
  const warnings: string[] = [];
  if (n < 30) warnings.push(`Only ${n} settled leads — too few to trust.`);
  if (wins < 10 && n > 0) warnings.push(`Only ${wins} wins — too few to trust.`);
  if (n - wins < 10 && n > 0) warnings.push(`Only ${n - wins} losses — too few to trust.`);
  const reliable = warnings.length === 0;

  const byGrade = { hot: { n: 0, wins: 0, winRate: null as number | null }, warm: { n: 0, wins: 0, winRate: null as number | null }, cold: { n: 0, wins: 0, winRate: null as number | null } };
  scored.forEach((s, i) => { byGrade[s.grade].n++; if (won[i]) byGrade[s.grade].wins++; });
  for (const g of Object.values(byGrade)) g.winRate = rate(g.wins, g.n);

  const order = scores.map((s, i) => [s, i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  const q = Math.max(1, Math.ceil(n / 4));
  const topIdx = new Set(order.slice(0, q).map((x) => x[1]));
  const topWins = [...topIdx].filter((i) => won[i]).length;
  const restN = n - topIdx.size, restWins = wins - topWins;
  const topRate = rate(topWins, topIdx.size), restRate = rate(restWins, restN);

  const point = auc(scores, won);
  let ci: [number, number] | null = null;
  if (point !== null && n >= 2 && bootstrap > 0) {
    const rnd = mulberry32(20_270_415);
    const stats: number[] = [];
    for (let b = 0; b < bootstrap; b++) {
      const s2: number[] = [], w2: boolean[] = [];
      for (let k = 0; k < n; k++) { const j = Math.floor(rnd() * n); s2.push(scores[j]); w2.push(won[j]); }
      const a = auc(s2, w2);
      if (a !== null) stats.push(a);
    }
    stats.sort((x, y) => x - y);
    if (stats.length >= 20) ci = [r4(stats[Math.floor(stats.length * 0.025)]) as number, r4(stats[Math.min(stats.length - 1, Math.floor(stats.length * 0.975))]) as number];
  }

  const ablation = FACTOR_KEYS.filter((k) => cfg.weights[k] > 0).map((factor) => {
    const without = { ...cfg, weights: { ...cfg.weights, [factor]: 0 } };
    if (FACTOR_KEYS.every((k) => without.weights[k] === 0)) return { factor, aucWithout: null, delta: null };
    const a = auc(samples.map((s) => scoreLead(s.lead, without, now).score), won);
    return { factor, aucWithout: r4(a), delta: point !== null && a !== null ? r4(point - a) : null };
  });

  const seg = new Map<string, { n: number; wins: number }>();
  samples.forEach((s, i) => {
    const k = s.lead.source ? key(s.lead.source) : "(none)";
    const cur = seg.get(k) ?? { n: 0, wins: 0 };
    cur.n++; if (won[i]) cur.wins++;
    seg.set(k, cur);
  });

  return {
    n, wins, baseRate: rate(wins, n), auc: r4(point), aucCI: ci, reliable, warnings, byGrade,
    topQuartile: { n: topIdx.size, winRate: topRate, liftVsRest: topRate !== null && restRate ? Math.round((topRate / restRate) * 100) / 100 : null },
    ablation,
    bySource: [...seg.entries()].map(([source, v]) => ({ source, ...v, winRate: rate(v.wins, v.n) })).sort((a, b) => b.n - a.n).slice(0, 20),
  };
}
