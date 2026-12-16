// src/components/header/NavGlyph.tsx
//
// The icon of one sub-menu link: a tinted tile with a duotone illustration inside.
// Used by the desktop mega menu and the mobile menu so both show exactly the same icon.
//
// Colour: every class below is a palette token (subtle / text / graphic of one family), so light, dark and
// high-contrast themes come from src/styles/tokens.generated.css. The glyph text colour (`*-text`) is a declared
// pair on its `*-subtle` tile (>= 4.5:1), which is more than the 3:1 a graphic needs.
// Sizing uses the project icon scale (icon-md / icon-lg). The tile hover state keys off the parent's `group` class.
// The icon is decorative: the link text is the accessible name, so the svg is aria-hidden.
import {
  GLYPH_FILL_OPACITY,
  GLYPH_STROKE,
  NAV_GLYPHS,
  type GlyphLayer,
  type NavGlyphName,
  type NavTone,
} from '@/lib/navGlyphs';

/** Whole class strings on purpose: Tailwind only generates classes it can read in full. */
const TONE: Record<NavTone, string> = {
  accent: 'bg-gradient-to-br from-accent-subtle to-accent-subtle/40 text-accent-text ring-accent-subtle-border group-hover:ring-accent-graphic/60',
  cta: 'bg-gradient-to-br from-cta-subtle to-cta-subtle/40 text-cta-text ring-cta-subtle-border group-hover:ring-cta-graphic/60',
  info: 'bg-gradient-to-br from-info-subtle to-info-subtle/40 text-info-text ring-info-subtle-border group-hover:ring-info-graphic/60',
  success: 'bg-gradient-to-br from-success-subtle to-success-subtle/40 text-success-text ring-success-subtle-border group-hover:ring-success-graphic/60',
  warning: 'bg-gradient-to-br from-warning-subtle to-warning-subtle/40 text-warning-text ring-warning-subtle-border group-hover:ring-warning-graphic/60',
};

const SIZE = {
  sm: { box: 'h-8 w-8 rounded-lg', icon: 'icon-md' },
  md: { box: 'h-9 w-9 rounded-lg', icon: 'icon-md' },
  lg: { box: 'h-10 w-10 rounded-xl', icon: 'icon-lg' },
} as const;

export type NavGlyphSize = keyof typeof SIZE;

function Layer({ layer }: { layer: GlyphLayer }) {
  const [kind, d] = layer;
  switch (kind) {
    case 'fl':
      return (
        <>
          <path d={d} fill="currentColor" fillOpacity={GLYPH_FILL_OPACITY} stroke="none" />
          <path d={d} stroke="currentColor" strokeWidth={GLYPH_STROKE} strokeLinecap="round" strokeLinejoin="round" />
        </>
      );
    case 'f':
      return <path d={d} fill="currentColor" fillOpacity={GLYPH_FILL_OPACITY} stroke="none" />;
    case 'd':
      return <path d={d} stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" />;
    default:
      return <path d={d} stroke="currentColor" strokeWidth={GLYPH_STROKE} strokeLinecap="round" strokeLinejoin="round" />;
  }
}

interface NavGlyphProps {
  glyph?: NavGlyphName;
  tone?: NavTone;
  size?: NavGlyphSize;
  className?: string;
}

export function NavGlyph({ glyph = 'spark', tone = 'accent', size = 'md', className = '' }: NavGlyphProps) {
  const s = SIZE[size];
  const layers: readonly GlyphLayer[] = NAV_GLYPHS[glyph] ?? NAV_GLYPHS.spark;
  return (
    <span
      data-nav-glyph={glyph}
      className={`flex shrink-0 items-center justify-center ring-1 ring-inset transition-[box-shadow,transform] duration-150 group-hover:-translate-y-px motion-reduce:transition-none motion-reduce:group-hover:translate-y-0 ${s.box} ${TONE[tone]} ${className}`.trim()}
    >
      <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false" className={s.icon}>
        {layers.map((layer, i) => (
          <Layer key={i} layer={layer} />
        ))}
      </svg>
    </span>
  );
}
