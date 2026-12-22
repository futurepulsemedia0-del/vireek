import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isDarkColor, parseRgb, useHeaderSurface } from './useHeaderSurface';

function setup(backgrounds: string[]) {
  const stack = backgrounds.map((bg) => {
    const el = document.createElement('div');
    el.style.backgroundColor = bg;
    document.body.appendChild(el);
    return el;
  });
  document.elementsFromPoint = () => stack;
  const header = document.createElement('header');
  const hook = renderHook(() => useHeaderSurface({ current: header }, '/'));
  act(() => { vi.advanceTimersByTime(500); });
  return hook.result;
}

describe('useHeaderSurface', () => {
  vi.useFakeTimers();
  afterEach(() => {
    document.body.innerHTML = '';
    document.documentElement.className = '';
  });

  it('parses and classifies colours', () => {
    expect(parseRgb('rgba(1, 2, 3, 0.5)')).toEqual([1, 2, 3, 0.5]);
    expect(parseRgb('transparent')).toBeNull();
    expect(isDarkColor([14, 21, 24])).toBe(true);
    expect(isDarkColor([246, 249, 250])).toBe(false);
  });
  it('follows a dark section on a light page', () => {
    expect(setup(['rgb(14, 21, 24)']).current).toEqual({ color: 'rgb(14, 21, 24)', dark: true });
  });
  it('blends translucent layers', () => {
    expect(setup(['rgba(0, 0, 0, 0.5)', 'rgb(200, 200, 200)']).current?.color).toBe('rgb(100, 100, 100)');
  });
  it('keeps the default header for a light block on a dark page', () => {
    document.documentElement.className = 'dark';
    expect(setup(['rgb(255, 255, 255)']).current).toBeNull();
  });
});
