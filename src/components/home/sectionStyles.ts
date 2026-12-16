/**
 * One grid, one spacing scale for every homepage section.
 * v6 "Canvas": the page is Anthropic ivory with solid black headings; colour arrives as solid blocks (BLOCKS, like
 * Anthropic's art tiles), tone chips/tiles (TONES) and brand buttons (ButtonLink: ink, cta, info, success).
 * Text on a block is the block's own colour (inherit) — never text-text-secondary.
 * All colours are design tokens (bg-*, text-*, border-*), so light and dark mode come for free.
 */
export const container = 'mx-auto w-full max-w-6xl px-5 sm:px-6';
export const sectionY = 'py-16 sm:py-24';
export const eyebrow = 'text-xs font-semibold uppercase tracking-[0.16em] text-text-primary';
export const h2 = 'mt-3 font-display text-3xl font-semibold leading-tight tracking-tight text-text-primary sm:text-4xl';
export const lead = 'mt-4 max-w-2xl text-base leading-relaxed text-text-secondary sm:text-lg';
export const panel = 'rounded-2xl border border-border bg-bg-secondary';
export const exampleChip =
  'inline-flex items-center rounded-full border border-border bg-bg-tertiary px-2.5 py-0.5 text-[0.6875rem] font-semibold uppercase tracking-wide text-text-secondary';
export const textLink =
  'focus-ring inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-text-primary underline decoration-border underline-offset-4 hover:decoration-text-primary';
/** Link that inherits the colour of the solid block it sits on. */
export const textLinkOnBlock =
  'focus-ring inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold underline underline-offset-4';

/**
 * Solid colour blocks. `box` carries the fill AND its text colour, so everything inside inherits a pairing the palette
 * solver already proves (Slate on Clay/Sky/Sage/Orange >= 5:1, white on Blurple 6.2:1). `tile` = a contrasting icon tile.
 */
export type Block = 'clay' | 'orange' | 'sky' | 'sage' | 'blurple' | 'ink';
export const BLOCKS: Record<Block, { box: string; tile: string }> = {
  clay: { box: 'bg-aurora-1 text-on-accent', tile: 'bg-surface-inverse text-on-inverse' },
  orange: { box: 'bg-aurora-2 text-on-accent', tile: 'bg-surface-inverse text-on-inverse' },
  sky: { box: 'bg-aurora-3 text-on-accent', tile: 'bg-surface-inverse text-on-inverse' },
  sage: { box: 'bg-aurora-4 text-on-accent', tile: 'bg-surface-inverse text-on-inverse' },
  blurple: { box: 'bg-cta text-on-cta', tile: 'bg-bg-secondary text-text-primary' },
  ink: { box: 'bg-surface-inverse text-on-inverse', tile: 'bg-accent text-on-accent' },
};

/** Soft tone chips and icon tiles. Whole class strings on purpose: Tailwind only generates classes it can read. */
export type Tone = 'accent' | 'cta' | 'info' | 'success' | 'warning' | 'danger';
export const TONES: Record<Tone, { tile: string; chip: string; dot: string; bar: string }> = {
  accent: { tile: 'bg-accent-subtle text-accent-text', chip: 'border-accent-subtle-border bg-accent-subtle', dot: 'bg-accent-graphic', bar: 'bg-accent-graphic' },
  cta: { tile: 'bg-cta-subtle text-cta-text', chip: 'border-cta-subtle-border bg-cta-subtle', dot: 'bg-cta-graphic', bar: 'bg-cta-graphic' },
  info: { tile: 'bg-info-subtle text-info-text', chip: 'border-info-subtle-border bg-info-subtle', dot: 'bg-info-graphic', bar: 'bg-info-graphic' },
  success: { tile: 'bg-success-subtle text-success-text', chip: 'border-success-subtle-border bg-success-subtle', dot: 'bg-success-graphic', bar: 'bg-success-graphic' },
  warning: { tile: 'bg-warning-subtle text-warning-text', chip: 'border-warning-subtle-border bg-warning-subtle', dot: 'bg-warning-graphic', bar: 'bg-warning-graphic' },
  danger: { tile: 'bg-danger-subtle text-danger-text', chip: 'border-danger-subtle-border bg-danger-subtle', dot: 'bg-danger-graphic', bar: 'bg-danger-graphic' },
};
/** Decorative rotation. `danger` is excluded on purpose: red must keep meaning "something is wrong". */
const TONE_CYCLE = ['accent', 'cta', 'info', 'success', 'warning'] as const satisfies readonly Tone[];
export const toneAt = (i: number): Tone => TONE_CYCLE[((i % TONE_CYCLE.length) + TONE_CYCLE.length) % TONE_CYCLE.length];

/** Black "ink" band (Anthropic footer / Vercel) with the brand glow. Text on it: text-on-inverse, text-on-inverse-muted. */
export const inkBand = 'relative isolate overflow-hidden bg-surface-inverse bg-ink-glow bg-noise text-on-inverse';
export const inkH2 = 'font-display text-3xl font-semibold leading-tight tracking-tight text-on-inverse sm:text-4xl lg:text-5xl';
