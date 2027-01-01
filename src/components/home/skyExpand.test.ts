import { describe, expect, it } from 'vitest';
import { easeToward, mountSkyExpand, openTarget } from './skyExpand';

describe('sky expand', () => {
  it('is inset at the top, full width at the header and stays there', () => {
    expect(openTarget(0, 400)).toBe(1);
    expect(openTarget(200, 400)).toBe(0.5);
    expect(openTarget(400, 400)).toBe(0);
    expect(openTarget(900, 400)).toBe(0);
    expect(openTarget(-30, 400)).toBe(1); // rubber-band scrolling
    expect(openTarget(10, 0)).toBe(0);
  });

  it('eases towards the target without overshooting, then settles', () => {
    let value = 1;
    const first = easeToward(value, 0, 1 / 60);
    expect(first).toBeLessThan(1);
    expect(first).toBeGreaterThan(0.9);
    for (let i = 0; i < 180; i++) {
      value = easeToward(value, 0, 1 / 60);
      expect(value).toBeGreaterThanOrEqual(0);
    }
    expect(value).toBe(0);
  });

  it('mounts and cleans up, and ignores a root without the artwork', () => {
    const root = document.createElement('section');
    expect(() => mountSkyExpand(root)()).not.toThrow();
    root.innerHTML = '<div data-sky="pin"></div>';
    const cleanup = mountSkyExpand(root);
    cleanup();
    expect(root.style.getPropertyValue('--sky-open')).toBe('');
  });
});
