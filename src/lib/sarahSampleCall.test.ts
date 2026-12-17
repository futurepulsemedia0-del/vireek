import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SAMPLE_CALL_DATA } from '@/lib/sarahSampleCall.data';
import { activeLineIndex, formatClock, isoDuration, validateSampleCall, type SampleCallData } from '@/lib/sarahSampleCall';

const publicFile = (src: string) => resolve(process.cwd(), 'public', src.replace(/^\//, ''));

const good: SampleCallData = {
  src: '/audio/sarah-sample-call.m4a',
  durationLabel: '1:23',
  durationSeconds: 83,
  recordedOn: '2026-12-10',
  consentConfirmed: true,
  peaks: Array.from({ length: 96 }, (_, i) => 10 + (i % 80)),
  transcript: [
    { who: 'Sarah', start: 1, text: 'a' },
    { who: 'Caller', start: 9, text: 'b' },
    { who: 'Sarah', start: 20.5, text: 'c' },
  ],
};

describe('sample call helpers', () => {
  it('formats clocks and ISO durations', () => {
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(83.4)).toBe('1:23');
    expect(formatClock(3725)).toBe('1:02:05');
    expect(formatClock(Number.NaN)).toBe('0:00');
    expect(isoDuration(83)).toBe('PT1M23S');
    expect(isoDuration(24)).toBe('PT24S');
  });

  it('finds the line being spoken', () => {
    expect(activeLineIndex(good.transcript, 0)).toBe(-1);
    expect(activeLineIndex(good.transcript, 1)).toBe(0);
    expect(activeLineIndex(good.transcript, 19.9)).toBe(1);
    expect(activeLineIndex(good.transcript, 999)).toBe(2);
    expect(activeLineIndex([], 5)).toBe(-1);
  });

  it('accepts well-formed data', () => {
    expect(validateSampleCall(good)).toEqual([]);
  });

  it('rejects the usual mistakes', () => {
    expect(validateSampleCall({ ...good, durationLabel: '9:99' })).not.toEqual([]);
    expect(validateSampleCall({ ...good, consentConfirmed: false as unknown as true })).not.toEqual([]);
    expect(validateSampleCall({ ...good, transcript: [good.transcript[1], good.transcript[0]] })).not.toEqual([]);
    expect(validateSampleCall({ ...good, transcript: [{ who: 'Sarah', start: 90, text: 'late' }, good.transcript[1]] })).not.toEqual([]);
    expect(validateSampleCall({ ...good, peaks: [1, 2, 3] })).not.toEqual([]);
    expect(validateSampleCall({ ...good, recordedOn: '10/12/2026' })).not.toEqual([]);
  });
});

describe('published sample call', () => {
  it('when set, is complete, consented and its files exist', () => {
    if (!SAMPLE_CALL_DATA) return; // no recording yet: nothing is published and nothing is faked
    expect(validateSampleCall(SAMPLE_CALL_DATA)).toEqual([]);
    expect(existsSync(publicFile(SAMPLE_CALL_DATA.src))).toBe(true);
    if (SAMPLE_CALL_DATA.altSrc) expect(existsSync(publicFile(SAMPLE_CALL_DATA.altSrc))).toBe(true);
  });
});
