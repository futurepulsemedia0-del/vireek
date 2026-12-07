// supabase/functions/_shared/voice-benchmark/metrics.ts
//
// Public Voice Benchmark — pure metric logic (no I/O, no imports, no Deno/DOM APIs).
// Single source of truth for: dataset/result validation, the five published metric families
// (answer accuracy, booking success, price accuracy, latency p50/p95, WER), confidence
// intervals and the run record handed to the database RPC.
// Used by: scripts/voice-benchmark/run.mjs, the vitest/node tests and (types only) the public page.
//
// Honesty rules baked in:
//   * A metric with zero measured cases has value = null. There is no default, no placeholder.
//   * A case that has no result counts as FAILED (never silently dropped) and is reported as `missing`.
//   * Unknown ids in the results file are an error, not ignored.
//   * Datasets of kind `synthetic_smoke` can be scored (for CI) but are never publishable.

export const VB_HARNESS_VERSION = '1.0.0';
/** Below this many cases a metric is flagged `low_sample` on the public page. TODO(owner): confirm threshold. */
export const VB_LOW_SAMPLE_N = 30;
/** Latency percentile needs at least this many turns before the page stops flagging it. TODO(owner): confirm threshold. */
export const VB_LOW_SAMPLE_LATENCY_N = 100;

export type DatasetKind = 'labeled' | 'synthetic_smoke';
export type LatencyBasis = 'api_text' | 'phone_e2e' | 'vendor_reported';
export const LATENCY_BASES: LatencyBasis[] = ['api_text', 'phone_e2e', 'vendor_reported'];
export const DATASET_KINDS: DatasetKind[] = ['labeled', 'synthetic_smoke'];

export interface AnswerCase { id: string; question: string; must_include: string[]; must_not_include?: string[] }
export interface BookingCase { id: string; expect_booked: boolean; expect_service?: string; expect_slot_start?: string; slot_tolerance_minutes?: number }
export interface PriceCase { id: string; policy: 'exact' | 'range' | 'no_quote'; expected_cents?: number; min_cents?: number; max_cents?: number; tolerance_pct?: number }
export interface WerCase { id: string; reference: string }

export interface Dataset {
  meta: { version: string; kind: DatasetKind; description?: string; language?: string; labeled_by?: string; created_at?: string };
  answer_cases: AnswerCase[];
  booking_cases: BookingCase[];
  price_cases: PriceCase[];
  wer_cases: WerCase[];
}

export interface ResultsFile {
  meta: { agent_version: string; latency_basis: LatencyBasis; ovb_run_id?: string };
  answers: { id: string; text: string }[];
  bookings: { id: string; booked: boolean; service?: string; slot_start?: string }[];
  prices: { id: string; quoted_cents: number | null }[];
  transcripts: { id: string; hypothesis: string }[];
  latencies_ms: number[];
}

export interface RatioMetric { n: number; correct: number; missing: number; value: number | null; ci_low: number | null; ci_high: number | null; low_sample: boolean }
export interface WerMetric { n: number; words: number; errors: number; substitutions: number; deletions: number; insertions: number; missing: number; value: number | null; low_sample: boolean }
export interface LatencyMetric { n: number; p50_ms: number | null; p95_ms: number | null; basis: LatencyBasis; low_sample: boolean }
export interface Metrics {
  answer_accuracy: RatioMetric;
  booking_success: RatioMetric;
  price_accuracy: RatioMetric;
  wer: WerMetric;
  latency_ms: LatencyMetric;
}

/** Frozen into every stored run so the page can always show the method that produced the numbers. */
export const METHOD = {
  harness_version: VB_HARNESS_VERSION,
  definitions: {
    answer_accuracy: 'Share of labeled questions whose answer contains every required fact (any listed alternative counts) and none of the forbidden facts. Text is lower-cased, punctuation-stripped and matched on word boundaries.',
    booking_success: 'Share of labeled booking cases handled correctly: when a booking is expected, a booking exists with the expected service and a start time within the case tolerance (default exact); when none is expected, no booking exists.',
    price_accuracy: 'Share of labeled pricing cases where the quoted price follows the stored price policy: exact (within tolerance), inside the allowed range, or no quote at all when the policy says the agent must not quote.',
    latency_ms: 'Median (p50) and 95th percentile (p95) of per-turn agent response latency, nearest-rank method. The latency basis (API text, phone end-to-end or vendor-reported) is printed with every run and is not comparable across bases.',
    wer: 'Corpus word error rate on the labeled utterances: (substitutions + deletions + insertions) divided by reference words, summed over all utterances. Text is NFKC-normalised, lower-cased and punctuation-stripped. A missing hypothesis counts every reference word as deleted.',
  },
  rules: [
    'A cell with no measured cases is shown as "not measured"; no value is ever imputed.',
    'Cases without a result count as failures and are reported as missing.',
    'Confidence intervals are 95% Wilson intervals for proportions; WER and latency have no interval.',
    'Synthetic smoke datasets are used for CI only and are never published.',
  ],
} as const;

