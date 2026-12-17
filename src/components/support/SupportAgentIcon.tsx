// src/components/support/SupportAgentIcon.tsx
//
// The Vireek Support Agent: an animated robot head.
//   always    head floats, eyes look around and blink, antenna light pulses
//   thinking  antenna pulses fast
//   healing   antenna pulses at a medium pace while a fix is being applied
// Head and ears use currentColor; visor and accent use design tokens. SMIL animations are
// skipped entirely under prefers-reduced-motion.

import { usePrefersReducedMotion } from '@/lib/usePrefersReducedMotion';

export type SupportAgentIconState = 'idle' | 'thinking' | 'healing';

const SIZES = { sm: 20, md: 24, lg: 32, xl: 48 } as const;
const PULSE = { idle: '2.4s', thinking: '0.7s', healing: '1.4s' } as const;
const ACCENT = 'rgb(var(--accent-graphic))';

interface Props {
  size?: keyof typeof SIZES;
  state?: SupportAgentIconState;
  /** Provide when the icon stands alone (no visible text next to it). */
  title?: string;
  className?: string;
}

export function SupportAgentIcon({ size = 'md', state = 'idle', title, className }: Props) {
  const reduced = usePrefersReducedMotion();
  const px = SIZES[size];
  const animate = !reduced;

  return (
    <svg
      width={px}
      height={px}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      focusable="false"
    >
      {title ? <title>{title}</title> : null}
      <g>
        {animate ? (
          <animateTransform attributeName="transform" type="translate" values="0 0;0 -0.8;0 0" dur="2.4s" repeatCount="indefinite" />
        ) : null}
        {/* Antenna */}
        <path d="M16 5v4" stroke="currentColor" strokeWidth="1.4" />
        <circle cx="16" cy="3.4" r="2.1" fill={ACCENT}>
          {animate ? <animate attributeName="r" values="1.7;2.5;1.7" dur={PULSE[state]} repeatCount="indefinite" /> : null}
        </circle>
        {/* Ears */}
        <rect x="0.6" y="15.6" width="3.6" height="8.4" rx="1.6" fill="currentColor" opacity="0.7" />
        <rect x="27.8" y="15.6" width="3.6" height="8.4" rx="1.6" fill="currentColor" opacity="0.7" />
        {/* Head */}
        <rect x="3.2" y="8.4" width="25.6" height="22.6" rx="10.4" fill="currentColor" />
        {/* Visor */}
        <rect x="6.8" y="13.8" width="18.4" height="10" rx="5" fill="rgb(var(--surface-inverse))" />
        {/* Eyes: look around and blink */}
        <g>
          {animate ? (
            <animateTransform
              attributeName="transform"
              type="translate"
              values="0 0;0 0;-1.3 0;-1.3 0;1.3 0;1.3 0;0 0;0 0"
              keyTimes="0;0.3;0.38;0.52;0.6;0.74;0.82;1"
              dur="6s"
              repeatCount="indefinite"
            />
          ) : null}
          {[10.5, 19.1].map((x) => (
            <rect key={x} x={x} y="16.6" width="2.4" height="4.4" rx="1.2" fill={ACCENT}>
              {animate ? (
                <>
                  <animate attributeName="height" values="4.4;4.4;0.6;4.4" keyTimes="0;0.92;0.96;1" dur="3.5s" repeatCount="indefinite" />
                  <animate attributeName="y" values="16.6;16.6;18.5;16.6" keyTimes="0;0.92;0.96;1" dur="3.5s" repeatCount="indefinite" />
                </>
              ) : null}
            </rect>
          ))}
        </g>
      </g>
    </svg>
  );
}
