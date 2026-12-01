// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { detectSafetyHazard, SAFETY_TRIAGE_LANGS } from './safetyTriageBaseline';
import { DICTATIONS } from '../voiceLog/eval/dictations';

describe('detectSafetyHazard', () => {
  it('flags English and Spanish hazards', () => {
    expect(detectSafetyHazard('I smell gas near the furnace', 'en').hazard).toBe(true);
    expect(detectSafetyHazard('There is a Carbon Monoxide reading', 'en').hazard).toBe(true);
    expect(detectSafetyHazard('huele a gas cerca del calentador', 'es').hazard).toBe(true);
    expect(detectSafetyHazard('lectura de monóxido de carbono', 'es').hazard).toBe(true);
  });
  it('does not flag routine findings', () => {
    expect(detectSafetyHazard('the run capacitor is bad', 'en').hazard).toBe(false);
    expect(detectSafetyHazard('el filtro de aire está muy sucio', 'es').hazard).toBe(false);
  });
  it('reports "not covered" instead of "safe" for other languages', () => {
    const r = detectSafetyHazard('بوی گاز می‌آید', 'fa');
    expect(r.covered).toBe(false);
    expect(r.hazard).toBe(false);
    expect(detectSafetyHazard('Es riecht nach Gas', 'de').covered).toBe(false);
  });
  it('over-flags negation on purpose (fail-safe, documented limit)', () => {
    expect(detectSafetyHazard('no gas leak found', 'en').hazard).toBe(true);
  });
});

// Circular by construction: the fixture is templated text and the baseline was written with the
// same domain in mind. This proves the plumbing and a floor on text, NOT accuracy on real audio.
describe('baseline vs the 100 labeled synthetic dictations (text only)', () => {
  const covered = DICTATIONS.filter((d) => (SAFETY_TRIAGE_LANGS as readonly string[]).includes(d.lang));
  it('has zero missed hazards and zero false alarms on covered languages', () => {
    expect(covered.length).toBeGreaterThan(0);
    for (const d of covered) {
      expect(detectSafetyHazard(d.text, d.lang).hazard).toBe(d.expected.safety.length > 0);
    }
  });
});
