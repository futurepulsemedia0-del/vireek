import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@/i18n';
import { EmergencyPanels } from './EmergencyPanels';

const tab = (i: number) => screen.getAllByRole('tab')[i]!;
const advance = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
const step = () => { advance(1820); advance(180); };

beforeEach(() => {
  // jsdom has no PointerEvent, so `pointerType` would otherwise be lost.
  vi.stubGlobal('PointerEvent', class extends MouseEvent {
    pointerType: string;
    constructor(type: string, init: PointerEventInit = {}) { super(type, init); this.pointerType = init.pointerType ?? ''; }
  });
  vi.useFakeTimers();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); document.documentElement.className = ''; });

describe('EmergencyPanels auto-rotation', () => {
  it('offers seven trades', () => {
    render(<MemoryRouter><EmergencyPanels /></MemoryRouter>);
    expect(screen.getAllByRole('tab')).toHaveLength(7);
  });
  it('moves to the next trade every 2 seconds and wraps around', () => {
    render(<MemoryRouter><EmergencyPanels /></MemoryRouter>);
    for (const i of [1, 2, 3, 4, 5, 6, 0]) { step(); expect(tab(i)).toHaveAttribute('aria-selected', 'true'); }
  });
  it('waits while the mouse is over the section', () => {
    render(<MemoryRouter><EmergencyPanels /></MemoryRouter>);
    fireEvent.pointerEnter(screen.getByRole('tablist').parentElement!, { pointerType: 'mouse' });
    advance(10000);
    expect(tab(0)).toHaveAttribute('aria-selected', 'true');
  });
  it('does not move when motion is reduced', () => {
    document.documentElement.classList.add('a11y-reduce-motion');
    render(<MemoryRouter><EmergencyPanels /></MemoryRouter>);
    advance(10000);
    expect(tab(0)).toHaveAttribute('aria-selected', 'true');
  });
});
