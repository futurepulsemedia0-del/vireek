import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { VireekMark } from './VireekMark';
import { ScrollWordmark, markWidth, wordmarkWidth } from './TwinWordmark';

afterEach(cleanup);

describe('<VireekMark /> (twin)', () => {
  it('exposes the accessible name and reserves its size', () => {
    const svg = render(<VireekMark size={174} />).getByRole('img', { name: 'Vireek' });
    expect(svg.getAttribute('width')).toBe('174');
    expect(svg.getAttribute('height')).toBe('120');
  });

  it('is hidden from assistive tech when decorative', () => {
    expect(render(<VireekMark decorative />).queryByRole('img')).toBeNull();
  });

  it('is a keyboard-operable button when interactive', () => {
    const button = render(<VireekMark interactive />).getByRole('button');
    expect(button.getAttribute('tabindex')).toBe('0');
    fireEvent.keyDown(button, { key: 'Enter' });
    expect(button.querySelectorAll('path')).toHaveLength(2);
  });
});

describe('<ScrollWordmark /> (twin)', () => {
  it('shrinks to the mark only when it does not reserve space', () => {
    const slot = (reserve: boolean) =>
      (render(<ScrollWordmark collapsed reserveSpace={reserve} />).container.firstChild as HTMLElement).style.width;
    expect(parseFloat(slot(true))).toBeCloseTo(wordmarkWidth(28), 1);
    cleanup();
    expect(parseFloat(slot(false))).toBeLessThan(wordmarkWidth(28));
  });

  it('markOnly renders just the two E halves, never the letters', () => {
    const { container } = render(<ScrollWordmark markOnly decorative />);
    expect(container.querySelectorAll('path')).toHaveLength(2);
    expect(container.querySelector('.vk-twin')!.className).not.toContain('is-collapsed');
    expect(parseFloat((container.firstChild as HTMLElement).style.width)).toBeCloseTo(markWidth(28), 1);
  });
});
