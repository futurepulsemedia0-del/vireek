/**
 * Pure math for the homepage "cost of silence" calculator.
 *
 *   revenue lost / year = missed calls per week × 52 × (% that would have booked) × average job value
 *   recovered / year    = revenue lost × (% of those calls Sarah answers)
 *
 * Every input is the visitor's own — including the share Sarah answers, which is an adjustable assumption
 * and NOT a claim about Vireek's performance. This is an estimate, not a forecast.
 */
export interface SilenceInputs {
  missedPerWeek: number;
  jobValue: number; // currency units
  bookRatePercent: number; // 0–100
  answerRatePercent: number; // 0–100, assumption
}

export interface SilenceResult {
  lostPerYear: number;
  recoveredPerYear: number;
  lostPerMonth: number;
}

export const SILENCE_DEFAULTS: SilenceInputs = {
  missedPerWeek: 20,
  jobValue: 450,
  bookRatePercent: 40,
  answerRatePercent: 90,
};

const clamp = (n: number, min: number, max: number) =>
  Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : min;

export function calculateSilenceCost(input: SilenceInputs): SilenceResult {
  const missed = clamp(input.missedPerWeek, 0, 10_000);
  const value = clamp(input.jobValue, 0, 1_000_000);
  const book = clamp(input.bookRatePercent, 0, 100) / 100;
  const answer = clamp(input.answerRatePercent, 0, 100) / 100;

  const lostPerYear = missed * 52 * book * value;
  return { lostPerYear, recoveredPerYear: lostPerYear * answer, lostPerMonth: lostPerYear / 12 };
}
