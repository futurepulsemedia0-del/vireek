import { useState, type KeyboardEvent } from 'react';
import type { VireekMarkProps } from './VireekMark';
import './vireekMarkTwin.css';

/** The twin-E mark. `size` is the rendered width in px. Interactive marks replay the meet-in-the-middle motion. */
export function VireekMarkTwin({
  size = 160,
  animated = true,
  interactive = false,
  decorative = false,
  label = 'Vireek',
  className,
}: VireekMarkProps) {
  const [run, setRun] = useState(0);
  const canReplay = interactive && animated;
  const replay = (): void => setRun((n) => n + 1);
  const onKeyDown = (ev: KeyboardEvent<SVGSVGElement>): void => {
    if (ev.key !== 'Enter' && ev.key !== ' ') return;
    ev.preventDefault();
    replay();
  };
  const a11y = decorative
    ? ({ 'aria-hidden': true } as const)
    : canReplay
      ? ({ role: 'button', tabIndex: 0, 'aria-label': `${label} — play animation` } as const)
      : ({ role: 'img', 'aria-label': label } as const);

  return (
    <svg
      className={['vk-twinmark', animated ? 'is-animated' : '', className ?? ''].filter(Boolean).join(' ')}
      viewBox="0 0 174 120"
      width={size}
      height={Math.round((size * 120) / 174)}
      focusable="false"
      data-still={animated ? undefined : ''}
      onClick={canReplay ? replay : undefined}
      onKeyDown={canReplay ? onKeyDown : undefined}
      {...a11y}
    >
      <g key={run}>
        <path className="vk-twinmark__left" d="M0 0H77V120H0V98H53V71H7V49H53V22H0Z" />
        <path className="vk-twinmark__right" d="M97 0H174V22H121V49H167V71H121V98H174V120H97Z" />
      </g>
    </svg>
  );
}
