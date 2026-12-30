/** Returns whole cents, or null when the typed amount is not a positive USD value. */
export function parseAmountCents(input: string): number | null {
  const value = input.trim();
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(value)) return null;
  const cents = Math.round(Number(value) * 100);
  return cents > 0 && cents <= 100_000_000 ? cents : null;
}

export function costPerHireCents(totalCents: number, hires: number): number | null {
  return hires > 0 && totalCents > 0 ? Math.round(totalCents / hires) : null;
}
