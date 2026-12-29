import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { SectionBar, numberSections } from './SectionBar';

const SECTIONS = [
  { id: 'a', title: 'Alpha' },
  { id: 'b', title: 'Beta', level: 3 },
  { id: 'c', title: 'Gamma', level: 2 },
];

beforeAll(() => {
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => setTimeout(() => cb(0), 0));
  vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id));
});
afterEach(cleanup);

describe('numberSections', () => {
  it('numbers sections and nests level 3 under the previous one', () => {
    expect(numberSections(SECTIONS).map((s) => s.number)).toEqual(['01', '01.01', '02']);
  });
  it('treats a leading level 3 item as a section', () => {
    expect(numberSections([{ id: 'x', title: 'X', level: 3 }])[0].number).toBe('01');
  });
});

describe('SectionBar', () => {
  it('opens, lists every section and closes on Escape with focus on the toggle', () => {
    render(<SectionBar sections={SECTIONS} />);
    const toggle = screen.getByRole('button');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getAllByRole('link')).toHaveLength(3);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(toggle);
  });
  it('closes when the pointer goes down outside', () => {
    render(<SectionBar sections={SECTIONS} />);
    fireEvent.click(screen.getByRole('button'));
    fireEvent.pointerDown(document.body);
    expect(screen.getByRole('button').getAttribute('aria-expanded')).toBe('false');
  });
  it('renders nothing for fewer than two sections', () => {
    const { container } = render(<SectionBar sections={SECTIONS.slice(0, 1)} />);
    expect(container.innerHTML).toBe('');
  });
});