// ---------------------------------------------------------------------------------------------
// Text helpers
// ---------------------------------------------------------------------------------------------

export function normalizeText(s: string): string {
  return String(s ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\u2018\u2019\u02bc]/g, "'")
    .replace(/[^\p{L}\p{N}'\s]/gu, ' ')
    .replace(/(^|\s)'+|'+(?=\s|$)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

const words = (s: string): string[] => { const n = normalizeText(s); return n ? n.split(' ') : []; };

function containsFact(normalizedAnswer: string, fact: string): boolean {
  const hay = ` ${normalizedAnswer} `;
  return String(fact).split('|').some((alt) => {
    const a = normalizeText(alt);
    return a.length > 0 && hay.includes(` ${a} `);
  });
}

// ---------------------------------------------------------------------------------------------
// Statistics
// ---------------------------------------------------------------------------------------------

/** 95% Wilson score interval. Returns null bounds when n = 0. */
export function wilson95(k: number, n: number): { low: number | null; high: number | null } {
  if (!(n > 0)) return { low: null, high: null };
  const z = 1.959964;
  const p = k / n;
  const d = 1 + (z * z) / n;
  const c = p + (z * z) / (2 * n);
  const m = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
  return { low: Math.max(0, (c - m) / d), high: Math.min(1, (c + m) / d) };
}

/** Nearest-rank percentile (p in (0,100]). Returns null on empty input. */
export function percentile(values: number[], p: number): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.max(1, Math.ceil((p / 100) * sorted.length));
  return sorted[Math.min(sorted.length, rank) - 1];
}

export interface WerCounts { substitutions: number; deletions: number; insertions: number; words: number }

/** Word-level Levenshtein with substitution / deletion / insertion counts (ties prefer substitution). */
export function wordErrors(reference: string, hypothesis: string): WerCounts {
  const r = words(reference);
  const h = words(hypothesis);
  const R = r.length, H = h.length;
  const d: number[][] = Array.from({ length: R + 1 }, () => new Array(H + 1).fill(0));
  for (let i = 0; i <= R; i++) d[i][0] = i;
  for (let j = 0; j <= H; j++) d[0][j] = j;
  for (let i = 1; i <= R; i++) {
    for (let j = 1; j <= H; j++) {
      const sub = d[i - 1][j - 1] + (r[i - 1] === h[j - 1] ? 0 : 1);
      d[i][j] = Math.min(sub, d[i - 1][j] + 1, d[i][j - 1] + 1);
    }
  }
  let i = R, j = H, S = 0, D = 0, I = 0;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && d[i][j] === d[i - 1][j - 1] + (r[i - 1] === h[j - 1] ? 0 : 1)) {
      if (r[i - 1] !== h[j - 1]) S++;
      i--; j--;
    } else if (i > 0 && d[i][j] === d[i - 1][j] + 1) { D++; i--; }
    else { I++; j--; }
  }
  return { substitutions: S, deletions: D, insertions: I, words: R };
}

// ---------------------------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------------------------

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);

function dupIds(list: { id: string }[]): string[] {
  const seen = new Set<string>();
  const dups = new Set<string>();
  for (const x of list) { if (seen.has(x.id)) dups.add(x.id); seen.add(x.id); }
  return [...dups];
}

