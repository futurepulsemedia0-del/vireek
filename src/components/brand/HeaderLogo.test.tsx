import { render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HeaderLogo } from './HeaderLogo';

const device = (desktop: boolean) =>
  vi.stubGlobal('matchMedia', () => ({ matches: desktop, addEventListener: () => {}, removeEventListener: () => {} }));
const isCompact = (compact?: boolean) =>
  render(<HeaderLogo compact={compact} />).container.querySelector('.vk-hl')!.classList.contains('is-compact');

describe('<HeaderLogo />', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('desktop: full name at the top, mark after scrolling', () => {
    device(true);
    expect(isCompact(false)).toBe(false);
    expect(isCompact(true)).toBe(true);
  });
  it('phone and tablet: always the mark', () => {
    device(false);
    expect(isCompact(false)).toBe(true);
  });
});
