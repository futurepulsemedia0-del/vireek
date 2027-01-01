// src/components/support/SupportAgentMark.tsx
//
// Vireek Support identity: a solid speech bubble with a four-point spark, on a round blue field.
//   closed    bubble with the spark cut out
//   open      chevron down (the button now collapses the panel)
//   thinking  three dots pulse inside the bubble
//   healing   same dots, slower, while a fix is being applied
// Decorative only: the button or heading next to it carries the accessible name.
// Colours and sizes live in ./supportAgent.css.

import { ChevronDown } from 'lucide-react';

export type SupportAgentIconState = 'idle' | 'thinking' | 'healing';

const LAYER = 'absolute transition duration-200 ease-out motion-reduce:transition-none';
const DOTS = [24, 32, 40] as const;
const BUBBLE = 'M32 15a17 17 0 1 1-8 32l-9 3 3-9a17 17 0 0 1 14-26z';
const SPARK = 'M32 22c1.3 6.2 3.8 8.7 10 10-6.2 1.3-8.7 3.8-10 10-1.3-6.2-3.8-8.7-10-10 6.2-1.3 8.7-3.8 10-10z';

interface MarkProps {
  open?: boolean;
  state?: SupportAgentIconState;
}

export function SupportAgentMark({ open = false, state = 'idle' }: MarkProps) {
  const pace = state === 'healing' ? '1.6s' : '0.9s';
  const busy = state !== 'idle';

  return (
    <span className="vk-agent-glyph relative block" aria-hidden="true" data-state={open ? 'open' : state}>
      <svg
        viewBox="0 0 64 64"
        focusable="false"
        className={`${LAYER} inset-0 h-full w-full ${open ? '-rotate-90 scale-50 opacity-0' : 'rotate-0 scale-100 opacity-100'}`}
      >
        {/* At rest the spark is cut out of the bubble (evenodd); while working it gives way to three dots. */}
        <path d={busy ? BUBBLE : `${BUBBLE}${SPARK}`} fill="currentColor" fillRule="evenodd" />
        {busy &&
          DOTS.map((x, i) => (
            <circle
              key={x}
              cx={x}
              cy="32"
              r="3"
              className="vk-agent-dot motion-safe:animate-pulse"
              style={{ animationDuration: pace, animationDelay: `${i * 0.15}s` }}
            />
          ))}
      </svg>
      <ChevronDown
        focusable="false"
        className={`${LAYER} inset-1/4 h-1/2 w-1/2 ${open ? 'rotate-0 scale-100 opacity-100' : 'rotate-90 scale-50 opacity-0'}`}
      />
    </span>
  );
}

/** Round avatar used in the panel header ('md') and beside assistant messages ('sm'). */
export function SupportAvatar({ size = 'sm', state = 'idle' }: { size?: 'sm' | 'md'; state?: SupportAgentIconState }) {
  return (
    <span className={`vk-agent-avatar vk-agent-avatar-${size} flex shrink-0 items-center justify-center rounded-full`}>
      <SupportAgentMark state={state} />
    </span>
  );
}
