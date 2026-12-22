import { act, cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FooterLogo } from './FooterLogo';

function run(footerTop: number) {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const inHeader = Boolean(this.closest('header'));
    return { left: inHeader ? 24 : 40, top: inHeader ? 30 : footerTop } as DOMRect;
  });
  cleanup();
  const { getByRole } = render(
    <>
      <header><span className="vk-hl" /></header>
      <FooterLogo />
    </>,
  );
  act(() => { vi.advanceTimersByTime(50); });
  return getByRole('img', { name: 'Vireek' }).style;
}

describe('<FooterLogo />', () => {
  vi.useFakeTimers();
  afterEach(() => vi.restoreAllMocks());

  it('lines up with the header logo and is visible while far below it', () => {
    const style = run(600);
    expect(style.transform).toBe('translateX(-16px)');
    expect(style.opacity).toBe('1');
  });
  it('fades out as it arrives at the header', () => {
    expect(run(140).opacity).toBe('0.5');
    expect(run(20).opacity).toBe('0');
  });
});
