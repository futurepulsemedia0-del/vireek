// src/components/header/NavGlyph.tsx
//
// The icon of one sub-menu link: a lit tile holding an engineered, light-aware illustration.
// Used by the desktop mega menu and the mobile menu so both show exactly the same icon.
//
// How the "real object" look is made (all of it from palette tokens, so light, dark and high-contrast themes follow
// src/styles/tokens.generated.css automatically):
//   - every glyph layer (see src/lib/navGlyphs.ts) resolves to one of three tone colours - ink (`*-text`),
//     mid (`*-graphic`) and paper (`*-subtle`) - or to static white / black for highlights and shading;
//   - the main body of each glyph is filled with a diagonal gradient from the graphic to the text token, which gives
//     it volume; highlight and shade layers add a light source from the top-left;
//   - the tile itself is a soft gradient with an inner top highlight, a hairline ring and a small contact shadow;
//   - on hover the tile lifts 1px and the glyph scales slightly (disabled for reduced motion). The tile keys off the
//     parent's `group` class.
// The icon is decorative: the link text is the accessible name, so the svg is aria-hidden.
import { useId } from 'react';
import {
  GLYPH_FAINT_OPACITY,
  GLYPH_HIGHLIGHT_OPACITY,
  GLYPH_SHADE_OPACITY,
  NAV_GLYPHS,
  type GlyphLayer,
  type NavGlyphName,
  type NavTone,
} from '@/lib/navGlyphs';

interface ToneClasses {
  /** The tile behind the glyph. */
  tile: string;
  /** `color` of the darkest tone (outlines, dark parts, gradient end). */
  ink: string;
  /** `color` of the mid tone (secondary parts, gradient start). */
  mid: string;
  /** `color` of the light tone (glass, labels, cut-outs). */
  paper: string;
}

/** Whole class strings on purpose: Tailwind only generates classes it can read in full. */
const TONE: Record<NavTone, ToneClasses> = {
  accent: {
    tile: 'bg-gradient-to-br from-accent-subtle via-accent-subtle to-accent-subtle/50 ring-accent-subtle-border group-hover:ring-accent-graphic/60',
    ink: 'text-accent-text',
    mid: 'text-accent-graphic',
    paper: 'text-accent-subtle',
  },
  cta: {
    tile: 'bg-gradient-to-br from-cta-subtle via-cta-subtle to-cta-subtle/50 ring-cta-subtle-border group-hover:ring-cta-graphic/60',
    ink: 'text-cta-text',
    mid: 'text-cta-graphic',
    paper: 'text-cta-subtle',
  },
  info: {
    tile: 'bg-gradient-to-br from-info-subtle via-info-subtle to-info-subtle/50 ring-info-subtle-border group-hover:ring-info-graphic/60',
    ink: 'text-info-text',
    mid: 'text-info-graphic',
    paper: 'text-info-subtle',
  },
  success: {
    tile: 'bg-gradient-to-br from-success-subtle via-success-subtle to-success-subtle/50 ring-success-subtle-border group-hover:ring-success-graphic/60',
    ink: 'text-success-text',
    mid: 'text-success-graphic',
    paper: 'text-success-subtle',
  },
  warning: {
    tile: 'bg-gradient-to-br from-warning-subtle via-warning-subtle to-warning-subtle/50 ring-warning-subtle-border group-hover:ring-warning-graphic/60',
    ink: 'text-warning-text',
    mid: 'text-warning-graphic',
    paper: 'text-warning-subtle',
  },
};

const SIZE = {
  sm: { box: 'h-9 w-9 rounded-[0.625rem]', icon: 'icon-md' },
  md: { box: 'h-10 w-10 rounded-xl', icon: 'icon-lg' },
  lg: { box: 'h-11 w-11 rounded-xl', icon: 'icon-lg' },
} as const;

export type NavGlyphSize = keyof typeof SIZE;

const STROKE = { l: 1.5, lt: 2.6, lp: 1.8, tp: 2.6, ml: 2, d: 3, dp: 2.6 } as const;

function Layer({ layer, tone, gradientId }: { layer: GlyphLayer; tone: ToneClasses; gradientId: string }) {
  const [kind, d] = layer;
  const round = { strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  switch (kind) {
    case 'b':
      return <path d={d} fill={`url(#${gradientId})`} fillRule="evenodd" />;
    case 'i':
      return <path d={d} fill="currentColor" fillRule="evenodd" className={tone.ink} />;
    case 'm':
      return <path d={d} fill="currentColor" fillRule="evenodd" className={tone.mid} />;
    case 'p':
      return <path d={d} fill="currentColor" fillRule="evenodd" className={tone.paper} />;
    case 'pf':
      return <path d={d} fill="currentColor" fillOpacity={GLYPH_FAINT_OPACITY} fillRule="evenodd" className={tone.paper} />;
    case 'h':
      return <path d={d} fill="currentColor" fillOpacity={GLYPH_HIGHLIGHT_OPACITY} fillRule="evenodd" className="text-static-white" />;
    case 's':
      return <path d={d} fill="currentColor" fillOpacity={GLYPH_SHADE_OPACITY} fillRule="evenodd" className="text-static-black" />;
    case 'l':
    case 'lt':
    case 'ml':
    case 'd':
      return (
        <path
          d={d}
          fill="none"
          stroke="currentColor"
          strokeWidth={STROKE[kind]}
          {...round}
          className={kind === 'ml' ? tone.mid : tone.ink}
        />
      );
    default:
      // 'lp' | 'tp' | 'dp' - light strokes cut into a body
      return <path d={d} fill="none" stroke="currentColor" strokeWidth={STROKE[kind]} {...round} className={tone.paper} />;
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
  const t = TONE[tone];
  // useId yields ":r1:"-style ids; strip the colons so the id is safe inside url(#...).
  const gradientId = `ng-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const layers: readonly GlyphLayer[] = NAV_GLYPHS[glyph] ?? NAV_GLYPHS.spark;
  return (
    <span
      data-nav-glyph={glyph}
      className={`flex shrink-0 items-center justify-center shadow-[inset_0_1px_0_rgb(255_255_255/0.55),0_1px_2px_rgb(20_20_19/0.10)] ring-1 ring-inset transition-[box-shadow,transform] duration-150 group-hover:-translate-y-px group-hover:shadow-[inset_0_1px_0_rgb(255_255_255/0.55),0_4px_10px_-3px_rgb(20_20_19/0.22)] motion-reduce:transition-none motion-reduce:group-hover:translate-y-0 ${s.box} ${t.tile} ${className}`.trim()}
    >
      <svg
        viewBox="0 0 32 32"
        fill="none"
        aria-hidden="true"
        focusable="false"
        className={`${s.icon} overflow-visible drop-shadow-[0_1px_1px_rgb(20_20_19/0.22)] transition-transform duration-150 group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100`}
      >
        <defs>
          <linearGradient id={gradientId} x1="0.1" y1="0" x2="0.9" y2="1">
            <stop offset="0" stopColor="currentColor" className={t.mid} />
            <stop offset="1" stopColor="currentColor" className={t.ink} />
          </linearGradient>
        </defs>
        {layers.map((layer, i) => (
          <Layer key={i} layer={layer} tone={t} gradientId={gradientId} />
        ))}
      </svg>
    </span>
  );
}
