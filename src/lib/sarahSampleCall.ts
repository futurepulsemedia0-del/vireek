/**
 * Types and pure helpers for the homepage "Sample call" player.
 * The data itself lives in sarahSampleCall.data.ts, which scripts/prepare-sample-call.mjs generates from a REAL,
 * consented recording. Nothing in this file contains or invents call content.
 */

export type SampleSpeaker = 'Sarah' | 'Caller';

export interface SampleCallLine {
  who: SampleSpeaker;
  text: string;
  /** Seconds from the start of the audio at which this line begins. */
  start: number;
}

export interface SampleCallData {
  /** Primary source, AAC in an .m4a container (plays everywhere). Must exist under /public. */
  src: string;
  /** Optional second source, Opus in .ogg (smaller; used by browsers that prefer it). */
  altSrc?: string;
  /** "m:ss", derived from durationSeconds by the generator. */
  durationLabel: string;
  durationSeconds: number;
  /** Waveform bar heights, integers 0..100, one per bar. Computed from the real audio by the generator. */
  peaks: readonly number[];
  /** Word-for-word transcript with start times. Required: audio alone is not accessible (WCAG 1.2.1). */
  transcript: readonly SampleCallLine[];
  /** YYYY-MM-DD the call was recorded. */
  recordedOn: string;
  /** The generator refuses to run without --consent, so a published clip always carries this flag. */
  consentConfirmed: true;
  /** Scripted demo with AI-generated voices. */
  synthetic?: boolean;
}

/** 83.4 -> "1:23" */
export function formatClock(totalSeconds: number): string {
  const s = Number.isFinite(totalSeconds) && totalSeconds > 0 ? Math.floor(totalSeconds) : 0;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`;
}

/** 83 -> "PT1M23S" (schema.org duration). */
export function isoDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  const m = Math.floor(s / 60);
  return `PT${m > 0 ? `${m}M` : ''}${s % 60}S`;
}

/** Index of the line being spoken at time t: the last line whose start <= t, or -1 before the first line. */
export function activeLineIndex(lines: readonly { start: number }[], t: number): number {
  let lo = 0;
  let hi = lines.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].start <= t) {
      found = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return found;
}

/** Structural problems in a clip; an empty array means the data is publishable. Used by the unit test. */
export function validateSampleCall(d: SampleCallData): string[] {
  const errors: string[] = [];
  if (!d.src.startsWith('/')) errors.push('src must be a site-relative path starting with "/"');
  if (!(d.durationSeconds >= 10 && d.durationSeconds <= 300)) errors.push('durationSeconds must be between 10 and 300');
  if (d.durationLabel !== formatClock(d.durationSeconds)) errors.push(`durationLabel must equal "${formatClock(d.durationSeconds)}"`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.recordedOn) || Number.isNaN(Date.parse(d.recordedOn))) errors.push('recordedOn must be YYYY-MM-DD');
  if (d.consentConfirmed !== true) errors.push('consentConfirmed must be true');
  if (d.peaks.length < 32 || d.peaks.length > 240) errors.push('peaks must hold 32..240 bars');
  if (d.peaks.some((p) => !Number.isInteger(p) || p < 0 || p > 100)) errors.push('every peak must be an integer 0..100');
  if (d.transcript.length < 2) errors.push('transcript needs at least 2 lines');
  let prev = -1;
  d.transcript.forEach((l, i) => {
    if (!l.text.trim()) errors.push(`transcript line ${i + 1} is empty`);
    if (l.who !== 'Sarah' && l.who !== 'Caller') errors.push(`transcript line ${i + 1} has an unknown speaker`);
    if (!(l.start >= 0 && l.start < d.durationSeconds)) errors.push(`transcript line ${i + 1} starts outside the audio`);
    if (l.start < prev) errors.push(`transcript line ${i + 1} starts before the previous line`);
    prev = l.start;
  });
  if (d.transcript.length > 0 && d.transcript[0].who !== 'Sarah') errors.push('the call must open with Sarah answering');
  return errors;
}
