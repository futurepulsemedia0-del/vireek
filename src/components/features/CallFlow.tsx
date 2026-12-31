import { useEffect, useRef, useState } from 'react';
import { mountCallFlow, type CallFlowHandle } from './callFlowEngine';

const STAGES = [
  { title: 'Calls come in', detail: 'Any hour, several at once', align: 'text-left' },
  { title: 'Sarah answers', detail: 'One calm, consistent voice', align: 'text-center' },
  { title: 'Work gets booked', detail: 'Each job in its own lane', align: 'text-right' },
];

const prefersReducedMotion = () =>
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

/** Still version of the artwork: visible while loading and wherever WebGL is unavailable. */
function StillFrame() {
  return (
    <svg className="absolute inset-0 h-full w-full text-accent" viewBox="0 0 1000 400" preserveAspectRatio="none" fill="none">
      {[60, 110, 160, 200, 240, 290, 340].map((y, i) => (
        <path
          key={y}
          d={`M0 ${400 - y + (i % 2 ? 40 : -30)} C220 ${y} 330 200 500 200 S640 ${y} 760 ${y} L1000 ${y}`}
          stroke="currentColor"
          strokeOpacity="0.55"
          vectorEffect="non-scaling-stroke"
        />
      ))}
    </svg>
  );
}

export function CallFlow() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const handleRef = useRef<CallFlowHandle | null>(null);
  const [live, setLive] = useState(false);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const reduced = prefersReducedMotion();
    const handle = mountCallFlow(canvas, reduced);
    handleRef.current = handle;
    setLive(handle !== null);
    setPaused(reduced);
    return () => {
      handle?.destroy();
      handleRef.current = null;
    };
  }, []);

  const toggle = () => {
    handleRef.current?.setPaused(!paused);
    setPaused(!paused);
  };

  return (
    <figure aria-label="Incoming calls converge on Sarah and leave as booked jobs" className="mx-auto max-w-6xl px-6">
      <div className="relative h-[280px] overflow-hidden rounded-3xl bg-black md:h-[480px]">
        <div aria-hidden="true" className="absolute inset-0">
          <StillFrame />
          <canvas ref={canvasRef} className={`relative h-full w-full ${live ? 'block' : 'hidden'}`} />
        </div>
        {live && (
          <button
            type="button"
            onClick={toggle}
            aria-label={paused ? 'Play animation' : 'Pause animation'}
            className="focus-ring absolute bottom-3 right-3 grid h-11 w-11 place-items-center rounded-full bg-white/10 text-white backdrop-blur hover:bg-white/20"
          >
            <svg aria-hidden="true" viewBox="0 0 16 16" className="h-4 w-4" fill="currentColor">
              {paused ? <path d="M4 2l10 6-10 6z" /> : <path d="M3 2h3.5v12H3zM9.5 2H13v12H9.5z" />}
            </svg>
          </button>
        )}
      </div>
      <figcaption className="mt-4 grid grid-cols-3 gap-3">
        {STAGES.map((stage) => (
          <p key={stage.title} className={stage.align}>
            <span className="block text-sm font-semibold text-text-primary md:text-base">{stage.title}</span>
            <span className="block text-xs text-text-secondary md:text-sm">{stage.detail}</span>
          </p>
        ))}
      </figcaption>
    </figure>
  );
}
