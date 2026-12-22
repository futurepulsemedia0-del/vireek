import './twinWordmark.css';

/**
 * VIREEK wordmark that folds into the twin-E mark on scroll (pure CSS transition).
 * Same props as the previous ScrollWordmark, so call sites only change their import path.
 */
export interface ScrollWordmarkProps {
  collapsed?: boolean;
  height?: number;
  reserveSpace?: boolean;
  decorative?: boolean;
  className?: string;
}

const VB_Y = -20;
const VB_H = 160;
const FULL_W = 560;
const MARK_W = 174;

const PATHS = {
  V: 'M0 0H26L56 88L86 0H112L68 120H44Z',
  I: 'M127 0H151V120H127Z',
  R: 'M172 0H229Q260 0 260 31V45Q260 65 238 74L262 120H235L215 75H196V120H172ZM196 22V53H229Q237 53 237 45V30Q237 22 229 22Z',
  M: 'M279 0H356V120H279V98H332V71H286V49H332V22H279Z',
  E: 'M376 0H453V22H400V49H446V71H400V98H453V120H376Z',
  K: 'M470 0H494V50L529 0H558L516 55L560 120H531L494 66V120H470Z',
} as const;

export const wordmarkWidth = (height: number): number => (height * FULL_W) / VB_H;

export function ScrollWordmark({
  collapsed = false,
  height = 28,
  reserveSpace = true,
  decorative = false,
  className,
}: ScrollWordmarkProps) {
  const slot = reserveSpace || !collapsed ? wordmarkWidth(height) : (height * MARK_W) / VB_H;
  const a11y = decorative
    ? ({ 'aria-hidden': true, focusable: 'false' } as const)
    : ({ role: 'img', 'aria-label': 'Vireek' } as const);
  const cls = ['vk-twin', collapsed ? 'is-collapsed' : '', className ?? ''].filter(Boolean).join(' ');

  return (
    <span className={cls} style={{ width: slot, height }}>
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox={`0 ${VB_Y} ${FULL_W} ${VB_H}`}
        width={wordmarkWidth(height)}
        height={height}
        {...a11y}
      >
        <path className="vk-twin__rest" d={PATHS.V + PATHS.I + PATHS.R + PATHS.K} />
        <path className="vk-twin__left" d={PATHS.M} />
        <path className="vk-twin__right" d={PATHS.E} />
      </svg>
    </span>
  );
}

export default ScrollWordmark;
