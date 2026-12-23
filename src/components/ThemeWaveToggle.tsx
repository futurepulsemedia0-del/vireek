import { useId, type MouseEvent } from 'react';
import { useTheme } from '@/contexts/ThemeContext';
import { runThemeTransition } from '@/lib/themeTransition';

/** `nav` = 36px, the same size as the header's menu button, so the two sit side by side on phones. */
const SIZES = { sm: 'h-8 w-8', nav: 'h-9 w-9', header: 'h-[28px] min-h-0 w-[28px] [&>svg]:!h-[16px] [&>svg]:!w-[16px]', md: 'h-10 w-10' } as const;
const RADII = { xl: 'rounded-xl', full: 'rounded-full', lg: 'rounded-lg' } as const;

/** Eight sun rays (radius 8 to 10.5 around the centre of the 24x24 icon), computed once. */
const RAYS = Array.from({ length: 8 }, (_, i) => {
  const a = (i * Math.PI) / 4;
  const p = (r: number) => [(12 + r * Math.cos(a)).toFixed(2), (12 + r * Math.sin(a)).toFixed(2)] as const;
  const [x1, y1] = p(8);
  const [x2, y2] = p(10.5);
  return { x1, y1, x2, y2 };
});

const EASE = 'ease-[cubic-bezier(0.4,0,0.2,1)] motion-reduce:transition-none';

interface ThemeWaveToggleProps {
  size?: keyof typeof SIZES;
  rounded?: keyof typeof RADII;
}

/**
 * Sun <-> moon toggle. One icon morphs between the two: the sun's disc grows into the moon while a second disc
 * slides in to cut the crescent, and the rays fold away. Every animated part carries data-theme-anim so it stays
 * exempt from the global "freeze transitions while the theme flips" rule (styles/theme-freeze.css).
 */
export function ThemeWaveToggle({ size = 'md', rounded = 'xl' }: ThemeWaveToggleProps) {
  const { theme, setThemePreference } = useTheme();
  const isDark = theme === 'dark';
  const label = isDark ? 'Switch to light theme' : 'Switch to dark theme';
  const maskId = `theme-moon-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    const next = isDark ? 'light' : 'dark';
    // No layout read, no flushSync, no full-page snapshot: one synchronous class flip with transitions suspended.
    // Keyboard clicks report (0,0); fall back to the button's own centre so the wave starts from the button.
    let { clientX: x, clientY: y } = event;
    if (event.detail === 0) {
      const r = event.currentTarget.getBoundingClientRect();
      x = r.left + r.width / 2;
      y = r.top + r.height / 2;
    }
    runThemeTransition({ x, y }, () => {
      document.documentElement.classList.toggle('dark', next === 'dark');
      setThemePreference(next);
    });
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-label={label}
      title={label}
      className={`focus-ring group relative flex ${SIZES[size]} ${RADII[rounded]} shrink-0 items-center justify-center border border-border bg-bg-secondary/80 text-text-primary transition-[color,background-color,transform] hover:bg-bg-tertiary active:scale-90 motion-reduce:transition-none after:absolute after:-inset-1 after:content-['']`}
    >
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        focusable="false"
        data-theme-anim=""
        className={`h-[1.2rem] w-[1.2rem] origin-center transition-transform duration-500 ${EASE} ${isDark ? '-rotate-[35deg]' : 'rotate-0'}`}
      >
        <defs>
          <mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24">
            <rect x="0" y="0" width="24" height="24" fill="#fff" />
            {/* The "bite" that turns the disc into a crescent: parked off-canvas by day, slid in at night. */}
            <circle
              cx="17"
              cy="7"
              r="6.5"
              fill="#000"
              data-theme-anim=""
              className={`transition-transform duration-500 ${EASE} ${isDark ? 'translate-x-0 translate-y-0' : 'translate-x-[14px] -translate-y-[8px]'}`}
            />
          </mask>
        </defs>
        {/* Disc: r=9 scaled to r=5 for the sun, full size for the moon. */}
        <circle
          cx="12"
          cy="12"
          r="9"
          fill="currentColor"
          mask={`url(#${maskId})`}
          data-theme-anim=""
          className={`origin-center [transform-box:fill-box] transition-transform duration-500 ${EASE} ${isDark ? 'scale-100' : 'scale-[0.5556]'}`}
        />
        <g
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          data-theme-anim=""
          className={`origin-center transition-[transform,opacity] duration-500 ${EASE} ${isDark ? 'rotate-45 scale-50 opacity-0' : 'rotate-0 scale-100 opacity-100'}`}
        >
          {RAYS.map((r) => (
            <line key={`${r.x1}-${r.y1}`} x1={r.x1} y1={r.y1} x2={r.x2} y2={r.y2} />
          ))}
        </g>
      </svg>
    </button>
  );
}