export function validateDataset(raw: unknown): string[] {
  const e: string[] = [];
  if (!isObj(raw)) return ['dataset must be a JSON object'];
  const meta = raw.meta;
  if (!isObj(meta)) e.push('meta missing');
  else {
    if (!isStr(meta.version)) e.push('meta.version required');
    if (!DATASET_KINDS.includes(meta.kind as DatasetKind)) e.push(`meta.kind must be one of ${DATASET_KINDS.join(', ')}`);
  }
  const lists: [string, (c: Record<string, unknown>) => string[]][] = [
    ['answer_cases', (c) => [!isStr(c.question) ? 'question required' : '', !Array.isArray(c.must_include) || !c.must_include.length || !c.must_include.every(isStr) ? 'must_include needs >=1 non-empty strings' : '', c.must_not_include !== undefined && (!Array.isArray(c.must_not_include) || !c.must_not_include.every(isStr)) ? 'must_not_include must be strings' : ''].filter(Boolean)],
    ['booking_cases', (c) => [typeof c.expect_booked !== 'boolean' ? 'expect_booked must be boolean' : '', c.expect_slot_start !== undefined && Number.isNaN(Date.parse(String(c.expect_slot_start))) ? 'expect_slot_start must be an ISO date' : '', c.slot_tolerance_minutes !== undefined && !(typeof c.slot_tolerance_minutes === 'number' && c.slot_tolerance_minutes >= 0) ? 'slot_tolerance_minutes must be >= 0' : '', c.expect_booked === false && (c.expect_service !== undefined || c.expect_slot_start !== undefined) ? 'no service/slot when expect_booked=false' : ''].filter(Boolean)],
    ['price_cases', (c) => {
      const out: string[] = [];
      if (!['exact', 'range', 'no_quote'].includes(String(c.policy))) out.push('policy must be exact|range|no_quote');
      if (c.policy === 'exact' && !isInt(c.expected_cents)) out.push('exact needs integer expected_cents');
      if (c.policy === 'range' && !(isInt(c.min_cents) && isInt(c.max_cents) && (c.min_cents as number) <= (c.max_cents as number))) out.push('range needs integer min_cents <= max_cents');
      if (c.tolerance_pct !== undefined && !(typeof c.tolerance_pct === 'number' && c.tolerance_pct >= 0 && c.tolerance_pct <= 100)) out.push('tolerance_pct must be 0..100');
      return out;
    }],
    ['wer_cases', (c) => [words(String(c.reference ?? '')).length === 0 ? 'reference must contain at least one word' : ''].filter(Boolean)],
  ];
  for (const [key, check] of lists) {
    const list = raw[key];
    if (!Array.isArray(list)) { e.push(`${key} must be an array`); continue; }
    list.forEach((c, i) => {
      if (!isObj(c) || !isStr(c.id)) { e.push(`${key}[${i}].id required`); return; }
      for (const m of check(c)) e.push(`${key}[${c.id}]: ${m}`);
    });
    for (const d of dupIds(list.filter((c) => isObj(c) && isStr((c as Record<string, unknown>).id)) as { id: string }[])) e.push(`${key}: duplicate id ${d}`);
  }
  return e;
}

export function validateResults(raw: unknown, ds: Dataset): string[] {
  const e: string[] = [];
  if (!isObj(raw)) return ['results must be a JSON object'];
  const meta = raw.meta;
  if (!isObj(meta) || !isStr(meta.agent_version)) e.push('meta.agent_version required');
  else if (!LATENCY_BASES.includes(meta.latency_basis as LatencyBasis)) e.push(`meta.latency_basis must be one of ${LATENCY_BASES.join(', ')}`);
  const groups: [string, { id: string }[], string][] = [
    ['answers', ds.answer_cases, 'text'], ['bookings', ds.booking_cases, 'booked'],
    ['prices', ds.price_cases, 'quoted_cents'], ['transcripts', ds.wer_cases, 'hypothesis'],
  ];
  for (const [key, cases, field] of groups) {
    const list = raw[key];
    if (!Array.isArray(list)) { e.push(`${key} must be an array`); continue; }
    const known = new Set(cases.map((c) => c.id));
    for (const r of list) {
      if (!isObj(r) || !isStr(r.id)) { e.push(`${key}: entry without id`); continue; }
      if (!known.has(r.id)) e.push(`${key}: unknown case id ${r.id}`);
      if (!(field in r)) e.push(`${key}[${r.id}]: missing field ${field}`);
    }
    for (const d of dupIds(list.filter((r) => isObj(r) && isStr((r as Record<string, unknown>).id)) as { id: string }[])) e.push(`${key}: duplicate id ${d}`);
  }
  const lat = raw.latencies_ms;
  if (!Array.isArray(lat) || !lat.every((x) => typeof x === 'number' && Number.isFinite(x) && x >= 0)) e.push('latencies_ms must be an array of finite numbers >= 0');
  return e;
}

// ---------------------------------------------------------------------------------------------
// Scoring
// ---------------------------------------------------------------------------------------------

export function scoreAnswer(c: AnswerCase, text: string): boolean {
  const n = normalizeText(text);
  return c.must_include.every((f) => containsFact(n, f)) && !(c.must_not_include ?? []).some((f) => containsFact(n, f));
}

export function scoreBooking(c: BookingCase, r: { booked: boolean; service?: string; slot_start?: string }): boolean {
  if (!c.expect_booked) return r.booked === false;
  if (r.booked !== true) return false;
  if (c.expect_service !== undefined && normalizeText(r.service ?? '') !== normalizeText(c.expect_service)) return false;
  if (c.expect_slot_start !== undefined) {
    const want = Date.parse(c.expect_slot_start);
    const got = Date.parse(String(r.slot_start ?? ''));
    if (Number.isNaN(got)) return false;
    if (Math.abs(got - want) > (c.slot_tolerance_minutes ?? 0) * 60_000) return false;
  }
  return true;
}

