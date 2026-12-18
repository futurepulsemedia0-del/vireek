/**
 * onFill — pairs a SOLID semantic fill class with the text class that keeps WCAG 2.2 AA contrast (>= 4.5:1).
 * `text-white` is NOT safe on brand fills (accent 3.12, success 2.22, danger 3.57, warning 1.51).
 * The palette's on-<family> tokens are: accent 5.90 / info 4.70 / success 8.30 / warning 12.19 / danger 5.16 / cta 6.19 (light).
 */
const ON_FILL: Readonly<Record<string, string>> = {
  'bg-accent': 'text-on-accent',
  'bg-info': 'text-on-info',
  'bg-success': 'text-on-success',
  'bg-warning': 'text-on-warning',
  'bg-danger': 'text-on-danger',
  'bg-cta': 'text-on-cta',
  'bg-static-black': 'text-static-white',
};

/** Text class for a solid fill class. Returns '' for an unknown fill (never guesses a colour). */
export function onFillText(fillClass: string): string {
  return ON_FILL[fillClass.trim()] ?? '';
}

/** `"bg-accent"` -> `"bg-accent text-on-accent"`. */
export function filledChip(fillClass: string): string {
  const fill = fillClass.trim();
  const text = onFillText(fill);
  return text ? `${fill} ${text}` : fill;
}
