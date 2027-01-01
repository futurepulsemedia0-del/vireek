// src/components/support/SupportAgentMark.tsx
//
// Vireek Support identity: a plain outline speech bubble on a round blue field.
//   closed    speech bubble
//   open      chevron down (the button now collapses the panel)
//   thinking  three dots pulse inside the bubble
//   healing   same dots, slower, while a fix is being applied
// Decorative only: the button or heading next to it carries the accessible name.
// Colours and sizes live in ./supportAgent.css.

import { ChevronDown } from 'lucide-react';

export type SupportAgentIconState = 'idle' | 'thinking' | 'healing';

const LAYER =
  'absolute inset-0 h-full w-full transition duration-200 ease-out motion-reduce:transition-none';
const DOTS = [11, 16, 21] as const;

interface MarkProps {
  open?: boolean;
  state?: SupportAgentIconState;
}

export function SupportAgentMark({ open = false, state = 'idle' }: MarkProps) {
  const pace = state === 'healing' ? '1.6s' : '0.9s';

  return (
    <span className="vk-agent-glyph relative block" aria-hidden="true" data-state={open ? 'open' : state}>
      <svg
        viewBox="0 0 32 32"
        fill="none"
        focusable="false"
        className={`${LAYER} ${open ? '-rotate-90 scale-50 opacity-0' : 'rotate-0 scale-100 opacity-100'}`}
      >
        <path
          d="M16 5C9.4 5 4 9.5 4 15c0 2.5 1.1 4.8 3 6.5L6 27l6-2.5c1.2.3 2.6.5 4 .5 6.6 0 12-4.5 12-10S22.6 5 16 5z"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {state !== 'idle' &&
          DOTS.map((x, i) => (
            <circle
              key={x}
              cx={x}
              cy="15"
              r="1.6"
              fill="currentColor"
              className="motion-safe:animate-pulse"
              style={{ animationDuration: pace, animationDelay: `${i * 0.15}s` }}
            />
          ))}
      </svg>
      <ChevronDown
        focusable="false"
        className={`${LAYER} ${open ? 'rotate-0 scale-100 opacity-100' : 'rotate-90 scale-50 opacity-0'}`}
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
