/**
 * Content for /brand. Lives under components/brand/ because logo colours are brand artwork:
 * the hex values below are the fills inside the files in public/brand/.
 */
export const INK = '#141413'; // color-ok: logo artwork colour
export const PAPER = '#FAF9F5'; // color-ok: logo artwork colour
export const NIGHT = '#0D0D0D'; // color-ok: logo artwork colour
export const WHITE = '#FFFFFF'; // color-ok: logo artwork colour

export const LOGO_COLORS = [
  { name: 'Ink', hex: INK, use: 'Wordmark and symbol on light backgrounds.' },
  { name: 'Paper', hex: PAPER, use: 'Reversed wordmark, and the ground of the app tile.' },
  { name: 'Night', hex: NIGHT, use: 'The mark inside the tile and the lockups.' },
  { name: 'White', hex: WHITE, use: 'One-colour version for dark photography.' },
] as const;

export interface LogoAsset {
  id: string;
  title: string;
  use: string;
  file: string;
  /** Intrinsic artwork size, used for layout and PNG export. */
  width: number;
  height: number;
  ground: string;
  display: number;
}

const asset = (id: string, title: string, use: string, width: number, height: number, display: number, ground: string = PAPER): LogoAsset => ({
  id, title, use, width, height, display, ground, file: `/brand/vireek-${id}.svg`,
});

export const LOGO_ASSETS: readonly LogoAsset[] = [
  asset('wordmark-color', 'Wordmark', 'The default. Use it wherever there is room.', 560, 120, 220),
  asset('wordmark-reverse', 'Wordmark, reversed', 'For dark backgrounds.', 560, 120, 220, INK),
  asset('wordmark-white', 'Wordmark, white', 'For dark photography with enough contrast.', 560, 120, 220, NIGHT),
  asset('symbol-color', 'Symbol', 'For tight spaces where the name is already clear.', 174, 120, 96),
  asset('tile', 'App tile', 'Avatars, app icons and favicons.', 512, 512, 104),
  asset('lockup-horizontal-color', 'Horizontal lockup', 'Tile and name side by side.', 2080, 480, 260),
  asset('lockup-stacked-color', 'Stacked lockup', 'For square or tall layouts.', 1000, 930, 132),
];

export const MIN_SIZES = [
  { name: 'Wordmark', digital: '72 px wide', print: '18 mm' },
  { name: 'Symbol', digital: '16 px tall', print: '5 mm' },
  { name: 'App tile', digital: '16 px', print: '5 mm' },
  { name: 'Horizontal lockup', digital: '98 px wide', print: '25 mm' },
  { name: 'Stacked lockup', digital: '45 px wide', print: '12 mm' },
] as const;

export const MISUSE = [
  { kind: 'recolor', text: 'Do not change the colours.' },
  { kind: 'stretch', text: 'Do not stretch or squash it.' },
  { kind: 'rotate', text: 'Do not rotate or tilt it.' },
  { kind: 'effect', text: 'Do not add shadows, outlines or glows.' },
  { kind: 'busy', text: 'Do not place it on a busy background.' },
  { kind: 'retype', text: 'Do not retype the name as a logo.' },
] as const;

export const USAGE_DO = [
  'Use the files exactly as they are provided.',
  'Use the name to refer truthfully to Vireek and its products.',
  'Keep your own brand more prominent than ours.',
  'Say that Sarah is AI whenever you introduce her.',
] as const;

export const USAGE_DONT = [
  'Suggest a partnership or endorsement that does not exist.',
  'Use our marks in your product, company or domain name.',
  'Merge our logo with another logo without written approval.',
  'Put the logo on merchandise without written permission.',
] as const;

export const PRODUCT_NAMES = ['Vireek Field', 'Vireek Home', 'Vireek AI Core', 'Vireek Pulse'] as const;

export const VOICE = [
  { title: 'Direct, not salesy', body: 'Lead with the outcome, such as a call answered or a job booked, and leave out the adjectives.' },
  { title: 'Written for operators', body: 'Assume the reader runs or works in a service business. Talk about jobs, dispatch and call volume.' },
  { title: 'Confident, not hyped', body: 'State what the product does and let the specifics persuade.' },
  { title: 'Plain language', body: 'Short sentences. Explain a necessary term once, then move on.' },
] as const;

/** Read at runtime from the live stylesheet, so this list cannot drift from the product. */
export const LIVE_COLORS = [
  { token: '--bg-primary', name: 'Page' },
  { token: '--bg-tertiary', name: 'Well' },
  { token: '--text-primary', name: 'Text' },
  { token: '--border-default', name: 'Hairline' },
  { token: '--accent', name: 'Accent' },
] as const;

export const SECTIONS = [
  { id: 'logo', label: 'Logo' },
  { id: 'construction', label: 'Construction' },
  { id: 'misuse', label: 'Misuse' },
  { id: 'color', label: 'Color' },
  { id: 'type', label: 'Typography' },
  { id: 'motion', label: 'Motion' },
  { id: 'names', label: 'Names' },
  { id: 'voice', label: 'Voice' },
  { id: 'usage', label: 'Usage' },
] as const;
