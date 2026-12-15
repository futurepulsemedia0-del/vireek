import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { ScrollWordmark } from './ScrollWordmark';
import { WM_DOT_END, WM_VB_H, WM_W, frameAt, wordmarkWidth } from './scrollWordmarkGeometry';

afterEach(cleanup);

describe('frameAt', () => {
  it('p=0 is the full wordmark with the dot on the i', () => {
    const f = frameAt(0);
    expect(f.vbw).toBeCloseTo(WM_W, 3);
    expect(f.i.scaleY).toBe(1);
    expect(f.slide.k.opacity).toBe(1);
    expect(f.settled).toBe(false);
  });

  it('p=1 is the V with the dot in its mouth', () => {
    const f = frameAt(1);
    expect(f.vbw).toBeCloseTo(92.617, 3);
    expect(f.i.opacity).toBe(0);
    expect(f.slide.r.opacity).toBe(0);
    expect(f.dot.cx).toBeCloseTo(WM_DOT_END[0], 3);
    expect(f.dot.cy).toBeCloseTo(WM_DOT_END[1], 3);
    expect(f.settled).toBe(true);
  });

  it('clamps out-of-range progress', () => {
    expect(frameAt(-5)).toEqual(frameAt(0));
    expect(frameAt(9)).toEqual(frameAt(1));
  });
});

describe('<ScrollWordmark />', () => {
  it('exposes the accessible name when not decorative', () => {
    const { getByRole } = render(<ScrollWordmark />);
    expect(getByRole('img', { name: 'Vireek' }).tagName.toLowerCase()).toBe('svg');
  });

  it('hides from assistive tech when decorative', () => {
    const { container } = render(<ScrollWordmark decorative />);
    expect(container.querySelector('svg')!.getAttribute('aria-hidden')).toBe('true');
  });

  it('sets width/height so it cannot shift layout, and reserves the full slot', () => {
    const { container } = render(<ScrollWordmark height={28} />);
    const svg = container.querySelector('svg')!;
    expect(svg.getAttribute('height')).toBe('28');
    expect(Number(svg.getAttribute('width'))).toBeCloseTo((28 * WM_W) / WM_VB_H, 1);
    expect((container.firstChild as HTMLElement).style.width).toBe(`${wordmarkWidth(28)}px`);
  });

  it('starts already collapsed (no flash of the full wordmark)', () => {
    const { container } = render(<ScrollWordmark collapsed height={28} />);
    const svg = container.querySelector('svg')!;
    expect(Number(svg.getAttribute('width'))).toBeCloseTo((28 * 92.617) / WM_VB_H, 1);
    expect(container.querySelector('[data-wm="ring"]')!.getAttribute('class')).toContain('is-on');
  });

  it('collapses instantly under prefers-reduced-motion', () => {
    const original = window.matchMedia;
    window.matchMedia = ((q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
    try {
      const { container, rerender } = render(<ScrollWordmark height={28} />);
      rerender(<ScrollWordmark collapsed height={28} />);
      const svg = container.querySelector('svg')!;
      expect(Number(svg.getAttribute('width'))).toBeCloseTo((28 * 92.617) / WM_VB_H, 1);
    } finally {
      window.matchMedia = original;
    }
  });
});
