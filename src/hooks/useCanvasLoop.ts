import { useCallback, useEffect, useRef, type RefObject } from 'react';

export interface CanvasFrame {
  ctx: CanvasRenderingContext2D;
  /** CSS pixels (the context is already scaled for the device pixel ratio). */
  width: number;
  height: number;
  /** performance.now() of this frame, ms. */
  time: number;
  /** ms since the previous frame, capped at 50 so a background tab cannot cause a jump. */
  delta: number;
}

export type CanvasDraw = (frame: CanvasFrame) => void;

interface Options {
  /** From `useMotionLoop().running`: false when reduced, paused, off-screen or the tab is hidden. */
  running: boolean;
  /** When not running, simulate this many frames once per `resetKey` so the still image looks settled. */
  warmupFrames?: number;
  /** Change it when the scene is replaced. */
  resetKey?: unknown;
}

/**
 * Sizes a canvas to its CSS box (device-pixel-ratio aware, capped at 2) and drives `draw`.
 * The rAF loop exists only while `running`; otherwise one settled frame is painted and nothing moves.
 */
export function useCanvasLoop(draw: CanvasDraw, { running, warmupFrames = 0, resetKey }: Options): { canvasRef: RefObject<HTMLCanvasElement | null> } {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawRef = useRef(draw);
  const size = useRef({ width: 0, height: 0 });
  const warmedFor = useRef<unknown>(Symbol('unset'));

  useEffect(() => {
    drawRef.current = draw;
  }, [draw]);

  const paint = useCallback((time: number, delta: number): void => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    const { width, height } = size.current;
    if (!canvas || !ctx || width === 0 || height === 0) return;
    drawRef.current({ ctx, width, height, time, delta });
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(() => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      canvas.getContext('2d')?.setTransform(dpr, 0, 0, dpr, 0, 0);
      size.current = { width, height };
      paint(performance.now(), 16); // resizing clears the bitmap: keep something on screen
    });
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [paint]);

  useEffect(() => {
    if (running) {
      warmedFor.current = resetKey;
      let raf = 0;
      let last = performance.now();
      const tick = (now: number): void => {
        const delta = Math.min(50, now - last);
        last = now;
        paint(now, delta);
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
      return () => cancelAnimationFrame(raf);
    }
    if (warmedFor.current !== resetKey) {
      warmedFor.current = resetKey;
      const start = performance.now();
      for (let i = 0; i < Math.max(1, warmupFrames); i++) paint(start + i * 16, 16);
    }
    return undefined;
  }, [running, paint, resetKey, warmupFrames]);

  return { canvasRef };
}
