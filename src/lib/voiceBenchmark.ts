/**
 * Public Voice Benchmark — client API + pure formatting helpers (/benchmarks/voice).
 * The page reads ONLY through the SECURITY DEFINER voice_benchmark_public_runs() RPC: drafts, synthetic datasets,
 * creator ids and unpublished runs never reach the browser. Metric maths lives in
 * supabase/functions/_shared/voice-benchmark/metrics.ts (shared with the harness and the tests).
 */

import { supabase } from '@/lib/supabase';
import {
  METHOD,
  type LatencyBasis,
  type LatencyMetric,
  type Metrics,
  type RatioMetric,
  type WerMetric,
} from '../../supabase/functions/_shared/voice-benchmark/metrics';

export { METHOD };
export type { LatencyBasis, LatencyMetric, Metrics, RatioMetric, WerMetric };

export interface PublishedRun {
  id: string;
  status: 'published';
  agent_slug: string;
  agent_version: string;
  dataset_version: string;
  dataset_sha256: string;
  dataset_size: Record<string, number>;
  results_sha256: string;
  harness_version: string;
  git_commit: string | null;
  latency_basis: LatencyBasis;
  measured_at: string;
  published_at: string;
  metrics: Metrics;
  method: { harness_version?: string; definitions?: Record<string, string>; rules?: string[] };
  ovb_run_id: string | null;
}

export interface RetractedRun {
  id: string;
  status: 'retracted';
  agent_slug: string;
  agent_version: string;
  dataset_version: string;
  measured_at: string;
  published_at: string;
  retracted_at: string;
  retraction_reason: string;
}

export type PublicRun = PublishedRun | RetractedRun;

export async function fetchPublicRuns(): Promise<PublicRun[]> {
  const { data, error } = await supabase.rpc('voice_benchmark_public_runs');
  if (error) throw new Error(error.message);
  return Array.isArray(data) ? (data as PublicRun[]) : [];
}

// ---- pure helpers -----------------------------------------------------------------------------

export const NOT_MEASURED = 'Not measured';

export const BASIS_LABEL: Record<LatencyBasis, string> = {
  api_text: 'API text turns (no telephony)',
  phone_e2e: 'Phone, end to end',
  vendor_reported: 'Vendor-reported',
};

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

export function fmtPct(v: number | null | undefined, digits = 1): string {
  return isNum(v) ? `${(v * 100).toFixed(digits)}%` : NOT_MEASURED;
}

export function fmtCi(m: Pick<RatioMetric, 'ci_low' | 'ci_high'>): string | null {
  return isNum(m.ci_low) && isNum(m.ci_high) ? `95% CI ${(m.ci_low * 100).toFixed(1)}–${(m.ci_high * 100).toFixed(1)}%` : null;
}

export function fmtMs(v: number | null | undefined): string {
  return isNum(v) ? `${Math.round(v).toLocaleString('en-US')} ms` : NOT_MEASURED;
}

export const shortHash = (h: string | null | undefined): string => (h ? `${h.slice(0, 10)}…` : '—');

/** UTC so server-rendered and client-rendered output agree. */
export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? '—'
    : d.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
}

export interface MetricRow {
  key: 'answer_accuracy' | 'booking_success' | 'price_accuracy' | 'wer' | 'latency_ms';
  label: string;
  result: string;
  detail: string | null;
  sample: string;
  measured: boolean;
  notes: string[];
}

const plural = (n: number, one: string, many: string) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;

function ratioRow(key: MetricRow['key'], label: string, m: RatioMetric | undefined): MetricRow {
  const n = m?.n ?? 0;
  const notes: string[] = [];
  if (n > 0 && m?.low_sample) notes.push('Small sample: read with caution.');
  if ((m?.missing ?? 0) > 0) notes.push(`${plural(m!.missing, 'case', 'cases')} had no result and count as failures.`);
  return {
    key, label, measured: n > 0,
    result: n > 0 ? fmtPct(m!.value) : NOT_MEASURED,
    detail: n > 0 ? fmtCi(m!) : null,
    sample: n > 0 ? plural(n, 'case', 'cases') : '—',
    notes,
  };
}

/** One row per published metric family. Anything without measured cases reads "Not measured" — never a number. */
export function metricRows(metrics: Metrics): MetricRow[] {
  const wer = metrics.wer;
  const lat = metrics.latency_ms;
  const werNotes: string[] = [];
  if ((wer?.n ?? 0) > 0 && wer.low_sample) werNotes.push('Small sample: read with caution.');
  if ((wer?.missing ?? 0) > 0) werNotes.push(`${plural(wer.missing, 'utterance', 'utterances')} had no transcript and count as fully deleted.`);
  const latNotes: string[] = [];
  if ((lat?.n ?? 0) > 0) {
    latNotes.push(`Basis: ${BASIS_LABEL[lat.basis] ?? lat.basis}.`);
    if (lat.low_sample) latNotes.push('Small sample: the p95 is especially unstable.');
  }
  return [
    ratioRow('answer_accuracy', 'Answer accuracy', metrics.answer_accuracy),
    ratioRow('booking_success', 'Booking success', metrics.booking_success),
    ratioRow('price_accuracy', 'Price accuracy', metrics.price_accuracy),
    {
      key: 'wer', label: 'Word error rate (lower is better)', measured: (wer?.n ?? 0) > 0,
      result: (wer?.n ?? 0) > 0 ? fmtPct(wer.value) : NOT_MEASURED, detail: null,
      sample: (wer?.n ?? 0) > 0 ? `${plural(wer.n, 'utterance', 'utterances')} · ${plural(wer.words, 'word', 'words')}` : '—',
      notes: werNotes,
    },
    {
      key: 'latency_ms', label: 'Response latency, p50 / p95', measured: (lat?.n ?? 0) > 0,
      result: (lat?.n ?? 0) > 0 ? `${fmtMs(lat.p50_ms)} / ${fmtMs(lat.p95_ms)}` : NOT_MEASURED, detail: null,
      sample: (lat?.n ?? 0) > 0 ? plural(lat.n, 'turn', 'turns') : '—',
      notes: latNotes,
    },
  ];
}

export const isPublished = (r: PublicRun): r is PublishedRun => r.status === 'published';
