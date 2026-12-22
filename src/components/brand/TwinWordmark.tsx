import './twinWordmark.css';

/**
 * VIREEK header logo.
 *  - default: full wordmark; `collapsed` slides the letters away and leaves the twin-E mark (CSS transitions only).
 *  - `markOnly`: just the twin-E mark, static (used on phones and tablets).
 * `height` is the artwork height in px (cap height); width follows the artwork.
 */
export interface ScrollWordmarkProps {
  collapsed?: boolean;
  markOnly?: boolean;
  height?: number;
  reserveSpace?: boolean;
  decorative?: boolean;
  className?: string;
}

const ART_W = 521;
const ART_H = 116;
const MARK_X = 250;
const MARK_W = 163;

const PATHS = {
  V: 'M0 0h28l22 82L72 0h28L64 116H36Z',
  I: 'M108 0h25v116h-25Z',
  R: 'M150 0h47A37 37 0 0 1 204.1 73.3L237 116h-29l-32-42h-1v42h-25ZM175 22v30h22a15 15 0 0 0 0-30Z',
  M: 'M250 0h74v116h-74V94h49V69h-42V47h42V22h-49Z',
  E: 'M339 0h74v22h-49v25h42v22h-42v25h49v22h-74Z',
  K: 'M430 0h25v46l33-46h31l-42 55 44 61h-31l-35-46v46h-25Z',
} as const;

export const wordmarkWidth = (height: number): number => (height * ART_W) / ART_H;
export const markWidth = (height: number): number => (height * MARK_W) / ART_H;

export function ScrollWordmark({
  collapsed = false,
  markOnly = false,
  height = 28,
  reserveSpace = true,
  decorative = false,
  className,
}: ScrollWordmarkProps) {
  const slot = markOnly ? markWidth(height) : reserveSpace || !collapsed ? wordmarkWidth(height) : markWidth(height);
  const a11y = decorative
    ? ({ 'aria-hidden': true, focusable: 'false' } as const)
    : ({ role: 'img', 'aria-label': 'Vireek' } as const);
  const cls = ['vk-twin', !markOnly && collapsed ? 'is-collapsed' : '', className ?? ''].filter(Boolean).join(' ');

  if (markOnly) {
    return (
      <span className={cls} style={{ width: slot, height }}>
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox={`${MARK_X} 0 ${MARK_W} ${ART_H}`}
          width={markWidth(height)}
          height={height}
          {...a11y}
        >
          <path d={PATHS.M} />
          <path d={PATHS.E} />
        </svg>
      </span>
    );
  }

  return (
    <span className={cls} style={{ width: slot, height }}>
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox={`0 0 ${ART_W} ${ART_H}`}
        width={wordmarkWidth(height)}
        height={height}
        {...a11y}
      >
        <g className="vk-twin__x">
          <path d={PATHS.V} />
          <path d={PATHS.I} />
          <path fillRule="evenodd" d={PATHS.R} />
        </g>
        <g className="vk-twin__m">
          <path d={PATHS.M} />
          <path d={PATHS.E} />
        </g>
        <g className="vk-twin__x">
          <path d={PATHS.K} />
        </g>
      </svg>
    </span>
  );
}

export default ScrollWordmark;
