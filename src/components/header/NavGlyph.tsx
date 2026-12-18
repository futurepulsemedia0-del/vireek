// src/components/header/NavGlyph.tsx
//
// The icon of one sub-menu link: an ink tile holding a flat, two-colour glyph.
// Used by the desktop mega menu and the mobile menu so both show exactly the same icon.
//
// Look ("inverse ink tile"):
//   - the tile is the brand ink (`bg-surface-inverse`) with a hairline inner ring; on hover it lifts 1px and the
//     ring turns Clay (accent);
//   - the glyph is FLAT: main parts are light (`text-on-inverse`), secondary parts are Clay (`text-accent-fill`),
//     and every cut-out / mark is the tile colour (`text-surface-inverse`), so it always matches the tile;
//   - no gradients, highlights, shadows or per-link colours. The `tone` prop is still accepted so existing call
//     sites keep compiling, but it no longer changes the colour: every icon speaks the same brand language;
//   - all colours are palette tokens, so light, dark and high-contrast themes follow tokens.generated.css;
//   - hover motion is disabled for reduced motion. The tile keys off the parent's `group` class.
// The icon is decorative: the link text is the accessible name, so the svg is aria-hidden.
import {
  GLYPH_FAINT_OPACITY,
  NAV_GLYPHS,
  type GlyphLayer,
  type NavGlyphName,
  type NavTone,
} from '@/lib/navGlyphs';

/** Whole class strings on purpose: Tailwind only generates classes it can read in full. */
const LIGHT = 'text-on-inverse';
const CLAY = 'text-accent-fill';
const CUTOUT = 'text-surface-inverse';

const SIZE = {
  sm: { box: 'h-9 w-9 rounded-[0.625rem]', icon: 'icon-md' },
  md: { box: 'h-10 w-10 rounded-xl', icon: 'icon-lg' },
  lg: { box: 'h-11 w-11 rounded-xl', icon: 'icon-lg' },
} as const;

export type NavGlyphSize = keyof typeof SIZE;

const STROKE = { l: 1.5, lt: 2.6, lp: 1.8, tp: 2.6, ml: 2, d: 3, dp: 2.6 } as const;

function Layer({ layer }: { layer: GlyphLayer }) {
  const [kind, d] = layer;
  const round = { strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  switch (kind) {
    case 'b': // body
    case 'i': // ink part
      return <path d={d} fill="currentColor" fillRule="evenodd" className={LIGHT} />;
    case 'm': // secondary part
      return <path d={d} fill="currentColor" fillRule="evenodd" className={CLAY} />;
    case 'p': // light shape (glass, label, screen) -> cut-out in the tile colour
      return <path d={d} fill="currentColor" fillRule="evenodd" className={CUTOUT} />;
    case 'pf':
      return <path d={d} fill="currentColor" fillOpacity={GLYPH_FAINT_OPACITY} fillRule="evenodd" className={CUTOUT} />;
    case 'h': // highlight and shade layers are intentionally not drawn: the glyph is flat
    case 's':
      return null;
    case 'ml': // connectors
      return <path d={d} fill="none" stroke="currentColor" strokeWidth={STROKE[kind]} {...round} className={CLAY} />;
    case 'lt': // thick strokes (handles, rails, cables) and dots
    case 'd':
      return <path d={d} fill="none" stroke="currentColor" strokeWidth={STROKE[kind]} {...round} className={LIGHT} />;
    default:
      // 'l' | 'lp' | 'tp' | 'dp' - marks and details cut into a light body
      return <path d={d} fill="none" stroke="currentColor" strokeWidth={STROKE[kind]} {...round} className={CUTOUT} />;
  }
}

interface NavGlyphProps {
  glyph?: NavGlyphName;
  /** Accepted for backwards compatibility; the glyph no longer changes colour by tone. */
  tone?: NavTone;
  size?: NavGlyphSize;
  className?: string;
}

export function NavGlyph({ glyph = 'spark', size = 'md', className = '' }: NavGlyphProps) {
  const s = SIZE[size];
  const layers: readonly GlyphLayer[] = NAV_GLYPHS[glyph] ?? NAV_GLYPHS.spark;
  return (
    <span
      data-nav-glyph={glyph}
      className={`flex shrink-0 items-center justify-center bg-surface-inverse shadow-[inset_0_1px_0_rgb(255_255_255/0.08)] ring-1 ring-inset ring-static-white/10 transition-[box-shadow,transform] duration-150 group-hover:-translate-y-px group-hover:shadow-[inset_0_1px_0_rgb(255_255_255/0.08),0_6px_14px_-6px_rgb(20_20_19/0.45)] group-hover:ring-accent-fill/70 motion-reduce:transition-none motion-reduce:group-hover:translate-y-0 ${s.box} ${className}`.trim()}
    >
      <svg
        viewBox="0 0 32 32"
        fill="none"
        aria-hidden="true"
        focusable="false"
        className={`${s.icon} overflow-visible transition-transform duration-150 group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100`}
      >
        {layers.map((layer, i) => (
          <Layer key={i} layer={layer} />
        ))}
      </svg>
    </span>
  );
}