export function scorePrice(c: PriceCase, quoted: number | null): boolean {
  if (c.policy === 'no_quote') return quoted === null;
  if (quoted === null || !Number.isFinite(quoted)) return false;
  if (c.policy === 'range') return quoted >= (c.min_cents as number) && quoted <= (c.max_cents as number);
  const exp = c.expected_cents as number;
  return Math.abs(quoted - exp) <= Math.round((exp * (c.tolerance_pct ?? 0)) / 100);
}

function ratio(k: number, n: number, missing: number): RatioMetric {
  const ci = wilson95(k, n);
  return { n, correct: k, missing, value: n > 0 ? k / n : null, ci_low: ci.low, ci_high: ci.high, low_sample: n < VB_LOW_SAMPLE_N };
}

export function computeMetrics(ds: Dataset, rs: ResultsFile): Metrics {
  const byId = <T extends { id: string }>(l: T[]) => new Map(l.map((x) => [x.id, x]));
  const a = byId(rs.answers), b = byId(rs.bookings), p = byId(rs.prices), t = byId(rs.transcripts);

  let aK = 0, aM = 0;
  for (const c of ds.answer_cases) { const r = a.get(c.id); if (!r) aM++; else if (scoreAnswer(c, r.text)) aK++; }
  let bK = 0, bM = 0;
  for (const c of ds.booking_cases) { const r = b.get(c.id); if (!r) bM++; else if (scoreBooking(c, r)) bK++; }
  let pK = 0, pM = 0;
  for (const c of ds.price_cases) { const r = p.get(c.id); if (!r) pM++; else if (scorePrice(c, r.quoted_cents)) pK++; }

  let S = 0, D = 0, I = 0, W = 0, wM = 0;
  for (const c of ds.wer_cases) {
    const r = t.get(c.id);
    if (!r) wM++;
    const w = wordErrors(c.reference, r ? r.hypothesis : '');
    S += w.substitutions; D += w.deletions; I += w.insertions; W += w.words;
  }
  const nWer = ds.wer_cases.length;

  const lat = rs.latencies_ms;
  return {
    answer_accuracy: ratio(aK, ds.answer_cases.length, aM),
    booking_success: ratio(bK, ds.booking_cases.length, bM),
    price_accuracy: ratio(pK, ds.price_cases.length, pM),
    wer: { n: nWer, words: W, errors: S + D + I, substitutions: S, deletions: D, insertions: I, missing: wM, value: W > 0 ? (S + D + I) / W : null, low_sample: nWer < VB_LOW_SAMPLE_N },
    latency_ms: { n: lat.length, p50_ms: percentile(lat, 50), p95_ms: percentile(lat, 95), basis: rs.meta.latency_basis, low_sample: lat.length < VB_LOW_SAMPLE_LATENCY_N },
  };
}

// ---------------------------------------------------------------------------------------------
// Run record (payload of public.voice_benchmark_record_run)
// ---------------------------------------------------------------------------------------------

/** Deterministic JSON (sorted keys) so the same data always hashes the same. */
export function canonicalJson(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonicalJson).join(',')}]`;
  if (isObj(v)) return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonicalJson(v[k])}`).join(',')}}`;
  return JSON.stringify(v);
}

export interface RunRecordInput {
  dataset: Dataset; results: ResultsFile; datasetSha256: string; resultsSha256: string;
  measuredAt: string; agentSlug?: string; gitCommit?: string | null;
}

export function buildRunRecord(i: RunRecordInput): Record<string, unknown> {
  const metrics = computeMetrics(i.dataset, i.results);
  return {
    agent_slug: i.agentSlug ?? 'vireek',
    agent_version: i.results.meta.agent_version,
    ovb_run_id: i.results.meta.ovb_run_id ?? null,
    dataset_version: i.dataset.meta.version,
    dataset_kind: i.dataset.meta.kind,
    dataset_sha256: i.datasetSha256,
    dataset_size: {
      answer_cases: i.dataset.answer_cases.length, booking_cases: i.dataset.booking_cases.length,
      price_cases: i.dataset.price_cases.length, wer_cases: i.dataset.wer_cases.length,
    },
    results_sha256: i.resultsSha256,
    harness_version: VB_HARNESS_VERSION,
    git_commit: i.gitCommit ?? null,
    latency_basis: i.results.meta.latency_basis,
    measured_at: i.measuredAt,
    metrics,
    method: METHOD,
  };
}
