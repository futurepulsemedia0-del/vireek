import { useCallback, useEffect, useRef, useState } from 'react';
import { mountSkyScene } from './skyScene';
import { mountSkyExpand } from './skyExpand';
import './skyHero.css';

/**
 * Example call booked onto a calendar, over a scroll-driven sky.
 * Decorative illustration; it makes no network requests.
 *
 * The engine lives in skyScene.ts (outside React, it updates every frame). This component only renders the markup,
 * owns the pause toggle (WCAG 2.2.2) and mounts / unmounts the engine.
 */
export function SkyHero() {
  const rootRef = useRef<HTMLElement>(null);
  const pausedRef = useRef(false);
  const [paused, setPaused] = useState(false);

  useEffect(() => (rootRef.current ? mountSkyScene(rootRef.current, () => pausedRef.current) : undefined), []);
  useEffect(() => (rootRef.current ? mountSkyExpand(rootRef.current) : undefined), []);
  const toggle = useCallback(() => {
    pausedRef.current = !pausedRef.current;
    setPaused(pausedRef.current);
  }, []);

  return (
    <section ref={rootRef} className="sky-hero" aria-label="Example: Sarah answers a call and books it on the calendar">
      <p className="sr-only">
        Illustration only: a customer calls, Sarah answers, flags an emergency and books the job on your calendar.
      </p>
      <div className="sky-stage" data-sky="stage">
        <div className="sky-pin" data-sky="pin">
          <div className="sky-frame" data-sky="frame">
            <canvas className="sky-canvas" data-sky="canvas" aria-hidden="true" />
            <div data-sky="jobs" aria-hidden="true" />
            <div className="sky-card" data-sky="card" aria-hidden="true">
              <div className="sky-head">
                <span className="sky-title">
                  <span className="sky-wave"><b /><b /><b /><b /></span>
                  Sarah is on a call
                </span>
                <em>Example</em>
              </div>
              <p className="sky-who" data-sky="who" data-speaker="caller">Caller</p>
              <p className="sky-quote" data-sky="quote" />
              <ul className="sky-steps">
                <li><i />Call answered</li>
                <li><i /><span data-sky="kind">Emergency flagged</span></li>
                <li><i />Job booked on your calendar</li>
              </ul>
              <span className="sky-bar" data-sky="bar" />
            </div>
            <button type="button" className="sky-pause" data-sky="pause" onClick={toggle} aria-label={paused ? 'Play example call' : 'Pause example call'}>
              {paused ? 'Play' : 'Pause'}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
