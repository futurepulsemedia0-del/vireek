// Flag-gated measurement harness for the on-device inference spike.
//
// MEASUREMENT ONLY. It is engine-agnostic: no model, plugin or dependency is bundled here.
// A candidate engine (see docs/mobile/on-device-inference.md) is injected by the caller.
// Nothing in the production app imports this module. The gate is the flag
// `on_device_inference_spike` (default off); see src/hooks/useOnDeviceSpike.ts.

import { corpusWer, wordErrorRate, type WerResult } from './wer';
import { detectSafetyHazard } from './safetyTriageBaseline';

export const ON_DEVICE_SPIKE_FLAG = 'on_device_inference_spike';
export const SPIKE_DISCLAIMER = 'Measurement only. Not a production claim. Synthetic or consented clips only.';

export interface SpikeClip {
  id: string;
  lang: string;
  durationMs: number;
  /** Ground-truth transcript. */
  reference: string;
  /** Whether the reference contains a safety hazard (for the triage baseline). */
  hasSafetyHazard: boolean;
  /** Opaque handle the engine understands (file path, blob key, ...). Never uploaded by this module. */
  audioRef: string;
}

export interface TranscriptionEngine {
  name: string;
  /** Loads the model. Its duration is measured as cold-start. */
  load(): Promise<{ modelBytes: number | null }>;
  transcribe(clip: SpikeClip, signal: AbortSignal): Promise<string>;
  dispose?(): Promise<void>;
}

export class SpikeDisabledError extends Error {
  readonly code = 'SPIKE_DISABLED';
  constructor() {
    super(`On-device spike is disabled (flag "${ON_DEVICE_SPIKE_FLAG}" is off).`);
    this.name = 'SpikeDisabledError';
  }
}

export interface SpikeOptions {
  engine: TranscriptionEngine;
  clips: readonly SpikeClip[];
  /** Pass the evaluated flag value. The runner refuses to run when this is not exactly true. */
  enabled: boolean;
  perClipTimeoutMs?: number;
  /** Monotonic clock in ms. Injected for tests. */
  now?: () => number;
  /** Off by default: transcripts of technician speech can contain personal data. */
  includeTranscripts?: boolean;
}

export interface SpikeFailure { clipId: string; reason: 'timeout' | 'error' }

export interface LangBreakdown { clips: number; wer: number | null }

export interface SpikeReport {
  disclaimer: string;
  engine: string;
  clips: number;
  succeeded: number;
  failures: SpikeFailure[];
  loadMs: number;
  modelBytes: number | null;
  latencyMs: { p50: number | null; p95: number | null };
  /** Total transcription time / total audio time. Below 1 means faster than real time. */
  realTimeFactor: number | null;
  wer: number | null;
  werByLang: Record<string, LangBreakdown>;
  safetyTriage: { evaluated: number; hazardClips: number; hazardsFlagged: number; recall: number | null; falseAlarms: number; notCovered: number };
  transcripts?: Record<string, string>;
}

/** Nearest-rank percentile. */
export function percentile(values: readonly number[], p: number): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.ceil((p / 100) * s.length) - 1))];
}

async function withTimeout<T>(run: (signal: AbortSignal) => Promise<T>, ms: number): Promise<T> {
  const ctrl = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    // Reject first, then abort: an engine that rejects on abort must not win the race and hide the timeout.
    timer = setTimeout(() => { reject(new Error('timeout')); ctrl.abort(); }, ms);
  });
  try {
    return await Promise.race([run(ctrl.signal), timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function runSpike(opts: SpikeOptions): Promise<SpikeReport> {
  if (opts.enabled !== true) throw new SpikeDisabledError();
  const now = opts.now ?? (() => performance.now());
  const timeoutMs = opts.perClipTimeoutMs ?? 30_000;

  const t0 = now();
  const { modelBytes } = await opts.engine.load();
  const loadMs = now() - t0;

  const failures: SpikeFailure[] = [];
  const latencies: number[] = [];
  const wers: { lang: string; r: WerResult }[] = [];
  const transcripts: Record<string, string> = {};
  let audioMs = 0;
  let spentMs = 0;
  const triage = { evaluated: 0, hazardClips: 0, hazardsFlagged: 0, falseAlarms: 0, notCovered: 0 };

  try {
    for (const clip of opts.clips) {
      const start = now();
      let text: string;
      try {
        text = await withTimeout((signal) => opts.engine.transcribe(clip, signal), timeoutMs);
      } catch (e) {
        failures.push({ clipId: clip.id, reason: e instanceof Error && e.message === 'timeout' ? 'timeout' : 'error' });
        continue;
      }
      const elapsed = now() - start;
      latencies.push(elapsed);
      spentMs += elapsed;
      audioMs += clip.durationMs;
      wers.push({ lang: clip.lang, r: wordErrorRate(clip.reference, text, clip.lang) });
      if (opts.includeTranscripts) transcripts[clip.id] = text;

      const tri = detectSafetyHazard(text, clip.lang);
      if (!tri.covered) { triage.notCovered++; continue; }
      triage.evaluated++;
      if (clip.hasSafetyHazard) { triage.hazardClips++; if (tri.hazard) triage.hazardsFlagged++; }
      else if (tri.hazard) triage.falseAlarms++;
    }
  } finally {
    await opts.engine.dispose?.();
  }

  const werByLang: Record<string, LangBreakdown> = {};
  for (const lang of new Set(wers.map((w) => w.lang))) {
    const rs = wers.filter((w) => w.lang === lang).map((w) => w.r);
    werByLang[lang] = { clips: rs.length, wer: corpusWer(rs) };
  }

  return {
    disclaimer: SPIKE_DISCLAIMER,
    engine: opts.engine.name,
    clips: opts.clips.length,
    succeeded: wers.length,
    failures,
    loadMs,
    modelBytes,
    latencyMs: { p50: percentile(latencies, 50), p95: percentile(latencies, 95) },
    realTimeFactor: audioMs > 0 ? spentMs / audioMs : null,
    wer: corpusWer(wers.map((w) => w.r)),
    werByLang,
    safetyTriage: { ...triage, recall: triage.hazardClips > 0 ? triage.hazardsFlagged / triage.hazardClips : null },
    ...(opts.includeTranscripts ? { transcripts } : {}),
  };
}
